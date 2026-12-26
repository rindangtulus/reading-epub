//! "Pulihkan dari cadangan…" (CLAUDE.md "Cadangan data"): the user's data is never at risk.
//!
//! 1. [`stage`]: the chosen backup is unpacked into `restore/new` and checked there (checksums,
//!    integrity, version, schema) and migrated there. The app's own files aren't touched.
//! 2. [`arm`]: after the user confirmed, the current data is backed up to
//!    `backups/sebelum-pemulihan`, and `restore/state.json` says the restore is ready.
//! 3. The app restarts, and [`start`] swaps the database before anything opens it. The old files
//!    are moved to `restore/old`, not deleted.
//!
//! Every step of the swap is a rename, and the state file is written before the first one. An
//! app that stops anywhere in between finds the state at its next start and puts the old files
//! back. The old files go once the restored database has been opened by a second start.

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};
use sqlx::{ConnectOptions, Connection};
use tauri_plugin_sql::Migration;

use crate::app_name::APP_NAME;
use crate::backup::{
    backup_secs, from_newer_app, not_a_backup, open_db, read_backup, read_counts, Counts, DB_ENTRY, SAFETY_DIR,
};
use crate::database::{
    applied_versions, backup_key, iso_time, make_backup, migrator, plan, prepare, stamp_secs, sync_file, time_stamp,
    DbProblem, DbStatus, Plan, BACKUPS_KEPT,
};
use crate::parse_cover_name;

/// The files SQLite keeps next to a database, in the order they are moved away. The database
/// itself goes last: once it is in `old`, everything that belongs to it is there too.
const SIDE_FILES: [&str; 3] = ["-journal", "-shm", "-wal"];
const STATE_NAME: &str = "state.json";
/// A raw copy of a database that can't be read: `library-YYYYMMDD-HHMMSS-rusak`.
const RAW_PREFIX: &str = "library-";
const RAW_SUFFIX: &str = "-rusak";

/// Where a data profile keeps its files.
#[derive(Debug, Clone)]
pub struct Dirs {
    pub data: PathBuf,
    /// How long a rename waits for a file that is still open: the app that just restarted may
    /// need a moment to let go of the database.
    pub patience: Duration,
}

impl Dirs {
    pub fn new(data: PathBuf) -> Self {
        Self { data, patience: Duration::from_secs(8) }
    }
    pub fn db(&self) -> PathBuf {
        self.data.join(crate::DB_FILE_NAME)
    }
    pub fn covers(&self) -> PathBuf {
        self.data.join("covers")
    }
    pub fn backups(&self) -> PathBuf {
        self.data.join(crate::BACKUPS_DIR_NAME)
    }
    fn safety(&self) -> PathBuf {
        self.backups().join(SAFETY_DIR)
    }
    fn root(&self) -> PathBuf {
        self.data.join("restore")
    }
    fn staged(&self) -> PathBuf {
        self.root().join("new")
    }
    fn staged_db(&self) -> PathBuf {
        self.staged().join(DB_ENTRY)
    }
    fn staged_covers(&self) -> PathBuf {
        self.staged().join("covers")
    }
    fn old(&self) -> PathBuf {
        self.root().join("old")
    }
    fn old_db(&self) -> PathBuf {
        self.old().join(crate::DB_FILE_NAME)
    }
    fn state(&self) -> PathBuf {
        self.root().join(STATE_NAME)
    }
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(suffix);
    PathBuf::from(name)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
enum Phase {
    /// Confirmed and backed up; the next start swaps.
    Ready,
    /// Files are being moved. Found at a start: the app stopped halfway, put the old ones back.
    Swapping,
    /// The restored database is in use. The old files stay until the next start opened it again.
    Done,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct State {
    phase: Phase,
    /// When the backup was made (ISO time).
    created_at: Option<String>,
    /// The backup of the data before the restore.
    safety: Option<PathBuf>,
    /// There was a database to put aside.
    had_db: bool,
    /// Covers this restore adds, to remove again when it is undone.
    added_covers: Vec<String>,
}

/// What happened to a restore, for the page to tell once.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    pub restored: bool,
    /// Why it was undone.
    pub detail: Option<String>,
    pub created_at: Option<String>,
    pub safety: Option<PathBuf>,
}

/// The chosen backup next to the current data, for the confirmation.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    pub file: PathBuf,
    pub created_at: Option<String>,
    /// Only a ZIP knows it.
    pub app_version: Option<String>,
    /// How many covers the backup has; `None` for a database file, which has none.
    pub covers: Option<usize>,
    pub counts: Counts,
    /// `None` when the current database can't be read.
    pub current: Option<Counts>,
}

