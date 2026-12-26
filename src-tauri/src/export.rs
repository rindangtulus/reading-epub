//! Exports (highlights as Markdown, Vocab as CSV): the only place the app writes a file outside
//! its own data folder. The frontend has no fs write permission and no save-dialog permission;
//! these commands open the Save dialog themselves and write only to the path the user picked.

use std::io::Read;
use std::path::{Path, PathBuf};

use tauri::WebviewWindow;
use tauri_plugin_dialog::DialogExt;

/// Upper bound for one export.
const MAX_EXPORT_BYTES: usize = 32 * 1024 * 1024;
/// UTF-8 byte order mark: Excel reads a CSV file as UTF-8 only when it starts with one.
const UTF8_BOM: &str = "\u{FEFF}";

/// What an export writes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum ExportKind {
    Markdown,
    Csv,
}

impl ExportKind {
    fn extension(self) -> &'static str {
        match self {
            Self::Markdown => "md",
            Self::Csv => "csv",
        }
    }
    fn filter_name(self) -> &'static str {
        match self {
            Self::Markdown => "Markdown",
            Self::Csv => "CSV",
        }
    }
    fn title(self) -> &'static str {
        match self {
            Self::Markdown => "Ekspor highlight",
            Self::Csv => "Ekspor Vocab",
        }
    }
    /// File name used when the page sends none that is usable.
    fn fallback_name(self) -> &'static str {
        match self {
            Self::Markdown => "Highlight.md",
            Self::Csv => "Vocab.csv",
        }
    }
    fn wrong_extension(self) -> &'static str {
        match self {
            Self::Markdown => "Hanya bisa menyimpan file Markdown (.md).",
            Self::Csv => "Hanya bisa menyimpan file CSV (.csv).",
        }
    }
    /// The bytes written for `content`: a CSV file starts with the UTF-8 BOM (once).
    pub(crate) fn file_bytes(self, content: &str) -> Vec<u8> {
        match self {
            Self::Markdown => content.as_bytes().to_vec(),
            Self::Csv => {
                let body = content.strip_prefix(UTF8_BOM).unwrap_or(content);
                format!("{UTF8_BOM}{body}").into_bytes()
            }
        }
    }
}

