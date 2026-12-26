//! The database file at startup (CLAUDE.md "Keamanan data"): a backup before pending migrations,
//! the migrations themselves, and the status the page reads before it touches the database.
//!
//! Migrations run here, before the window exists, and not in tauri-plugin-sql: the plugin runs
//! them on the page's first `Database.load` and forgets them once tried, so a page that retried
//! after a failed migration got a database without them. Here a failure stops the app with a
//! clear message instead, and the SQL plugin isn't even registered.
//!
//! The migrator is built exactly like the plugin builds it (same versions, descriptions, SQL and
//! so the same checksums, same table `_sqlx_migrations`), so databases the plugin migrated carry on.

use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use sqlx::migrate::{Migration as SqlxMigration, MigrationType, Migrator};
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection, SqliteJournalMode};
use sqlx::{ConnectOptions, Connection, SqlSafeStr};
use tauri_plugin_sql::{Migration, MigrationKind};

/// Backups kept in the backups folder; older ones are removed after a new one is made.
pub const BACKUPS_KEPT: usize = 3;

const BACKUP_PREFIX: &str = "library-";
const BACKUP_SUFFIX: &str = ".db";
/// Added to a backup's name while it is being written.
const PARTIAL_SUFFIX: &str = ".tmp";

/// Why the app can't use its database. The page shows a blocking screen for each.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum DbProblem {
    /// The file can't be opened or read as a database.
    OpenFailed,
    /// Migrations this app doesn't know were applied: a newer version of the app made it.
    NewerVersion,
    /// The backup before migrating failed, so nothing was migrated.
    BackupFailed,
    /// A migration failed (and was rolled back).
    MigrationFailed,
    /// A restore stopped halfway and the old files can't be put back yet (src/restore.rs). The
    /// database isn't opened: the next start tries again.
    RestoreIncomplete,
}

/// The outcome of [`prepare`], for `get_db_status`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbStatus {
    /// `None`: the database is ready (and fully migrated).
    pub problem: Option<DbProblem>,
    /// The underlying error, for "Detail teknis".
    pub detail: Option<String>,
    pub db_path: PathBuf,
    pub backups_dir: PathBuf,
    /// The backup made at this start, else the newest one in the backups folder (if any).
    pub backup: Option<PathBuf>,
    /// True when `backup` was made at this start.
    pub backup_made: bool,
    /// Highest migration version in the database before this start (None: new or unreadable).
    pub db_version: Option<i64>,
    /// Highest migration version this app knows.
    pub app_version: i64,
}

/// What a database needs, from its applied migration versions and the ones this app knows.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Plan {
    UpToDate,
    Pending,
    /// Has versions this app doesn't know (a newer app migrated it).
    Newer,
}

pub(crate) fn plan(applied: &[i64], known: &[i64]) -> Plan {
    if applied.iter().any(|v| !known.contains(v)) {
        Plan::Newer
    } else if known.iter().any(|v| !applied.contains(v)) {
        Plan::Pending
    } else {
        Plan::UpToDate
    }
}

/// The migrator tauri-plugin-sql would build from the same list (see its `MigrationList`).
pub(crate) fn migrator(migrations: &[Migration]) -> Migrator {
    Migrator::with_migrations(
        migrations
            .iter()
            .filter(|m| matches!(m.kind, MigrationKind::Up))
            .map(|m| {
                SqlxMigration::new(
                    m.version,
                    m.description.into(),
                    MigrationType::ReversibleUp,
                    m.sql.into_sql_str(),
                    false,
                )
            })
            .collect(),
    )
}

/// Seconds since 1970-01-01 UTC.
pub fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// UTC date and time (year, month, day, hour, minute, second) of a Unix time.
fn utc_parts(secs: u64) -> (i64, u32, u32, u32, u32, u32) {
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    // Howard Hinnant's civil_from_days.
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let month = (if mp < 10 { mp + 3 } else { mp - 9 }) as u32;
    let year = yoe + era * 400 + i64::from(month <= 2);
    (year, month, day, (rem / 3_600) as u32, (rem % 3_600 / 60) as u32, (rem % 60) as u32)
}