/// Points where a test can make the swap fail, or the app stop.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Step {
    BeforeCovers,
    BeforeMove,
    SideFilesMoved,
    OldDbMoved,
    NewDbInPlace,
    BeforeDone,
}

impl Step {
    #[cfg(any(test, feature = "test-hooks"))]
    pub const ALL: [Step; 6] = [
        Step::BeforeCovers,
        Step::BeforeMove,
        Step::SideFilesMoved,
        Step::OldDbMoved,
        Step::NewDbInPlace,
        Step::BeforeDone,
    ];
}

pub type Hook<'a> = &'a mut (dyn FnMut(Step) -> Result<(), String> + Send);

// ---- Files ---------------------------------------------------------------------------------

/// Another program (or the app that is just closing) still has the file open.
fn is_busy(e: &std::io::Error) -> bool {
    // ERROR_ACCESS_DENIED, ERROR_SHARING_VIOLATION, ERROR_LOCK_VIOLATION
    e.kind() == std::io::ErrorKind::PermissionDenied || (cfg!(windows) && matches!(e.raw_os_error(), Some(5 | 32 | 33)))
}

/// Runs `action`, again and again while the file is in use, for at most `patience`.
fn patiently(patience: Duration, mut action: impl FnMut() -> std::io::Result<()>) -> std::io::Result<()> {
    let started = std::time::Instant::now();
    loop {
        match action() {
            Err(e) if is_busy(&e) && started.elapsed() < patience => std::thread::sleep(Duration::from_millis(100)),
            result => return result,
        }
    }
}

fn move_file(dirs: &Dirs, from: &Path, to: &Path) -> Result<(), String> {
    patiently(dirs.patience, || std::fs::rename(from, to)).map_err(|e| format!("{}: {e}", from.display()))
}

fn remove_if_there(dirs: &Dirs, path: &Path) -> Result<(), String> {
    patiently(dirs.patience, || match std::fs::remove_file(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        result => result,
    })
    .map_err(|e| format!("{}: {e}", path.display()))
}

