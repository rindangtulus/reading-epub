//! Commands for automated tests only. This module is compiled only with the cargo feature
//! `test-hooks`, which `npm run tauri:test` enables; normal and release builds don't contain it.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_fs::FsExt;

use crate::AppPaths;

/// The only data profile these commands work in (CLAUDE.md "Pengujian").
const TEST_PROFILE: &str = "test";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportTarget {
    path: PathBuf,
    is_dir: bool,
}

fn is_epub(path: &Path) -> bool {
    path.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("epub"))
}

/// What the import dialogs do, without a dialog: grants each path to the fs scope (folders
/// recursively; persisted per profile like a dialog pick) and returns them for the page to
/// import. Only in the test profile.
#[tauri::command]
pub fn test_import_paths(
    app: AppHandle,
    app_paths: State<'_, AppPaths>,
    paths: Vec<String>,
) -> Result<Vec<ImportTarget>, String> {
    if app_paths.profile.as_deref() != Some(TEST_PROFILE) {
        return Err(format!("test_import_paths only works in the \"{TEST_PROFILE}\" profile"));
    }
    let scope = app.fs_scope();
    paths
        .iter()
        .map(|raw| {
            let path = std::path::absolute(raw).map_err(|e| format!("{raw}: {e}"))?;
            if path.is_dir() {
                scope.allow_directory(&path, true).map_err(|e| e.to_string())?;
                Ok(ImportTarget { path, is_dir: true })
            } else if path.is_file() && is_epub(&path) {
                scope.allow_file(&path).map_err(|e| e.to_string())?;
                Ok(ImportTarget { path, is_dir: false })
            } else {
                Err(format!("{raw}: not a folder or an .epub file"))
            }
        })
        .collect()
}

/// What "Ekspor CSV" does after the Save dialog, without a dialog: writes `content` to `path`
/// (the same checks and the same bytes). Only in the test profile.
#[tauri::command]
pub fn test_export_csv(app_paths: State<'_, AppPaths>, path: String, content: String) -> Result<String, String> {
    if app_paths.profile.as_deref() != Some(TEST_PROFILE) {
        return Err(format!("test_export_csv only works in the \"{TEST_PROFILE}\" profile"));
    }
    let path = std::path::absolute(&path).map_err(|e| format!("{path}: {e}"))?;
    crate::export::write_export(&path, crate::export::ExportKind::Csv, &content)?;
    Ok(path.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn epub_extension() {
        assert!(is_epub(Path::new("a/b.epub")));
        assert!(is_epub(Path::new("B.EPUB")));
        assert!(!is_epub(Path::new("b.pdf")));
        assert!(!is_epub(Path::new("epub")));
    }
}