/// `YYYYMMDD-HHMMSS` (UTC), the time stamp in backup names.
pub(crate) fn time_stamp(secs: u64) -> String {
    let (y, mo, d, h, mi, s) = utc_parts(secs);
    format!("{y:04}{mo:02}{d:02}-{h:02}{mi:02}{s:02}")
}

/// `YYYY-MM-DDTHH:MM:SSZ`.
pub(crate) fn iso_time(secs: u64) -> String {
    let (y, mo, d, h, mi, s) = utc_parts(secs);
    format!("{y:04}-{mo:02}-{d:02}T{h:02}:{mi:02}:{s:02}Z")
}

/// The Unix time of a [`time_stamp`]; `None` when it isn't a real one.
pub(crate) fn stamp_secs(stamp: &str) -> Option<u64> {
    if stamp.len() != 15 || !stamp.is_ascii() || stamp.as_bytes()[8] != b'-' {
        return None;
    }
    let n = |r: std::ops::Range<usize>| stamp[r].parse::<i64>().ok();
    let (year, month, day) = (n(0..4)?, n(4..6)?, n(6..8)?);
    // Howard Hinnant's days_from_civil.
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let doy = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    let days = era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468;
    let secs = u64::try_from(days * 86_400 + n(9..11)? * 3_600 + n(11..13)? * 60 + n(13..15)?).ok()?;
    (time_stamp(secs) == stamp).then_some(secs)
}

/// `library-YYYYMMDD-HHMMSS-v<version>.db` (UTC), with `-<seq>` when that name is taken.
fn backup_file_name(secs: u64, version: i64, seq: u32) -> String {
    let seq = if seq > 1 { format!("-{seq}") } else { String::new() };
    format!("{BACKUP_PREFIX}{}-v{version}{seq}{BACKUP_SUFFIX}", time_stamp(secs))
}

/// Sort key of a backup file name (time stamp, then seq); `None` for any other file.
pub(crate) fn backup_key(name: &str) -> Option<(String, u32)> {
    let rest = name.strip_prefix(BACKUP_PREFIX)?.strip_suffix(BACKUP_SUFFIX)?;
    let mut parts = rest.split('-');
    let (date, time, version) = (parts.next()?, parts.next()?, parts.next()?);
    let seq = match parts.next() {
        Some(s) => s.parse::<u32>().ok().filter(|&n| n > 1)?,
        None => 1,
    };
    let digits = |s: &str, n: usize| s.len() == n && s.bytes().all(|b| b.is_ascii_digit());
    let version_ok = version.strip_prefix('v').is_some_and(|v| !v.is_empty() && v.bytes().all(|b| b.is_ascii_digit()));
    (parts.next().is_none() && digits(date, 8) && digits(time, 6) && version_ok).then(|| (format!("{date}-{time}"), seq))
}

/// Backup file names, newest first; other files are left out.
fn backups_newest_first(names: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut found: Vec<((String, u32), String)> =
        names.into_iter().filter_map(|n| backup_key(&n).map(|k| (k, n))).collect();
    found.sort_by(|a, b| b.0.cmp(&a.0));
    found.into_iter().map(|(_, n)| n).collect()
}

pub(crate) fn list_backups(dir: &Path) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    backups_newest_first(
        entries
            .flatten()
            .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
            .filter_map(|e| e.file_name().into_string().ok()),
    )
}

pub(crate) fn newest_backup(dir: &Path) -> Option<PathBuf> {
    list_backups(dir).into_iter().next().map(|n| dir.join(n))
}

/// Removes all but the newest [`BACKUPS_KEPT`] backups (only files named like a backup), and
/// what an interrupted backup left behind.
pub(crate) fn prune_backups(dir: &Path) {
    let unfinished = std::fs::read_dir(dir).into_iter().flatten().flatten().filter(|e| {
        let name = e.file_name();
        name.to_str().and_then(|n| n.strip_suffix(PARTIAL_SUFFIX)).is_some_and(|n| backup_key(n).is_some())
    });
    for entry in unfinished {
        let _ = std::fs::remove_file(entry.path());
    }
    for name in list_backups(dir).into_iter().skip(BACKUPS_KEPT) {
        if let Err(e) = std::fs::remove_file(dir.join(&name)) {
            eprintln!("Old backup {name} not removed: {e}");
        }
    }
}