fn write_state(dirs: &Dirs, state: &State) -> Result<(), String> {
    let tmp = with_suffix(&dirs.state(), ".tmp");
    std::fs::create_dir_all(dirs.root()).map_err(|e| e.to_string())?;
    std::fs::write(&tmp, serde_json::to_vec_pretty(state).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    sync_file(&tmp)?;
    std::fs::rename(&tmp, dirs.state()).map_err(|e| e.to_string())
}

/// `None`: no restore. `Some(None)`: there is a state, but it can't be read.
fn read_state(dirs: &Dirs) -> Option<Option<State>> {
    match std::fs::read(dirs.state()) {
        Ok(bytes) => Some(serde_json::from_slice(&bytes).ok()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(_) => Some(None),
    }
}

/// Whether files of the old database are still aside.
fn old_files_aside(dirs: &Dirs) -> bool {
    dirs.old_db().exists() || SIDE_FILES.iter().any(|s| with_suffix(&dirs.old_db(), s).exists())
}

/// Deletes what a finished restore kept, then its state. Files that can't go yet keep the state.
fn remove_old(dirs: &Dirs) -> Result<(), String> {
    if dirs.old().exists() {
        std::fs::remove_dir_all(dirs.old()).map_err(|e| e.to_string())?;
    }
    match std::fs::remove_file(dirs.state()) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
        _ => {}
    }
    let _ = std::fs::remove_dir(dirs.root());
    Ok(())
}

// ---- 1. Check the chosen backup --------------------------------------------------------------

/// Unpacks and checks a backup in `restore/new`. Only that folder is written.
pub async fn stage(source: &Path, dirs: &Dirs, migrations: &[Migration], now: u64) -> Result<Preview, String> {
    discard(dirs);
    let result = stage_in(source, dirs, migrations, now).await;
    if result.is_err() {
        discard(dirs);
    }
    result
}

/// Forgets a backup that was checked but not restored.
pub fn discard(dirs: &Dirs) {
    let _ = std::fs::remove_dir_all(dirs.staged());
    let _ = std::fs::remove_dir(dirs.root()); // only when nothing else is in it
}

async fn stage_in(source: &Path, dirs: &Dirs, migrations: &[Migration], now: u64) -> Result<Preview, String> {
    std::fs::create_dir_all(dirs.staged()).map_err(|e| e.to_string())?;
    let (created_at, app_version, covers) = match kind_of(source)? {
        Kind::Zip => {
            let manifest = read_backup(source, Some(&dirs.staged()))?;
            (Some(manifest.created_at), Some(manifest.app_version), Some(manifest.files.len() - 1))
        }
        Kind::Database => {
            if with_suffix(source, "-wal").metadata().is_ok_and(|m| m.len() > 0) {
                return Err("Database itu sedang dipakai, jadi isinya belum lengkap. Pilih file cadangan.".into());
            }
            std::fs::copy(source, dirs.staged_db()).map_err(|e| format!("File cadangan tidak bisa dibaca: {e}"))?;
            let name = source.file_name().and_then(|n| n.to_str()).unwrap_or_default();
            let modified = || {
                let time = source.metadata().ok()?.modified().ok()?;
                Some(time.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs())
            };
            (backup_secs(name).or_else(modified).map(iso_time), None, None)
        }
    };
    let counts = check_database(dirs, migrations, now).await?;
    let current = match open_db(&dirs.db()).await {
        Ok(mut conn) => {
            let counts = read_counts(&mut conn).await.ok();
            let _ = conn.close().await;
            counts
        }
        Err(_) => None,
    };
    Ok(Preview { file: source.to_path_buf(), created_at, app_version, covers, counts, current })
}

enum Kind {
    Zip,
    Database,
}

/// By content, not by extension.
fn kind_of(source: &Path) -> Result<Kind, String> {
    use std::io::Read;
    let mut head = Vec::new();
    std::fs::File::open(source)
        .and_then(|f| f.take(16).read_to_end(&mut head))
        .map_err(|e| format!("File cadangan tidak bisa dibuka: {e}"))?;
    if head.starts_with(b"PK\x03\x04") {
        Ok(Kind::Zip)
    } else if head == b"SQLite format 3\0" {
        Ok(Kind::Database)
    } else {
        Err(not_a_backup())
    }
}

/// Integrity, version, migrations and schema of the database in `restore/new`.
async fn check_database(dirs: &Dirs, migrations: &[Migration], now: u64) -> Result<Counts, String> {
    let path = dirs.staged_db();
    let broken = |e: String| format!("Database di cadangan ini rusak: {e}");
    let mut conn = open_db(&path).await.map_err(|e| broken(e.to_string()))?;
    let looked = async {
        let report: Vec<String> = sqlx::query_scalar("PRAGMA integrity_check(5)")
            .fetch_all(&mut conn)
            .await
            .map_err(|e| broken(e.to_string()))?;
        if report != ["ok"] {
            return Err(broken(report.join("; ")));
        }
        let applied = applied_versions(&mut conn).await.map_err(|e| broken(e.to_string()))?;
        let known: Vec<i64> = migrations.iter().map(|m| m.version).collect();
        if applied.is_empty() {
            return Err(not_a_backup());
        }
        if plan(&applied, &known) == Plan::Newer {
            return Err(from_newer_app());
        }
        // The app's database uses a WAL file; a backup copy doesn't.
        sqlx::query("PRAGMA journal_mode = WAL").execute(&mut conn).await.map_err(|e| e.to_string())?;
        Ok(())
    }
    .await;
    let _ = conn.close().await;
    looked?;

    // An older backup is migrated here, so a migration that fails does so before the swap.
    let status = prepare(&path, &dirs.staged().join("backups"), migrations, now).await;
    if status.problem.is_some() {
        return Err(broken(status.detail.unwrap_or_default()));
    }
    let _ = std::fs::remove_dir_all(dirs.staged().join("backups"));

    let mut conn = open_db(&path).await.map_err(|e| broken(e.to_string()))?;
    let read = async {
        if schema(&mut conn).await? != expected_schema(migrations).await? {
            return Ok(None);
        }
        read_counts(&mut conn).await.map(Some)
    }
    .await;
    let closed = conn.close().await;
    let counts = read.map_err(|e| broken(e.to_string()))?.ok_or_else(not_a_backup)?;
    closed.map_err(|e| broken(e.to_string()))?;
    // Closing wrote the WAL back: the database is one complete file, ready to move.
    if with_suffix(&path, "-wal").metadata().is_ok_and(|m| m.len() > 0) {
        return Err(broken("tidak bisa ditutup dengan rapi".into()));
    }
    sync_file(&path)?;
    Ok(counts)
}

/// The tables, indexes, triggers and views of a database, without SQLite's own.
async fn schema(conn: &mut SqliteConnection) -> Result<Vec<(String, String, String)>, sqlx::Error> {
    sqlx::query_as("SELECT type, name, tbl_name FROM sqlite_master WHERE name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY 1, 2")
        .fetch_all(conn)
        .await
}

async fn expected_schema(migrations: &[Migration]) -> Result<Vec<(String, String, String)>, sqlx::Error> {
    let mut conn = SqliteConnectOptions::new().in_memory(true).connect().await?;
    migrator(migrations).run(&mut conn).await?;
    let expected = schema(&mut conn).await;
    conn.close().await?;
    expected
}

// ---- 2. Confirmed ----------------------------------------------------------------------------

/// Backs up the current data and marks the checked backup as ready for the next start. `healthy`:
/// the app is using its database, so a failed backup of it stops the restore; a database the app
/// can't open is copied as it is instead. Returns where the current data was saved.
pub async fn arm(dirs: &Dirs, created_at: Option<String>, healthy: bool, now: u64) -> Result<Option<PathBuf>, String> {
    if !dirs.staged_db().is_file() {
        return Err("Cadangan belum diperiksa. Pilih filenya lagi.".into());
    }
    if read_state(dirs).is_some_and(|s| s.is_none_or(|s| s.phase != Phase::Done)) {
        return Err("Pemulihan lain belum selesai. Tutup app, buka lagi, lalu coba lagi.".into());
    }
    let had_db = dirs.db().exists();
    let safety = if had_db { Some(back_up_current(dirs, healthy, now).await?) } else { None };
    // Files kept from an earlier restore: that restored database has been in use since.
    remove_old(dirs)?;
    write_state(dirs, &State { phase: Phase::Ready, created_at, safety: safety.clone(), had_db, added_covers: Vec::new() })?;
    Ok(safety)
}

async fn back_up_current(dirs: &Dirs, healthy: bool, now: u64) -> Result<PathBuf, String> {
    let dir = dirs.safety();
    let copied = async {
        let mut conn = open_db(&dirs.db()).await.map_err(|e| e.to_string())?;
        let result = async {
            let version = applied_versions(&mut conn).await.map_err(|e| e.to_string())?.into_iter().max().unwrap_or(0);
            make_backup(&mut conn, &dir, now, version).await
        }
        .await;
        let _ = conn.close().await;
        result
    }
    .await;
    let made = match copied {
        Err(_) if !healthy => copy_raw(dirs, &dir, now),
        result => result,
    }
    .map_err(|e| format!("Data sekarang gagal dicadangkan, jadi pemulihan tidak dijalankan: {e}"))?;
    prune_safety(&dir);
    Ok(made)
}

/// The database files exactly as they are, in a folder of their own.
fn copy_raw(dirs: &Dirs, dir: &Path, now: u64) -> Result<PathBuf, String> {
    let target = dir.join(format!("{RAW_PREFIX}{}{RAW_SUFFIX}", time_stamp(now)));
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    std::fs::create_dir(&target).map_err(|e| e.to_string())?;
    for suffix in SIDE_FILES.iter().copied().chain([""]) {
        let from = with_suffix(&dirs.db(), suffix);
        if from.exists() {
            let to = target.join(from.file_name().unwrap_or_default());
            std::fs::copy(&from, &to).map_err(|e| e.to_string())?;
            sync_file(&to)?;
        }
    }
    Ok(target)
}

/// The time stamp of a raw copy's folder name.
fn raw_stamp(name: &str) -> Option<String> {
    let stamp = name.strip_prefix(RAW_PREFIX)?.strip_suffix(RAW_SUFFIX)?;
    stamp_secs(stamp).map(|_| stamp.to_owned())
}

/// Keeps the newest three backups made before restores: database files and raw copies together.
/// Anything else in the folder is left alone.
fn prune_safety(dir: &Path) {
    let mut found: Vec<((String, u32), PathBuf, bool)> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            let is_dir = e.file_type().ok()?.is_dir();
            let key = if is_dir { (raw_stamp(&name)?, 1) } else { backup_key(&name)? };
            Some((key, e.path(), is_dir))
        })
        .collect();
    found.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, path, is_dir) in found.into_iter().skip(BACKUPS_KEPT) {
        if is_dir {
            // Only the files copy_raw made, and the folder only when nothing else is in it.
            for suffix in SIDE_FILES.iter().copied().chain([""]) {
                let _ = std::fs::remove_file(with_suffix(&path.join(crate::DB_FILE_NAME), suffix));
            }
            let _ = std::fs::remove_dir(&path);
        } else {
            let _ = std::fs::remove_file(&path);
        }
    }
}