/// The suggested name, without any folder part the page might have put in it.
fn default_file_name(name: &str, kind: ExportKind) -> String {
    // The last part after any / or \ (not Path::file_name: on Windows "a:b" is a drive).
    let last = name.trim().rsplit(['/', '\\']).next().unwrap_or_default();
    let base: String = last.chars().filter(|c| !c.is_control() && !r#"<>:"|?*"#.contains(*c)).collect();
    let base = base.trim().trim_end_matches('.').trim().to_string();
    if base.is_empty() {
        return kind.fallback_name().into();
    }
    if has_extension(Path::new(&base), kind) {
        base
    } else {
        format!("{base}.{}", kind.extension())
    }
}

fn has_extension(path: &Path, kind: ExportKind) -> bool {
    path.extension().is_some_and(|e| e.eq_ignore_ascii_case(kind.extension()))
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

/// Whether the picked path may be written: a file name with the kind's extension, and when
/// something is there already, an ordinary file that is not an EPUB (never a folder, a link, or
/// a book).
pub(crate) fn check_export_target(path: &Path, kind: ExportKind) -> Result<(), String> {
    if !has_extension(path, kind) {
        return Err(kind.wrong_extension().into());
    }
    check_existing(path)
}

/// What is at `path` already may be replaced: an ordinary file that is not an EPUB.
fn check_existing(path: &Path) -> Result<(), String> {
    match std::fs::symlink_metadata(path) {
        Ok(meta) if meta.file_type().is_symlink() => {
            Err("File itu adalah pintasan (link); pilih nama file lain.".into())
        }
        Ok(meta) if !meta.is_file() => Err("Di lokasi itu ada folder dengan nama yang sama.".into()),
        Ok(_) if looks_like_epub(path) => Err("File EPUB tidak boleh ditimpa.".into()),
        _ => Ok(()),
    }
}

/// Like [`check_export_target`], for a backup: a .zip file.
pub(crate) fn check_backup_target(path: &Path) -> Result<(), String> {
    if !path.extension().is_some_and(|e| e.eq_ignore_ascii_case("zip")) {
        return Err("Nama file cadangan harus berakhiran .zip.".into());
    }
    check_existing(path)
}

/// Writes an export to `path` after checking it (see `check_export_target`).
pub(crate) fn write_export(path: &Path, kind: ExportKind, content: &str) -> Result<(), String> {
    if content.len() > MAX_EXPORT_BYTES {
        return Err("Hasil ekspor terlalu besar.".into());
    }
    check_export_target(path, kind)?;
    std::fs::write(path, kind.file_bytes(content)).map_err(|e| format!("File tidak bisa disimpan: {e}"))
}

/// Asks where to save `content` (the Save dialog, starting with `default_name`) and writes it
/// there. `None` when the user cancels: nothing is written.
fn save_with_dialog(
    window: &WebviewWindow,
    kind: ExportKind,
    default_name: &str,
    content: &str,
) -> Result<Option<String>, String> {
    if content.len() > MAX_EXPORT_BYTES {
        return Err("Hasil ekspor terlalu besar.".into());
    }
    let picked = window
        .dialog()
        .file()
        .set_parent(window)
        .set_title(kind.title())
        .set_file_name(default_file_name(default_name, kind))
        .add_filter(kind.filter_name(), &[kind.extension()])
        .blocking_save_file();
    let Some(picked) = picked else {
        return Ok(None);
    };
    let path: PathBuf = picked.into_path().map_err(|e| e.to_string())?;
    write_export(&path, kind, content)?;
    Ok(Some(path.display().to_string()))
}

/// Highlights as Markdown.
#[tauri::command]
pub(crate) async fn export_markdown(
    window: WebviewWindow,
    default_name: String,
    content: String,
) -> Result<Option<String>, String> {
    save_with_dialog(&window, ExportKind::Markdown, &default_name, &content)
}

/// Vocab as CSV (UTF-8 with a BOM, for Excel and Anki).
#[tauri::command]
pub(crate) async fn export_csv(
    window: WebviewWindow,
    default_name: String,
    content: String,
) -> Result<Option<String>, String> {
    save_with_dialog(&window, ExportKind::Csv, &default_name, &content)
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
        use ExportKind::{Csv, Markdown};
        assert_eq!(default_file_name("Laut Bercerita - Highlight.md", Markdown), "Laut Bercerita - Highlight.md");
        assert_eq!(default_file_name("..\\..\\Windows\\x.md", Markdown), "x.md");
        assert_eq!(default_file_name("../etc/passwd", Markdown), "passwd.md");
        assert_eq!(default_file_name("a:b*c?.md", Markdown), "abc.md");
        assert_eq!(default_file_name("buku.epub", Markdown), "buku.epub.md");
        assert_eq!(default_file_name("  ", Markdown), "Highlight.md");
        assert_eq!(default_file_name("...", Markdown), "Highlight.md");
        assert_eq!(default_file_name("Vocab - Semua kata", Csv), "Vocab - Semua kata.csv");
        assert_eq!(default_file_name("kata.CSV", Csv), "kata.CSV");
        assert_eq!(default_file_name("kata.md", Csv), "kata.md.csv");
        assert_eq!(default_file_name("", Csv), "Vocab.csv");
    }

    #[test]
    fn only_markdown_files() {
        let dir = temp_dir("ext");
        let md = ExportKind::Markdown;
        assert!(check_export_target(&dir.join("catatan.md"), md).is_ok());
        assert!(check_export_target(&dir.join("CATATAN.MD"), md).is_ok());
        assert!(check_export_target(&dir.join("buku.epub"), md).is_err());
        assert!(check_export_target(&dir.join("catatan.txt"), md).is_err());
        assert!(check_export_target(&dir.join("catatan"), md).is_err());
        assert!(check_export_target(&dir.join("x.md.exe"), md).is_err());
        assert!(check_export_target(&dir.join("kata.csv"), md).is_err());
        let csv = ExportKind::Csv;
        assert!(check_export_target(&dir.join("kata.csv"), csv).is_ok());
        assert!(check_export_target(&dir.join("kata.md"), csv).is_err());
        assert!(check_export_target(&dir.join("buku.epub"), csv).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn never_over_a_book_or_a_folder() {
        let dir = temp_dir("existing");
        let old = dir.join("lama.md");
        std::fs::write(&old, "# lama").unwrap();
        assert!(check_export_target(&old, ExportKind::Markdown).is_ok(), "an older export may be replaced");

        let disguised = dir.join("buku-asli.md");
        let mut epub = b"PK\x03\x04".to_vec();
        epub.extend_from_slice(&[0u8; 26]);
        epub.extend_from_slice(b"mimetypeapplication/epub+zip");
        std::fs::write(&disguised, &epub).unwrap();
        assert!(check_export_target(&disguised, ExportKind::Markdown).is_err(), "an EPUB renamed to .md is never replaced");

        let folder = dir.join("folder.md");
        std::fs::create_dir(&folder).unwrap();
        assert!(check_export_target(&folder, ExportKind::Markdown).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn csv_starts_with_one_bom() {
        let bytes = ExportKind::Csv.file_bytes("kata,arti\r\n");
        assert_eq!(&bytes[..3], b"\xEF\xBB\xBF");
        assert_eq!(&bytes[3..], b"kata,arti\r\n");
        assert_eq!(ExportKind::Csv.file_bytes("\u{FEFF}a"), ExportKind::Csv.file_bytes("a"));
        assert_eq!(ExportKind::Markdown.file_bytes("# a"), b"# a");

        let dir = temp_dir("csv");
        let path = dir.join("vocab.csv");
        write_export(&path, ExportKind::Csv, "kata\r\ncafé\r\n").unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), "\u{FEFF}kata\r\ncafé\r\n".as_bytes());
        assert!(write_export(&dir.join("vocab.md"), ExportKind::Csv, "x").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
