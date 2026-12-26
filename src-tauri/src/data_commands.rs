//! The page's commands for backups and restores (Pengaturan > Data, and the database error
//! screen). The page only asks: file dialogs open here, and only what the user picked in them is
//! written or read. See backup.rs and restore.rs for what they do.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::async_runtime::Mutex as AsyncMutex;
use tauri::{AppHandle, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::app_name::APP_NAME;
use crate::backup::{self, AutoBackup, AutoBackupStatus, AUTO_DIR};
use crate::database::{now_secs, DbProblem, DbStatus};
use crate::export::check_backup_target;
use crate::restore::{self, Dirs, Outcome, Preview};

/// Backups and restores of this run.
pub struct DataState {
    pub dirs: Dirs,
    pub auto: AutoBackup,
    /// What a restore did at this start; the page takes it once.
    pub outcome: Mutex<Option<Outcome>>,
    /// The checked backup (its date), waiting for the user's confirmation. Also keeps two of
    /// these commands from running at the same time.
    pub checked: AsyncMutex<Option<Option<String>>>,
}

impl DataState {
    pub fn new(dirs: Dirs, outcome: Option<Outcome>) -> Self {
        Self { dirs, auto: AutoBackup::default(), outcome: Mutex::new(outcome), checked: AsyncMutex::new(None) }
    }
    pub fn auto_dir(&self) -> PathBuf {
        self.dirs.backups().join(AUTO_DIR)
    }
}

#[tauri::command]
pub fn get_auto_backup(data: State<'_, DataState>) -> AutoBackupStatus {
    data.auto.status(&data.auto_dir())
}

/// The outcome of a restore at this start, once: `None` afterwards.
#[tauri::command]
pub fn take_restore_outcome(data: State<'_, DataState>) -> Option<Outcome> {
    data.outcome.lock().ok().and_then(|mut o| o.take())
}

/// "Cadangkan sekarang…": asks where, writes the ZIP there. `None` when cancelled.
#[tauri::command]
pub async fn backup_now(
    app: AppHandle,
    window: WebviewWindow,
    data: State<'_, DataState>,
    date: String,
) -> Result<Option<String>, String> {
    let name = backup::backup_zip_name(&date)?;
    let picked = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title(format!("Simpan cadangan {APP_NAME}"))
        .set_file_name(name)
        .add_filter("Cadangan (ZIP)", &["zip"])
        .blocking_save_file();
    let Some(picked) = picked else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    write_backup_to(&app, &data, &path).await.map(Some)
}

pub async fn write_backup_to(app: &AppHandle, data: &DataState, path: &Path) -> Result<String, String> {
    check_backup_target(path)?;
    let _one_at_a_time = data.checked.lock().await;
    let work = data.dirs.data.join("backup-work");
    let version = app.package_info().version.to_string();
    backup::write_backup(path, &data.dirs.db(), &data.dirs.covers(), &work, &version, now_secs()).await?;
    Ok(path.display().to_string())
}

/// "Pulihkan dari cadangan…", first step: asks for the file and checks it. `None` when cancelled.
/// `in_backups`: start in the app's own backups folder.
#[tauri::command]
pub async fn restore_pick(
    window: WebviewWindow,
    data: State<'_, DataState>,
    status: State<'_, DbStatus>,
    in_backups: bool,
) -> Result<Option<Preview>, String> {
    let mut dialog = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title(format!("Pilih cadangan {APP_NAME}"))
        .add_filter("Cadangan (ZIP atau database)", &["zip", "db"]);
    if in_backups && data.dirs.backups().is_dir() {
        dialog = dialog.set_directory(data.dirs.backups());
    }
    let Some(picked) = dialog.blocking_pick_file() else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    check_backup(&data, &status, &path).await.map(Some)
}

pub async fn check_backup(data: &DataState, status: &DbStatus, path: &Path) -> Result<Preview, String> {
    if status.problem == Some(DbProblem::RestoreIncomplete) {
        return Err("Pemulihan sebelumnya belum selesai dikembalikan. Tutup app, lalu buka lagi.".into());
    }
    let mut checked = data.checked.lock().await;
    *checked = None;
    // On a thread of its own: unpacking and checking is a lot of blocking work.
    let (dirs, source) = (data.dirs.clone(), path.to_path_buf());
    let preview = tauri::async_runtime::spawn_blocking(move || {
        tauri::async_runtime::block_on(restore::stage(&source, &dirs, &crate::migrations(), now_secs()))
    })
    .await
    .map_err(|e| e.to_string())??;
    *checked = Some(preview.created_at.clone());
    Ok(preview)
}

/// The user said no: the checked backup is forgotten.
#[tauri::command]
pub async fn restore_cancel(data: State<'_, DataState>) -> Result<(), String> {
    if data.checked.lock().await.take().is_some() {
        restore::discard(&data.dirs);
    }
    Ok(())
}

/// The user said yes: backs up the current data, after which the next start restores. The page
/// saved its pending changes before this and calls `restart_app` after it. Returns where the
/// current data was saved.
#[tauri::command]
pub async fn restore_start(data: State<'_, DataState>, status: State<'_, DbStatus>) -> Result<Option<PathBuf>, String> {
    let mut checked = data.checked.lock().await;
    let Some(created_at) = checked.clone() else {
        return Err("Cadangan belum diperiksa. Pilih filenya lagi.".into());
    };
    let safety = restore::arm(&data.dirs, created_at, status.problem.is_none(), now_secs()).await?;
    *checked = None;
    Ok(safety)
}

/// Whether `restart_app` starts the app again. Under `tauri dev` it only closes: the dev server
/// ends with the app, so a restarted one would find nothing to load.
#[tauri::command]
pub fn restarts_itself() -> bool {
    !tauri::is_dev()
}

#[tauri::command]
pub fn restart_app(app: AppHandle) {
    if tauri::is_dev() {
        app.exit(0);
    } else {
        app.request_restart();
    }
}