/// Copies the database (including what is still in its WAL file) into a new backup file.
pub(crate) async fn make_backup(
    conn: &mut SqliteConnection,
    dir: &Path,
    secs: u64,
    version: i64,
) -> Result<PathBuf, String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("backup folder {}: {e}", dir.display()))?;
    let target = (1..100)
        .map(|seq| dir.join(backup_file_name(secs, version, seq)))
        .find(|p| !p.exists())
        .ok_or("no free backup file name")?;
    // Written under another name first: an app closed halfway never leaves a file that looks like
    // a finished backup.
    let mut partial = target.clone().into_os_string();
    partial.push(PARTIAL_SUFFIX);
    let partial = PathBuf::from(partial);
    let _ = std::fs::remove_file(&partial);
    snapshot(conn, &partial).await?;
    std::fs::rename(&partial, &target).map_err(|e| {
        let _ = std::fs::remove_file(&partial);
        e.to_string()
    })?;
    Ok(target)
}

/// Copies the database, with what is still in its WAL file, into the new file `target`.
pub(crate) async fn snapshot(conn: &mut SqliteConnection, target: &Path) -> Result<(), String> {
    let target_str = target.to_str().ok_or("backup path is not valid UTF-8")?.to_owned();
    let result = sqlx::query("VACUUM INTO ?1").bind(target_str).execute(&mut *conn).await;
    let size = std::fs::metadata(target).map(|m| m.len()).unwrap_or(0);
    match result {
        // On the disk before anything relies on it.
        Ok(_) if size > 0 => sync_file(target),
        outcome => {
            let _ = std::fs::remove_file(target); // never leave half a backup behind
            Err(match outcome {
                Err(e) => e.to_string(),
                Ok(_) => "the backup file is empty".into(),
            })
        }
    }
}

/// Waits until a file's content is on the disk.
pub(crate) fn sync_file(path: &Path) -> Result<(), String> {
    std::fs::OpenOptions::new().write(true).open(path).and_then(|f| f.sync_all()).map_err(|e| e.to_string())
}

pub(crate) async fn applied_versions(conn: &mut SqliteConnection) -> Result<Vec<i64>, sqlx::Error> {
    let has_table: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '_sqlx_migrations')",
    )
    .fetch_one(&mut *conn)
    .await?;
    if !has_table {
        return Ok(Vec::new());
    }
    sqlx::query_scalar("SELECT version FROM _sqlx_migrations ORDER BY version")
        .fetch_all(&mut *conn)
        .await
}

/// Backs up (when migrations are pending) and migrates the database at `db_path`. Never panics;
/// every problem ends up in the returned status. `now` (Unix seconds) names the backup.
pub async fn prepare(db_path: &Path, backups_dir: &Path, migrations: &[Migration], now: u64) -> DbStatus {
    let mut status = DbStatus {
        problem: None,
        detail: None,
        db_path: db_path.to_path_buf(),
        backups_dir: backups_dir.to_path_buf(),
        backup: None,
        backup_made: false,
        db_version: None,
        app_version: migrations.iter().map(|m| m.version).max().unwrap_or(0),
    };
    if let Err((problem, detail)) = prepare_inner(&mut status, migrations, now).await {
        status.problem = Some(problem);
        status.detail = Some(detail);
        if status.backup.is_none() {
            // The newest of the backups before migrations and the weekly ones.
            let candidates = [newest_backup(backups_dir), newest_backup(&backups_dir.join(crate::backup::AUTO_DIR))];
            let key = |p: &PathBuf| p.file_name().and_then(|n| n.to_str()).and_then(backup_key);
            status.backup = candidates.into_iter().flatten().max_by_key(key);
        }
    }
    status
}

