//! Commands for automated tests only. This module is compiled only with the cargo feature
//! `test-hooks`, which `npm run tauri:test` enables; normal and release builds don't contain it.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_fs::FsExt;

use crate::data_commands::{check_backup, write_backup_to, DataState};
use crate::database::DbStatus;
use crate::profile::Profile;
use crate::restore::{Preview, Step};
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

/// "Cadangkan sekarang…" after its Save dialog. Only in the test profile.
#[tauri::command]
pub async fn test_backup_to(app: AppHandle, data: State<'_, DataState>, path: String) -> Result<String, String> {
    only_in_test_profile(&app)?;
    write_backup_to(&app, &data, Path::new(&path)).await
}

/// "Pulihkan dari cadangan…" after its Open dialog: checks the file. Only in the test profile.
#[tauri::command]
pub async fn test_restore_check(
    app: AppHandle,
    data: State<'_, DataState>,
    status: State<'_, DbStatus>,
    path: String,
) -> Result<Preview, String> {
    only_in_test_profile(&app)?;
    check_backup(&data, &status, Path::new(&path)).await
}

fn only_in_test_profile(app: &AppHandle) -> Result<(), String> {
    if app.state::<AppPaths>().profile.as_deref() == Some(TEST_PROFILE) {
        Ok(())
    } else {
        Err(format!("only works in the \"{TEST_PROFILE}\" profile"))
    }
}

/// `READING_EPUB_TEST_RESTORE=kill:<step>` ends the process at that step of a restore, as a crash
/// or a power cut would; `fail:<step>` makes the step fail. Steps are named like `Step`
/// ("OldDbMoved"). Only in the test profile.
pub fn restore_hook(profile: Option<&Profile>) -> Box<dyn FnMut(Step) -> Result<(), String> + Send> {
    let wanted = std::env::var("READING_EPUB_TEST_RESTORE").unwrap_or_default();
    let parsed = wanted.split_once(':').and_then(|(what, name)| {
        Step::ALL.into_iter().find(|s| format!("{s:?}") == name).map(|step| (what == "kill", step))
    });
    let active = profile.is_some_and(|p| p.name() == TEST_PROFILE);
    Box::new(move |step| match parsed {
        Some((kill, at)) if active && at == step => {
            if kill {
                std::process::abort();
            }
            Err(format!("uji: gagal di langkah {step:?}"))
        }
        _ => Ok(()),
    })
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
