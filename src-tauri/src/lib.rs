use std::path::PathBuf;

use tauri::ipc::{InvokeBody, Request};
use tauri::{Manager, State};
use tauri_plugin_sql::{Migration, MigrationKind};

/// File name of the SQLite database inside the app data directory.
const DB_FILE_NAME: &str = "library.db";
/// Upper bound for one cover thumbnail written by `save_cover`.
const MAX_COVER_BYTES: usize = 5 * 1024 * 1024;

/// Locations owned by the app, resolved once at startup.
struct AppPaths {
    db_url: String,
    covers_dir: PathBuf,
}

fn migrations() -> Vec<Migration> {
    vec![Migration {
        version: 1,
        description: "books and settings",
        sql: include_str!("../migrations/0001_init.sql"),
        kind: MigrationKind::Up,
    }]
}

/// The exact connection string the frontend must pass to `Database.load`, so it matches the
/// URL the migrations are registered under.
#[tauri::command]
fn get_db_url(paths: State<'_, AppPaths>) -> String {
    paths.db_url.clone()
}

#[derive(Debug, PartialEq)]
enum CoverFormat {
    Webp,
    Jpeg,
}

/// Cover thumbnails are named `<sha256 of the EPUB>.webp` (or `.jpg` where the webview cannot
/// encode WebP). Anything else, including path separators, is rejected.
fn parse_cover_name(name: &str) -> Option<CoverFormat> {
    let (hash, format) = if let Some(h) = name.strip_suffix(".webp") {
        (h, CoverFormat::Webp)
    } else if let Some(h) = name.strip_suffix(".jpg") {
        (h, CoverFormat::Jpeg)
    } else {
        return None;
    };
    (hash.len() == 64 && hash.bytes().all(|b| b.is_ascii_hexdigit())).then_some(format)
}

fn has_magic(format: &CoverFormat, bytes: &[u8]) -> bool {
    match format {
        CoverFormat::Webp => bytes.len() > 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP",
        CoverFormat::Jpeg => bytes.len() > 3 && bytes[0..3] == [0xFF, 0xD8, 0xFF],
    }
}

/// Writes a cover thumbnail into `<app data>/covers`. This is the app's only write path for
/// image files: the frontend has no fs write permission, so dialog-granted EPUB paths can never
/// be written to. Body: raw image bytes. Header `x-cover-name`: `<sha256>.webp|.jpg`.
#[tauri::command]
fn save_cover(request: Request<'_>, paths: State<'_, AppPaths>) -> Result<String, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected raw image bytes".into());
    };
    let name = request
        .headers()
        .get("x-cover-name")
        .and_then(|v| v.to_str().ok())
        .ok_or("missing x-cover-name header")?;
    let format = parse_cover_name(name).ok_or("invalid cover file name")?;
    if bytes.len() > MAX_COVER_BYTES || !has_magic(&format, bytes) {
        return Err("cover must be a WebP or JPEG image under 5 MB matching its name".into());
    }
    let target = paths.covers_dir.join(name);
    let tmp = paths.covers_dir.join(format!("{name}.tmp"));
    std::fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &target).map_err(|e| e.to_string())?;
    Ok(name.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        // Remembers the fs scope granted through the import dialogs across restarts.
        // Must be registered after the fs plugin.
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let covers_dir = data_dir.join("covers");
            std::fs::create_dir_all(&covers_dir)?;

            // Absolute path: tauri-plugin-sql would otherwise resolve against the app *config*
            // dir, but CLAUDE.md keeps app data (DB, covers) in the app *data* dir.
            let db_url = format!("sqlite:{}", data_dir.join(DB_FILE_NAME).display());
            app.handle().plugin(
                tauri_plugin_sql::Builder::default()
                    .add_migrations(&db_url, migrations())
                    .build(),
            )?;
            app.manage(AppPaths { db_url, covers_dir });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_db_url, save_cover])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cover_names() {
        let hash = "a".repeat(64);
        assert_eq!(parse_cover_name(&format!("{hash}.webp")), Some(CoverFormat::Webp));
        assert_eq!(parse_cover_name(&format!("{hash}.jpg")), Some(CoverFormat::Jpeg));
        assert_eq!(parse_cover_name("../x.webp"), None);
        assert_eq!(parse_cover_name(&format!("{hash}.png")), None);
        assert_eq!(parse_cover_name(&format!("{}.webp", "g".repeat(64))), None);
        assert_eq!(parse_cover_name(&format!("..\\{hash}.webp")), None);
        assert_eq!(parse_cover_name(&format!("{hash}.webp.exe")), None);
    }

    #[test]
    fn magic_bytes() {
        assert!(has_magic(&CoverFormat::Webp, b"RIFF\0\0\0\0WEBPVP8 "));
        assert!(!has_magic(&CoverFormat::Webp, b"\x89PNG\r\n\x1a\n\0\0\0\0\0"));
        assert!(has_magic(&CoverFormat::Jpeg, b"\xFF\xD8\xFF\xE0\0\x10JFIF"));
        assert!(!has_magic(&CoverFormat::Jpeg, b"RIFF\0\0\0\0WEBPVP8 "));
    }
}