async fn prepare_inner(status: &mut DbStatus, migrations: &[Migration], now: u64) -> Result<(), (DbProblem, String)> {
    // A new database is made like tauri-plugin-sql made it (sqlx create_database: WAL mode).
    let fresh = !status.db_path.exists();
    let mut options = SqliteConnectOptions::new().filename(&status.db_path).create_if_missing(fresh);
    if fresh {
        options = options.journal_mode(SqliteJournalMode::Wal);
    }
    let open_failed = |e: sqlx::Error| (DbProblem::OpenFailed, e.to_string());
    let mut conn = options.connect().await.map_err(open_failed)?;
    let result = async {
        let applied = applied_versions(&mut conn).await.map_err(open_failed)?;
        status.db_version = applied.iter().copied().max();
        let known: Vec<i64> = migrations.iter().map(|m| m.version).collect();
        match plan(&applied, &known) {
            Plan::Newer => {
                return Err((
                    DbProblem::NewerVersion,
                    format!(
                        "database version {}, this app knows up to version {}",
                        status.db_version.unwrap_or(0),
                        status.app_version
                    ),
                ));
            }
            Plan::Pending if !fresh && !applied.is_empty() => {
                let version = status.db_version.unwrap_or(0);
                let backup = make_backup(&mut conn, &status.backups_dir, now, version)
                    .await
                    .map_err(|e| (DbProblem::BackupFailed, e))?;
                status.backup = Some(backup);
                status.backup_made = true;
                prune_backups(&status.backups_dir);
            }
            _ => {}
        }
        // Always run: it also checks the checksums of applied migrations, like the plugin did.
        migrator(migrations)
            .run(&mut conn)
            .await
            .map_err(|e| (DbProblem::MigrationFailed, e.to_string()))
    }
    .await;
    let _ = conn.close().await;
    result
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    #[test]
    fn plans() {
        let known = [1, 2, 3];
        assert_eq!(plan(&[1, 2, 3], &known), Plan::UpToDate);
        assert_eq!(plan(&[1, 2], &known), Plan::Pending);
        assert_eq!(plan(&[], &known), Plan::Pending);
        assert_eq!(plan(&[1, 2, 3, 4], &known), Plan::Newer);
        assert_eq!(plan(&[1, 4], &known), Plan::Newer);
    }

    #[test]
    fn utc_dates() {
        assert_eq!(utc_parts(0), (1970, 1, 1, 0, 0, 0));
        assert_eq!(utc_parts(951_782_400), (2000, 2, 29, 0, 0, 0));
        assert_eq!(utc_parts(1_798_247_730), (2026, 12, 26, 1, 15, 30));
        assert_eq!(utc_parts(1_798_761_599), (2026, 12, 31, 23, 59, 59));
        assert_eq!(utc_parts(1_798_761_600), (2027, 1, 1, 0, 0, 0));
    }

    #[test]
    fn time_stamps_round_trip() {
        for secs in [0, 951_782_400, 1_798_247_730, 1_798_761_599, 1_798_761_600] {
            assert_eq!(stamp_secs(&time_stamp(secs)), Some(secs));
        }
        assert_eq!(iso_time(1_798_247_730), "2026-12-26T01:15:30Z");
        for bad in ["20261301-000000", "20260230-000000", "20261226-250000", "20261226011530", "2026122é-01153"] {
            assert_eq!(stamp_secs(bad), None, "{bad}");
        }
    }

    #[test]
    fn backup_names() {
        let secs = 1_798_247_730;
        assert_eq!(backup_file_name(secs, 9, 1), "library-20261226-011530-v9.db");
        assert_eq!(backup_file_name(secs, 9, 2), "library-20261226-011530-v9-2.db");
        assert!(backup_key("library-20261226-011530-v9.db").is_some());
        assert!(backup_key("library-20261226-011530-v12-3.db").is_some());
        for other in [
            "library.db",
            "library-20261226-011530.db",
            "library-2026122-011530-v9.db",
            "library-20261226-011530-v9-1.db",
            "library-20261226-011530-vx.db",
            "library-20261226-011530-v9.db.tmp",
            "notes.txt",
        ] {
            assert_eq!(backup_key(other), None, "{other}");
        }
    }

    #[test]
    fn newest_first_ignores_other_files() {
        let names = [
            "library-20261201-000000-v8.db",
            "notes.txt",
            "library-20261226-011530-v9.db",
            "library-20261226-011530-v9-2.db",
            "library-20250101-120000-v5.db",
        ];
        assert_eq!(
            backups_newest_first(names.map(String::from)),
            vec![
                "library-20261226-011530-v9-2.db",
                "library-20261226-011530-v9.db",
                "library-20261201-000000-v8.db",
                "library-20250101-120000-v5.db",
            ]
        );
    }

    /// A folder under the system temp dir, removed afterwards (never the app's own data).
    pub(crate) struct TempDir(pub(crate) PathBuf);
    impl TempDir {
        pub(crate) fn new(name: &str) -> Self {
            let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().subsec_nanos();
            let dir = std::env::temp_dir().join(format!("reading-epub-dbtest-{name}-{}-{nanos}", std::process::id()));
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
        fn db(&self) -> PathBuf {
            self.0.join("library.db")
        }
        fn backups(&self) -> PathBuf {
            self.0.join("backups")
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    pub(crate) const NOW: u64 = 1_798_247_730;
    pub(crate) fn run<F: std::future::Future>(f: F) -> F::Output {
        tauri::async_runtime::block_on(f)
    }

    pub(crate) async fn open(path: &Path) -> SqliteConnection {
        SqliteConnectOptions::new().filename(path).connect().await.unwrap()
    }

    /// A database migrated up to `version` by the plugin's way of migrating, with some rows.
    pub(crate) async fn database_at(path: &Path, version: i64) {
        let mut conn = SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(true)
            .journal_mode(SqliteJournalMode::Wal)
            .connect()
            .await
            .unwrap();
        migrator(&crate::migrations()).run_to(version, &mut conn).await.unwrap();
        for i in 0..3 {
            sqlx::query(
                "INSERT INTO books (file_path, file_hash, file_size, title, spine_color, spine_text_color, shelf_order, finished_at)
                 VALUES (?1, ?2, 10, ?3, '#000000', '#FFFFFF', ?4, ?5)",
            )
            .bind(format!("C:/b/{i}.epub"))
            .bind(format!("hash{i}"))
            .bind(format!("Buku {i}"))
            .bind(i)
            .bind((i == 0).then_some("2026-01-01T00:00:00.000Z"))
            .execute(&mut conn)
            .await
            .unwrap();
        }
        conn.close().await.unwrap();
    }

    async fn versions(path: &Path) -> Vec<(i64, Vec<u8>, String)> {
        let mut conn = open(path).await;
        let rows = sqlx::query_as(
            "SELECT version, CAST(checksum AS BLOB), CAST(installed_on AS TEXT) FROM _sqlx_migrations ORDER BY version",
        )
            .fetch_all(&mut conn)
            .await
            .unwrap();
        conn.close().await.unwrap();
        rows
    }

    pub(crate) async fn count(path: &Path, table: &str) -> i64 {
        let mut conn = open(path).await;
        let n = sqlx::query_scalar(sqlx::AssertSqlSafe(format!("SELECT COUNT(*) FROM {table}")))
            .fetch_one(&mut conn)
            .await
            .unwrap();
        conn.close().await.unwrap();
        n
    }

    pub(crate) fn latest() -> i64 {
        crate::migrations().iter().map(|m| m.version).max().unwrap()
    }

    #[test]
    fn new_database_is_created_and_migrated_without_backup() {
        let t = TempDir::new("fresh");
        let s = run(prepare(&t.db(), &t.backups(), &crate::migrations(), NOW));
        assert_eq!(s.problem, None, "{:?}", s.detail);
        assert!(!s.backup_made);
        assert!(!t.backups().exists());
        assert_eq!(run(versions(&t.db())).len() as i64, latest());
        let mut conn = run(open(&t.db()));
        let mode: String = run(sqlx::query_scalar("PRAGMA journal_mode").fetch_one(&mut conn)).unwrap();
        run(conn.close()).unwrap();
        assert_eq!(mode, "wal");
    }

    #[test]
    fn up_to_date_database_is_left_alone() {
        let t = TempDir::new("current");
        run(database_at(&t.db(), latest()));
        let before = run(versions(&t.db()));
        let s = run(prepare(&t.db(), &t.backups(), &crate::migrations(), NOW));
        assert_eq!(s.problem, None, "{:?}", s.detail);
        assert!(!s.backup_made);
        assert!(!t.backups().exists());
        assert_eq!(run(versions(&t.db())), before, "nothing ran again");
    }

    #[test]
    fn old_database_is_backed_up_then_migrated() {
        let t = TempDir::new("old");
        run(database_at(&t.db(), 9));
        let before = run(versions(&t.db()));
        let s = run(prepare(&t.db(), &t.backups(), &crate::migrations(), NOW));
        assert_eq!(s.problem, None, "{:?}", s.detail);
        assert!(s.backup_made);
        let backup = s.backup.unwrap();
        assert_eq!(backup, t.backups().join("library-20261226-011530-v9.db"));
        assert_eq!(s.db_version, Some(9));
        // The backup is the database as it was; the database moved on without redoing 1..9.
        assert_eq!(run(versions(&backup)), before);
        let after = run(versions(&t.db()));
        assert_eq!(after.len() as i64, latest());
        assert_eq!(after[..before.len()], before[..]);
        assert_eq!(run(count(&t.db(), "books")), 3);
        assert_eq!(run(count(&t.db(), "book_finishes")), 1);
        assert_eq!(run(count(&backup, "books")), 3);
    }

    #[test]
    fn every_older_version_reaches_the_latest_with_its_rows() {
        for version in 1..latest() {
            let t = TempDir::new(&format!("from-v{version}"));
            run(async {
                let mut conn = SqliteConnectOptions::new()
                    .filename(t.db())
                    .create_if_missing(true)
                    .journal_mode(SqliteJournalMode::Wal)
                    .connect()
                    .await
                    .unwrap();
                migrator(&crate::migrations()).run_to(version, &mut conn).await.unwrap();
                for i in 0..4 {
                    sqlx::query(
                        "INSERT INTO books (file_path, file_hash, file_size, title, spine_color, spine_text_color, shelf_order)
                         VALUES (?1, ?2, 10, 'Buku', '#000000', '#FFFFFF', ?3)",
                    )
                    .bind(format!("C:/b/{i}.epub"))
                    .bind(format!("hash{i}"))
                    .bind(i)
                    .execute(&mut conn)
                    .await
                    .unwrap();
                }
                sqlx::raw_sql("INSERT INTO settings (key, value) VALUES ('x', '1')").execute(&mut conn).await.unwrap();
                conn.close().await.unwrap();
            });
            let before = run(versions(&t.db()));
            let s = run(prepare(&t.db(), &t.backups(), &crate::migrations(), NOW));
            assert_eq!(s.problem, None, "from v{version}: {:?}", s.detail);
            assert!(s.backup_made, "from v{version}");
            let after = run(versions(&t.db()));
            assert_eq!(after.len() as i64, latest(), "from v{version}");
            assert_eq!(after[..before.len()], before[..], "from v{version}: nothing ran again");
            assert_eq!(run(count(&t.db(), "books")), 4, "from v{version}");
            assert_eq!(run(count(&t.db(), "settings")), 1, "from v{version}");
            assert_eq!(run(versions(s.backup.as_ref().unwrap())), before, "from v{version}");
        }
    }

    #[test]
    fn only_the_newest_backups_are_kept() {
        let t = TempDir::new("keep");
        run(database_at(&t.db(), 9));
        std::fs::create_dir_all(t.backups()).unwrap();
        let old = [
            "library-20250101-000000-v6.db",
            "library-20250601-000000-v7.db",
            "library-20260101-000000-v8.db",
        ];
        for name in old {
            std::fs::write(t.backups().join(name), b"old").unwrap();
        }
        std::fs::write(t.backups().join("catatan.txt"), b"not a backup").unwrap();
        let s = run(prepare(&t.db(), &t.backups(), &crate::migrations(), NOW));
        assert_eq!(s.problem, None, "{:?}", s.detail);
        let mut left: Vec<String> = std::fs::read_dir(t.backups())
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        left.sort();
        assert_eq!(
            left,
            vec![
                "catatan.txt",
                "library-20250601-000000-v7.db",
                "library-20260101-000000-v8.db",
                "library-20261226-011530-v9.db",
            ]
        );
    }

    #[test]
    fn failed_migration_is_rolled_back_and_reported() {
        let t = TempDir::new("migfail");
        run(database_at(&t.db(), 9));
        // Migration 10 creates book_finishes: make it collide.
        run(async {
            let mut conn = open(&t.db()).await;
            sqlx::raw_sql("CREATE TABLE book_finishes (x INTEGER)").execute(&mut conn).await.unwrap();
            conn.close().await.unwrap();
        });
        let s = run(prepare(&t.db(), &t.backups(), &crate::migrations(), NOW));
        assert_eq!(s.problem, Some(DbProblem::MigrationFailed));
        assert!(s.detail.unwrap().contains("book_finishes"));
        assert!(s.backup_made && s.backup.as_ref().unwrap().exists());
        assert_eq!(run(versions(&t.db())).len(), 9, "migration 10 rolled back");
        assert_eq!(run(count(&t.db(), "books")), 3);
    }

    #[test]
    fn newer_database_is_not_touched() {
        let t = TempDir::new("newer");
        run(database_at(&t.db(), latest()));
        run(async {
            let mut conn = open(&t.db()).await;
            sqlx::raw_sql(sqlx::AssertSqlSafe(format!(
                "INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time)
                 VALUES ({}, 'from a newer app', 1, x'00', 0)",
                latest() + 2
            )))
            .execute(&mut conn)
            .await
            .unwrap();
            conn.close().await.unwrap();
        });
        let before = run(versions(&t.db()));
        let s = run(prepare(&t.db(), &t.backups(), &crate::migrations(), NOW));
        assert_eq!(s.problem, Some(DbProblem::NewerVersion));
        assert_eq!(s.db_version, Some(latest() + 2));
        assert_eq!(s.app_version, latest());
        assert!(!s.backup_made && !t.backups().exists());
        assert_eq!(run(versions(&t.db())), before);
    }

    #[test]
    fn no_migration_without_a_backup() {
        let t = TempDir::new("nobackup");
        run(database_at(&t.db(), 9));
        std::fs::write(t.backups(), b"a file where the backups folder should be").unwrap();
        let s = run(prepare(&t.db(), &t.backups(), &crate::migrations(), NOW));
        assert_eq!(s.problem, Some(DbProblem::BackupFailed));
        assert!(!s.backup_made && s.backup.is_none());
        assert_eq!(run(versions(&t.db())).len(), 9, "not migrated");
    }

    #[test]
    fn unreadable_file_is_reported() {
        let t = TempDir::new("garbage");
        std::fs::write(t.db(), vec![0x42u8; 4096]).unwrap();
        let s = run(prepare(&t.db(), &t.backups(), &crate::migrations(), NOW));
        assert_eq!(s.problem, Some(DbProblem::OpenFailed));
        assert_eq!(std::fs::read(t.db()).unwrap(), vec![0x42u8; 4096], "file left as it was");
    }

    #[test]
    fn checksums_match_the_migration_files() {
        // tauri-plugin-sql stored sha384(sql) for each migration; this migrator must agree.
        use sha2::{Digest, Sha384};
        let m = migrator(&crate::migrations());
        for (migration, source) in m.iter().zip(crate::migrations()) {
            assert_eq!(migration.checksum.as_ref(), Sha384::digest(source.sql.as_bytes()).as_slice());
            assert_eq!(migration.migration_type, MigrationType::ReversibleUp);
        }
    }
}
