mod app_name;
mod backup;
mod data_commands;
mod database;
mod export;
mod instance;
mod profile;
mod restore;
#[cfg(feature = "test-hooks")]
mod test_hooks;

// Test-only commands must never ship: a release build with them fails here (the frontend's
// VITE_TEST_HOOKS is refused the same way in vite.config.ts).
#[cfg(all(feature = "test-hooks", not(debug_assertions)))]
compile_error!("the `test-hooks` feature is for test builds only and must not be in a release build");

use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::ipc::{InvokeBody, Request};
use tauri::{Emitter, Manager, RunEvent, State, WebviewWindowBuilder, Window, WindowEvent};
use tauri_plugin_sql::{Migration, MigrationKind};

use app_name::app_title;
use database::DbStatus;
use data_commands::DataState;
use instance::{Claim, Instance};
use profile::Profile;
use restore::Dirs;

/// File name of the SQLite database inside the app data directory.
const DB_FILE_NAME: &str = "library.db";
/// Folder (next to the database) for the backups made before migrations.
const BACKUPS_DIR_NAME: &str = "backups";
/// Upper bound for one cover thumbnail written by `save_cover`.
const MAX_COVER_BYTES: usize = 5 * 1024 * 1024;
/// Event asking the page to save unsaved state (reading position) before the app closes.
const CLOSE_REQUESTED_EVENT: &str = "app:close-requested";
/// How long the page gets to save before the window closes anyway.
const CLOSE_TIMEOUT: Duration = Duration::from_secs(2);

/// Closing the main window waits for the page to flush its reading position (see
/// `on_close_requested`). `closing` is set once a close is underway, so repeated clicks on the
/// close button don't start more timers, and the second, real close goes through.
#[derive(Default)]
struct CloseGate {
    closing: AtomicBool,
}

/// Locations owned by the app for the active data profile, resolved once at startup.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppPaths {
    /// Connection string for `Database.load` (the database `database::prepare` migrated).
    db_url: String,
    covers_dir: PathBuf,
    /// `None` for the user's Library (release builds only); `"dev"`, or `"test"` for automated tests.
    profile: Option<String>,
}