// ---- 3. The swap, at the next start ----------------------------------------------------------

/// Finishes or undoes a pending restore, then prepares the database (database::prepare). Call it
/// before anything opens the database. The outcome is `None` when there was no restore.
pub async fn start(dirs: &Dirs, migrations: &[Migration], now: u64, hook: Hook<'_>) -> (DbStatus, Option<Outcome>) {
    let ready = async || prepare(&dirs.db(), &dirs.backups(), migrations, now).await;
    let state = match read_state(dirs) {
        None if !old_files_aside(dirs) => {
            discard(dirs); // a backup that was checked but never confirmed
            return (ready().await, None);
        }
        // The state is gone or unreadable (never by this code: it is written atomically, first, and
        // removed last), and both databases are there: which one is current can't be known. Use the
        // one in its place and leave the other where it is.
        None | Some(None) if dirs.db().exists() && dirs.old_db().exists() => {
            eprintln!("Old database files left in {}", dirs.old().display());
            return (ready().await, None);
        }
        // Only the old one is there, or files that belong to it: put them back.
        None | Some(None) => State {
            phase: Phase::Swapping,
            created_at: None,
            safety: None,
            had_db: old_files_aside(dirs) || dirs.db().exists(),
            added_covers: Vec::new(),
        },
        Some(Some(state)) => state,
    };
    let undone = match state.phase {
        Phase::Done => {
            let status = ready().await;
            if status.problem.is_none() {
                // The restored database opened a second time: the old one has served. The state goes
                // last: old files without it would look like an unfinished restore.
                if let Err(e) = remove_old(dirs) {
                    eprintln!("Old database files not removed yet: {e}");
                }
            }
            return (status, None);
        }
        Phase::Swapping => format!("{APP_NAME} tertutup sebelum pemulihan selesai"),
        Phase::Ready => match swap(dirs, &state, migrations, now, hook).await {
            Ok(status) => {
                let outcome =
                    Outcome { restored: true, detail: None, created_at: state.created_at, safety: state.safety };
                return (status, Some(outcome));
            }
            Err(e) => e,
        },
    };
    // `added_covers` was written with the phase, after `state` was read.
    let state = read_state(dirs).flatten().unwrap_or(state);
    if let Err(e) = roll_back(dirs, &state) {
        let status = DbStatus {
            problem: Some(DbProblem::RestoreIncomplete),
            detail: Some(format!("{undone}\n{e}")),
            db_path: dirs.db(),
            backups_dir: dirs.backups(),
            backup: state.safety,
            backup_made: false,
            db_version: None,
            app_version: migrations.iter().map(|m| m.version).max().unwrap_or(0),
        };
        return (status, None);
    }
    let outcome =
        Outcome { restored: false, detail: Some(undone), created_at: state.created_at, safety: state.safety };
    (ready().await, Some(outcome))
}

