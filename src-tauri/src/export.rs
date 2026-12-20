//! Exports (highlights as Markdown): the only place the app writes a file outside its own data
//! folder. The frontend has no fs write permission and no save-dialog permission; this command
//! opens the Save dialog itself and writes only to the path the user picked there.

use std::io::Read;
use std::path::{Path, PathBuf};

use tauri::WebviewWindow;
use tauri_plugin_dialog::DialogExt;

/// Upper bound for one export (Markdown text).
const MAX_EXPORT_BYTES: usize = 32 * 1024 * 1024;
/// File name used when the page sends none that is usable.
const FALLBACK_NAME: &str = "Highlight.md";

/// The suggested name, without any folder part the page might have put in it.
fn default_file_name(name: &str) -> String {
    // The last part after any / or \ (not Path::file_name: on Windows "a:b" is a drive).
    let last = name.trim().rsplit(['/', '\\']).next().unwrap_or_default();
    let base: String = last.chars().filter(|c| !c.is_control() && !r#"<>:"|?*"#.contains(*c)).collect();
    let base = base.trim().trim_end_matches('.').trim().to_string();
    if base.is_empty() {
        return FALLBACK_NAME.into();
    }
    if has_md_extension(Path::new(&base)) {
        base
    } else {
        format!("{base}.md")
    }
}

fn has_md_extension(path: &Path) -> bool {
    path.extension().is_some_and(|e| e.eq_ignore_ascii_case("md"))
}

/// An EPUB by its content: a ZIP whose first entry is `mimetype` = `application/epub+zip`.
fn looks_like_epub(path: &Path) -> bool {
    let mut head = [0u8; 58];
    let Ok(mut file) = std::fs::File::open(path) else {
        return false;
    };
    let mut read = 0;
    while read < head.len() {
        match file.read(&mut head[read..]) {
            Ok(0) | Err(_) => break,
            Ok(n) => read += n,
        }
    }
    read >= 4 && head[..4] == *b"PK\x03\x04" && head[..read].windows(20).any(|w| w == b"application/epub+zip")
}

/// Whether the picked path may be written: a `.md` file name, and when something is there
/// already, an ordinary file that is not an EPUB (never a folder, a link, or a book).
pub(crate) fn check_export_target(path: &Path) -> Result<(), String> {
    if !has_md_extension(path) {
        return Err("Hanya bisa menyimpan file Markdown (.md).".into());
    }
    match std::fs::symlink_metadata(path) {
        Ok(meta) if meta.file_type().is_symlink() => {
            Err("File itu adalah pintasan (link); pilih nama file lain.".into())
        }
        Ok(meta) if !meta.is_file() => Err("Di lokasi itu ada folder dengan nama yang sama.".into()),
        Ok(_) if looks_like_epub(path) => Err("File EPUB tidak boleh ditimpa.".into()),
        _ => Ok(()),
    }
}

/// Asks where to save `content` (the Save dialog, starting with `default_name`) and writes it
/// there. `None` when the user cancels: nothing is written.
#[tauri::command]
pub(crate) async fn export_markdown(
    window: WebviewWindow,
    default_name: String,
    content: String,
) -> Result<Option<String>, String> {
    if content.len() > MAX_EXPORT_BYTES {
        return Err("Hasil ekspor terlalu besar.".into());
    }
    let picked = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Ekspor highlight")
        .set_file_name(default_file_name(&default_name))
        .add_filter("Markdown", &["md"])
        .blocking_save_file();
    let Some(picked) = picked else {
        return Ok(None);
    };
    let path: PathBuf = picked.into_path().map_err(|e| e.to_string())?;
    check_export_target(&path)?;
    std::fs::write(&path, content.as_bytes()).map_err(|e| format!("File tidak bisa disimpan: {e}"))?;
    Ok(Some(path.display().to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("reading-epub-export-test-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn default_names() {
        assert_eq!(default_file_name("Laut Bercerita - Highlight.md"), "Laut Bercerita - Highlight.md");
        assert_eq!(default_file_name("..\\..\\Windows\\x.md"), "x.md");
        assert_eq!(default_file_name("../etc/passwd"), "passwd.md");
        assert_eq!(default_file_name("a:b*c?.md"), "abc.md");
        assert_eq!(default_file_name("buku.epub"), "buku.epub.md");
        assert_eq!(default_file_name("  "), FALLBACK_NAME);
        assert_eq!(default_file_name("..."), FALLBACK_NAME);
    }

    #[test]
    fn only_markdown_files() {
        let dir = temp_dir("ext");
        assert!(check_export_target(&dir.join("catatan.md")).is_ok());
        assert!(check_export_target(&dir.join("CATATAN.MD")).is_ok());
        assert!(check_export_target(&dir.join("buku.epub")).is_err());
        assert!(check_export_target(&dir.join("catatan.txt")).is_err());
        assert!(check_export_target(&dir.join("catatan")).is_err());
        assert!(check_export_target(&dir.join("x.md.exe")).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn never_over_a_book_or_a_folder() {
        let dir = temp_dir("existing");
        let old = dir.join("lama.md");
        std::fs::write(&old, "# lama").unwrap();
        assert!(check_export_target(&old).is_ok(), "an older export may be replaced");

        let disguised = dir.join("buku-asli.md");
        let mut epub = b"PK\x03\x04".to_vec();
        epub.extend_from_slice(&[0u8; 26]);
        epub.extend_from_slice(b"mimetypeapplication/epub+zip");
        std::fs::write(&disguised, &epub).unwrap();
        assert!(check_export_target(&disguised).is_err(), "an EPUB renamed to .md is never replaced");

        let folder = dir.join("folder.md");
        std::fs::create_dir(&folder).unwrap();
        assert!(check_export_target(&folder).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