fn migrations() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "books and settings",
            sql: include_str!("../migrations/0001_init.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "books.finished_at",
            sql: include_str!("../migrations/0002_finished_at.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "highlights",
            sql: include_str!("../migrations/0003_highlights.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "bookmarks",
            sql: include_str!("../migrations/0004_bookmarks.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "vocab",
            sql: include_str!("../migrations/0005_vocab.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "dictionary_cache",
            sql: include_str!("../migrations/0006_dictionary_cache.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "shelf_order",
            sql: include_str!("../migrations/0007_shelf_order.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "collections",
            sql: include_str!("../migrations/0008_collections.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 9,
            description: "reading_sessions",
            sql: include_str!("../migrations/0009_reading_sessions.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 10,
            description: "reading_stats",
            sql: include_str!("../migrations/0010_reading_stats.sql"),
            kind: MigrationKind::Up,
        },
    ]
}

#[tauri::command]
fn get_app_paths(paths: State<'_, AppPaths>) -> &AppPaths {
    paths.inner()
}

/// Whether the database is ready (the page asks before it opens it), or why not.
#[tauri::command]
fn get_db_status(status: State<'_, DbStatus>) -> &DbStatus {
    status.inner()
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

/// Writes a cover thumbnail into the profile's `covers` folder. This is the app's only write path for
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

/// Deletes a cover thumbnail from the profile's `covers` folder, used when a book is removed
/// from the Library. Only names `save_cover` could have written are accepted, so this can never
/// reach anything else (and never an EPUB). A missing file is not an error.
#[tauri::command]
fn delete_cover(name: String, paths: State<'_, AppPaths>) -> Result<(), String> {
    parse_cover_name(&name).ok_or("invalid cover file name")?;
    match std::fs::remove_file(paths.covers_dir.join(&name)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// Called by the page once it has saved everything after `app:close-requested`.
#[tauri::command]
fn finish_close(window: Window) -> Result<(), String> {
    window.destroy().map_err(|e| e.to_string())
}

/// The close button on the main window: instead of closing at once, ask the page to save its
/// reading position (it then calls `finish_close`). If the page doesn't answer in time (hung or
/// still loading), close anyway: the app must always be closable.
fn on_close_requested(window: &Window, api: &tauri::CloseRequestApi) {
    if window.label() != "main" {
        return;
    }
    let gate = window.state::<CloseGate>();
    if gate.closing.swap(true, Ordering::SeqCst) {
        return; // a close is already waiting for the page; let it finish
    }
    // From here on a new start waits for this one to end instead of asking for its window.
    window.state::<Arc<Instance>>().leave();
    api.prevent_close();
    if window.emit(CLOSE_REQUESTED_EVENT, ()).is_err() {
        let _ = window.destroy();
        return;
    }
    let window = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(CLOSE_TIMEOUT);
        let _ = window.destroy(); // no-op error if finish_close already closed it
    });
}

/// A native error box shown before the app (and any window) exists; returns when it is closed.
#[cfg(desktop)]
fn show_startup_error(title: &str, text: &str) {
    rfd::MessageDialog::new()
        .set_level(rfd::MessageLevel::Error)
        .set_title(title)
        .set_description(text)
        .set_buttons(rfd::MessageButtons::Ok)
        .show();
}

#[cfg(not(desktop))]
fn show_startup_error(_title: &str, _text: &str) {}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let profile = profile::from_env().unwrap_or_else(|err| {
        eprintln!("{}", err.message());
        show_startup_error(&format!("{}: profil data tidak valid", app_name::APP_NAME), &err.dialog_text());
        std::process::exit(2);
    });
    let profile_subdir = profile.as_ref().map(Profile::subdir);
    let context: tauri::Context = tauri::generate_context!();

    // Before anything touches the profile's data.
    let claimed =
        instance::claim(&context.config().identifier, profile.as_ref().map(Profile::name), instance::ANSWER_TIMEOUT);
    let instance = match claimed {
        Claim::First(instance) => instance,
        Claim::Shown => return,
        Claim::NoAnswer => {
            let title = app_title(profile.as_ref().map(Profile::name));
            show_startup_error(
                &title,
                &format!(
                    "{title} sudah terbuka, tetapi tidak menjawab.\n\nTunggu sebentar lalu coba lagi. Bila tetap \
                     begini, tutup {} lewat Task Manager.",
                    app_name::APP_NAME
                ),
            );
            std::process::exit(3);
        }
    };

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        // Remembers the fs scope granted through the import dialogs across restarts, per data
        // profile (local fork, see plugins/tauri-plugin-persisted-scope/VENDOR.md).
        // Must be registered after the fs plugin.
        .plugin(tauri_plugin_persisted_scope::init_in_subdir(profile_subdir.clone()))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .manage(CloseGate::default())
        .manage(Arc::clone(&instance))
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                on_close_requested(window, api);
            }
        })
        .setup(move |app| {
            let mut data_dir = app.path().app_data_dir()?;
            if let Some(sub) = &profile_subdir {
                data_dir = data_dir.join(sub);
            }
            let covers_dir = data_dir.join("covers");
            std::fs::create_dir_all(&covers_dir)?;

            // A pending restore, then backup and migrations, before anything opens the database
            // (src/restore.rs, src/database.rs). When that fails the SQL plugin isn't registered
            // at all: the page shows why and nothing can write to the database.
            let dirs = Dirs::new(data_dir);
            let db_path = dirs.db();
            let mut hook = restore_hook(profile.as_ref());
            let (status, outcome) =
                tauri::async_runtime::block_on(restore::start(&dirs, &migrations(), database::now_secs(), &mut *hook));
            let ready = status.problem.is_none();
            if ready {
                app.handle().plugin(tauri_plugin_sql::Builder::default().build())?;
            }
            app.manage(status);
            app.manage(DataState::new(dirs, outcome));

            // Absolute path: tauri-plugin-sql would otherwise resolve against the app *config*
            // dir, but CLAUDE.md keeps app data (DB, covers) in the app *data* dir.
            let db_url = format!("sqlite:{}", db_path.display());

            create_main_window(app, profile.as_ref())?;
            let handle = app.handle().clone();
            instance.listen(move |instance| {
                let app = handle.clone();
                let _ = handle.run_on_main_thread(move || show_main_window(&app, &instance));
            });
            app.manage(AppPaths {
                db_url,
                covers_dir,
                profile: profile.as_ref().map(|p| p.name().to_owned()),
            });
            if ready {
                start_auto_backup(app.handle().clone());
            }
            Ok(())
        });

    // Test-only commands exist only in builds with the `test-hooks` feature (npm run tauri:test).
    #[cfg(not(feature = "test-hooks"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        get_app_paths,
        get_db_status,
        save_cover,
        delete_cover,
        finish_close,
        export::export_markdown,
        data_commands::get_auto_backup,
        data_commands::take_restore_outcome,
        data_commands::backup_now,
        data_commands::restore_pick,
        data_commands::restore_cancel,
        data_commands::restore_start,
        data_commands::restarts_itself,
        data_commands::restart_app,
        export::export_csv
    ]);
    #[cfg(feature = "test-hooks")]
    let builder = builder.invoke_handler(tauri::generate_handler![
        get_app_paths,
        get_db_status,
        save_cover,
        delete_cover,
        finish_close,
        export::export_markdown,
        data_commands::get_auto_backup,
        data_commands::take_restore_outcome,
        data_commands::backup_now,
        data_commands::restore_pick,
        data_commands::restore_cancel,
        data_commands::restore_start,
        data_commands::restarts_itself,
        data_commands::restart_app,
        export::export_csv,
        test_hooks::test_import_paths,
        test_hooks::test_export_csv,
        test_hooks::test_backup_to,
        test_hooks::test_restore_check
    ]);

    builder.build(context).expect("error while building tauri application").run(|app, event| {
        if let RunEvent::ExitRequested { .. } = event {
            app.state::<Arc<Instance>>().leave();
        }
    });
}

/// The app was opened again: bring its window to the front.
fn show_main_window(app: &tauri::AppHandle, instance: &Instance) {
    let Some(window) = app.get_webview_window("main") else { return };
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
    instance.answer();
}

/// The weekly backup, on its own thread and connection, once the app has been open for a moment.
fn start_auto_backup(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(backup::AUTO_DELAY);
        let data = app.state::<DataState>();
        tauri::async_runtime::block_on(data.auto.run(&data.dirs.db(), &data.auto_dir(), database::now_secs()));
    });
}

type RestoreHook = Box<dyn FnMut(restore::Step) -> Result<(), String> + Send>;

/// Nothing to do between the steps of a restore; tests make it fail or stop the app there.
#[cfg(not(feature = "test-hooks"))]
fn restore_hook(_profile: Option<&Profile>) -> RestoreHook {
    Box::new(|_| Ok(()))
}
#[cfg(feature = "test-hooks")]
fn restore_hook(profile: Option<&Profile>) -> RestoreHook {
    test_hooks::restore_hook(profile)
}

/// The main window comes from tauri.conf.json (`create: false`) and is built here, so a
/// non-default profile gets its own WebView data folder (and can run next to the user's
/// instance). The title is the app name, with a "[profile]" suffix.
fn create_main_window(app: &tauri::App, profile: Option<&Profile>) -> tauri::Result<()> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .cloned()
        .expect("tauri.conf.json defines the main window");
    let mut builder =
        WebviewWindowBuilder::from_config(app.handle(), &config)?.title(app_title(profile.map(Profile::name)));
    if let Some(profile) = profile {
        let webview_dir = app.path().app_local_data_dir()?.join(profile.subdir()).join("webview");
        builder = builder.data_directory(webview_dir);
    }
    builder.build()?;
    Ok(())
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