async fn swap(
    dirs: &Dirs,
    state: &State,
    migrations: &[Migration],
    now: u64,
    hook: Hook<'_>,
) -> Result<DbStatus, String> {
    if !dirs.staged_db().is_file() {
        return Err("cadangan yang sudah disiapkan tidak ada lagi".into());
    }
    let added_covers = missing_covers(dirs)?;
    let mut state = State { phase: Phase::Swapping, added_covers, ..state.clone() };
    std::fs::create_dir_all(dirs.old()).map_err(|e| e.to_string())?;
    write_state(dirs, &state)?;

    // Covers first: adding them changes nothing for the old data, and a full disk shows here.
    hook(Step::BeforeCovers)?;
    std::fs::create_dir_all(dirs.covers()).map_err(|e| e.to_string())?;
    for name in &state.added_covers {
        let tmp = dirs.covers().join(format!("{name}.tmp"));
        std::fs::copy(dirs.staged_covers().join(name), &tmp)
            .and_then(|_| std::fs::rename(&tmp, dirs.covers().join(name)))
            .map_err(|e| format!("cover tidak bisa disalin: {e}"))?;
    }

    hook(Step::BeforeMove)?;
    for suffix in SIDE_FILES {
        let from = with_suffix(&dirs.db(), suffix);
        if from.exists() {
            move_file(dirs, &from, &with_suffix(&dirs.old_db(), suffix))?;
        }
    }
    hook(Step::SideFilesMoved)?;
    if state.had_db {
        move_file(dirs, &dirs.db(), &dirs.old_db())?;
    }
    hook(Step::OldDbMoved)?;
    move_file(dirs, &dirs.staged_db(), &dirs.db())?;
    hook(Step::NewDbInPlace)?;

    let status = prepare(&dirs.db(), &dirs.backups(), migrations, now).await;
    if status.problem.is_some() {
        return Err(format!("database dari cadangan tidak bisa dibuka: {}", status.detail.unwrap_or_default()));
    }
    hook(Step::BeforeDone)?;
    state.phase = Phase::Done;
    write_state(dirs, &state)?;
    let _ = std::fs::remove_dir_all(dirs.staged());
    Ok(status)
}

/// The backup's covers that the app doesn't have yet. Existing ones are never overwritten.
fn missing_covers(dirs: &Dirs) -> Result<Vec<String>, String> {
    let entries = match std::fs::read_dir(dirs.staged_covers()) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.to_string()),
    };
    Ok(entries
        .flatten()
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| parse_cover_name(n).is_some() && !dirs.covers().join(n).exists())
        .collect())
}

/// Puts the old files back exactly as they were. It can stop anywhere and run again.
fn roll_back(dirs: &Dirs, state: &State) -> Result<(), String> {
    let db = dirs.db();
    if state.had_db {
        if dirs.old_db().exists() {
            // Everything at the database's place belongs to the restored one.
            for suffix in SIDE_FILES {
                remove_if_there(dirs, &with_suffix(&db, suffix))?;
            }
            move_file(dirs, &dirs.old_db(), &db)?;
        }
        if !db.exists() {
            return Err(format!("{}: file tidak ada", db.display()));
        }
        // The old database is in place, so are its side files unless they are still aside.
        for suffix in SIDE_FILES {
            let from = with_suffix(&dirs.old_db(), suffix);
            if from.exists() {
                move_file(dirs, &from, &with_suffix(&db, suffix))?;
            }
        }
    } else {
        for suffix in SIDE_FILES.iter().copied().chain([""]) {
            remove_if_there(dirs, &with_suffix(&db, suffix))?;
        }
    }
    for name in state.added_covers.iter().filter(|n| parse_cover_name(n).is_some()) {
        let _ = std::fs::remove_file(dirs.covers().join(name));
        let _ = std::fs::remove_file(dirs.covers().join(format!("{name}.tmp")));
    }
    let _ = std::fs::remove_dir_all(dirs.staged());
    let _ = std::fs::remove_dir(dirs.old());
    // Last: until here, the next start would do all of this again.
    remove_if_there(dirs, &dirs.state())?;
    let _ = std::fs::remove_dir(dirs.root());
    Ok(())
}

#[cfg(test)]
#[path = "restore_tests.rs"]
mod tests;
