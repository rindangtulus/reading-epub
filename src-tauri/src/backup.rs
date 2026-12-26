//! Backups of the user's data (CLAUDE.md "Cadangan data"): the weekly automatic copy of the
//! database, and "Cadangkan sekarang…", one ZIP file with the database and the covers.
//!
//! The ZIP holds `library.db`, `covers/<sha256>.webp|.jpg` and `manifest.json` (app identifier,
//! versions, date, counts, and the size and SHA-256 of every file). A backup is recognized by the
//! identifier, never by the app's name. EPUB files are not in it: the app never copies them.

use std::collections::BTreeMap;
use std::fs::File;
use std::io::{BufReader, BufWriter, Read, Seek, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};
use sqlx::{ConnectOptions, Connection};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::app_name::APP_NAME;
use crate::database::{
    applied_versions, backup_key, iso_time, list_backups, make_backup, prune_backups, snapshot, stamp_secs,
};
use crate::{has_magic, parse_cover_name, MAX_COVER_BYTES};

/// The app's identifier (tauri.conf.json): what makes a file one of this app's backups.
pub const IDENTIFIER: &str = "com.rindang.readingepub";
/// Version of the ZIP's layout. A higher one was made by a newer app.
const FORMAT_VERSION: u32 = 1;
const MANIFEST_NAME: &str = "manifest.json";
pub const DB_ENTRY: &str = "library.db";
const COVERS_PREFIX: &str = "covers/";
const MAX_MANIFEST_BYTES: u64 = 64 * 1024 * 1024;

/// Folders inside `backups/`: next to the backups made before migrations, never mixed with them.
pub const AUTO_DIR: &str = "otomatis";
pub const SAFETY_DIR: &str = "sebelum-pemulihan";

/// An automatic backup is made when the last one is older than this.
const AUTO_EVERY_SECS: u64 = 7 * 24 * 60 * 60;
/// How long after the start: the app is open and idle by then.
pub const AUTO_DELAY: Duration = Duration::from_secs(10);

/// How much a database holds, to compare a backup with the current data.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Counts {
    pub books: i64,
    pub highlights: i64,
    pub bookmarks: i64,
    pub vocab: i64,
    /// When a book was last opened (ISO time).
    pub last_opened: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FileEntry {
    pub path: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    /// Checked first; the app name below is only information.
    pub identifier: String,
    pub format_version: u32,
    pub app_name: String,
    pub app_version: String,
    pub db_version: i64,
    /// ISO time (UTC).
    pub created_at: String,
    pub counts: Counts,
    pub files: Vec<FileEntry>,
}

pub async fn open_db(path: &Path) -> Result<SqliteConnection, sqlx::Error> {
    SqliteConnectOptions::new().filename(path).create_if_missing(false).busy_timeout(Duration::from_secs(5)).connect().await
}

pub async fn read_counts(conn: &mut SqliteConnection) -> Result<Counts, sqlx::Error> {
    let (books, highlights, bookmarks, vocab, last_opened) = sqlx::query_as(
        "SELECT (SELECT COUNT(*) FROM books), (SELECT COUNT(*) FROM highlights), (SELECT COUNT(*) FROM bookmarks),
                (SELECT COUNT(*) FROM vocab), (SELECT MAX(last_opened_at) FROM books)",
    )
    .fetch_one(&mut *conn)
    .await?;
    Ok(Counts { books, highlights, bookmarks, vocab, last_opened })
}

// ---- Automatic backup ----------------------------------------------------------------------

/// The automatic backup of this run, for the note in Pengaturan > Data.
#[derive(Default)]
pub struct AutoBackup {
    /// Why this run's backup failed.
    error: Mutex<Option<String>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoBackupStatus {
    dir: PathBuf,
    /// The newest automatic backup.
    last: Option<PathBuf>,
    /// When it was made (ISO time).
    last_at: Option<String>,
    error: Option<String>,
}

impl AutoBackup {
    pub fn status(&self, dir: &Path) -> AutoBackupStatus {
        let last = list_backups(dir).into_iter().next();
        AutoBackupStatus {
            dir: dir.to_path_buf(),
            last_at: last.as_deref().and_then(backup_secs).map(iso_time),
            last: last.map(|n| dir.join(n)),
            error: self.error.lock().ok().and_then(|e| e.clone()),
        }
    }

    /// Makes the automatic backup when it is due.
    pub async fn run(&self, db_path: &Path, dir: &Path, now: u64) {
        let error = auto_backup(db_path, dir, now).await.err();
        if let Some(e) = &error {
            eprintln!("Automatic backup failed: {e}");
        }
        if let Ok(mut slot) = self.error.lock() {
            *slot = error;
        }
    }
}

/// When a backup was made, from its name.
pub fn backup_secs(name: &str) -> Option<u64> {
    backup_key(name).and_then(|(stamp, _)| stamp_secs(&stamp))
}

/// A backup is due when there is none, or the newest is older than a week. One "from the future"
/// (the clock was wrong) counts by its distance, so it can't stop the backups for long.
fn auto_due(newest: Option<u64>, now: u64) -> bool {
    newest.is_none_or(|made| now.abs_diff(made) > AUTO_EVERY_SECS)
}

/// Makes a backup in `dir` when due and keeps the newest three. `None`: nothing to do. An empty
/// Library isn't backed up: it would push out the backups of a full one.
async fn auto_backup(db_path: &Path, dir: &Path, now: u64) -> Result<Option<PathBuf>, String> {
    let newest = list_backups(dir).into_iter().find_map(|n| backup_secs(&n));
    if !auto_due(newest, now) {
        return Ok(None);
    }
    let mut conn = open_db(db_path).await.map_err(|e| e.to_string())?;
    let result = async {
        let counts = read_counts(&mut conn).await.map_err(|e| e.to_string())?;
        if counts.books == 0 && counts.vocab == 0 {
            return Ok(None);
        }
        let version = applied_versions(&mut conn).await.map_err(|e| e.to_string())?.into_iter().max().unwrap_or(0);
        make_backup(&mut conn, dir, now, version).await.map(Some)
    }
    .await;
    let _ = conn.close().await;
    if matches!(result, Ok(Some(_))) {
        prune_backups(dir);
    }
    result
}

// ---- Writing the ZIP -----------------------------------------------------------------------

/// `Purposetakaan-cadangan-YYYY-MM-DD.zip`; `date` is the page's local date.
pub fn backup_zip_name(date: &str) -> Result<String, String> {
    let ok = date.len() == 10
        && date.bytes().enumerate().all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() });
    ok.then(|| format!("{APP_NAME}-cadangan-{date}.zip")).ok_or_else(|| "Tanggal cadangan tidak valid.".into())
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Copies `from` to `to`, at most `limit` bytes; the size and SHA-256 of what was copied.
fn copy_hashed(from: &mut impl Read, to: &mut impl Write, limit: u64) -> std::io::Result<(u64, String)> {
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 128 * 1024];
    let mut size = 0u64;
    let mut from = from.take(limit);
    loop {
        let n = from.read(&mut buffer)?;
        if n == 0 {
            break;
        }
        hasher.update(&buffer[..n]);
        to.write_all(&buffer[..n])?;
        size += n as u64;
    }
    Ok((size, hex(&hasher.finalize())))
}

fn not_saved(e: impl std::fmt::Display) -> String {
    format!("Cadangan tidak bisa disimpan: {e}")
}

/// Writes a backup of the database and its covers to `target`. It is written next to it under
/// another name and read back first, so `target` only ever holds a complete backup (and an older
/// one there stays until then). `work` is a folder for the database copy, removed afterwards.
pub async fn write_backup(
    target: &Path,
    db_path: &Path,
    covers_dir: &Path,
    work: &Path,
    app_version: &str,
    now: u64,
) -> Result<Manifest, String> {
    let _ = std::fs::remove_dir_all(work);
    std::fs::create_dir_all(work).map_err(not_saved)?;
    let result = write_backup_in(target, db_path, covers_dir, work, app_version, now).await;
    let _ = std::fs::remove_dir_all(work);
    result
}

async fn write_backup_in(
    target: &Path,
    db_path: &Path,
    covers_dir: &Path,
    work: &Path,
    app_version: &str,
    now: u64,
) -> Result<Manifest, String> {
    let copy = work.join(DB_ENTRY);
    let mut conn = open_db(db_path).await.map_err(not_saved)?;
    let taken = snapshot(&mut conn, &copy).await;
    let _ = conn.close().await;
    taken.map_err(not_saved)?;

    // Counts and covers from the copy: exactly what the backup holds.
    let mut conn = open_db(&copy).await.map_err(not_saved)?;
    let read = async {
        let covers: Vec<String> =
            sqlx::query_scalar("SELECT DISTINCT cover_file FROM books WHERE cover_file IS NOT NULL ORDER BY cover_file")
                .fetch_all(&mut conn)
                .await?;
        let version = applied_versions(&mut conn).await?.into_iter().max().unwrap_or(0);
        Ok::<_, sqlx::Error>((read_counts(&mut conn).await?, covers, version))
    }
    .await;
    let _ = conn.close().await;
    let (counts, covers, db_version) = read.map_err(not_saved)?;

    let mut manifest = Manifest {
        identifier: IDENTIFIER.into(),
        format_version: FORMAT_VERSION,
        app_name: APP_NAME.into(),
        app_version: app_version.into(),
        db_version,
        created_at: iso_time(now),
        counts,
        files: Vec::new(),
    };

    let (partial, file) = create_partial(target)?;
    let written = (|| {
        write_zip(file, &copy, covers_dir, &covers, &mut manifest).map_err(not_saved)?;
        let back = read_backup(&partial, None)?;
        if back != manifest {
            return Err(not_saved("isi file berbeda setelah ditulis"));
        }
        std::fs::rename(&partial, target).map_err(not_saved)
    })();
    if written.is_err() {
        let _ = std::fs::remove_file(&partial);
    }
    written.map(|()| manifest)
}

/// A new file next to `target` to write into: `<name>.tmp`, or the next free name.
fn create_partial(target: &Path) -> Result<(PathBuf, File), String> {
    let mut last = String::new();
    for i in 1..20 {
        let mut name = target.as_os_str().to_owned();
        name.push(if i == 1 { ".tmp".into() } else { format!(".{i}.tmp") });
        let path = PathBuf::from(name);
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => return Ok((path, file)),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => last = e.to_string(),
            Err(e) => return Err(not_saved(e)),
        }
    }
    Err(not_saved(last))
}

fn write_zip(file: File, db: &Path, covers_dir: &Path, covers: &[String], manifest: &mut Manifest) -> Result<(), String> {
    let text = |e: zip::result::ZipError| e.to_string();
    let io = |e: std::io::Error| e.to_string();
    let mut zip = ZipWriter::new(BufWriter::new(file));
    let packed = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated).large_file(true);
    // Covers are compressed images already.
    let stored = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);

    zip.start_file(DB_ENTRY, packed).map_err(text)?;
    let (size, sha256) = copy_hashed(&mut File::open(db).map_err(io)?, &mut zip, u64::MAX).map_err(io)?;
    manifest.files.push(FileEntry { path: DB_ENTRY.into(), size, sha256 });

    for name in covers.iter().filter(|n| parse_cover_name(n).is_some()) {
        let bytes = match std::fs::read(covers_dir.join(name)) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue, // shown without a cover already
            Err(e) => return Err(io(e)),
        };
        if bytes.len() > MAX_COVER_BYTES || !parse_cover_name(name).is_some_and(|f| has_magic(&f, &bytes)) {
            continue; // not a cover this app wrote; a restore would refuse it
        }
        let path = format!("{COVERS_PREFIX}{name}");
        zip.start_file(path.as_str(), stored).map_err(text)?;
        let (size, sha256) = copy_hashed(&mut bytes.as_slice(), &mut zip, u64::MAX).map_err(io)?;
        manifest.files.push(FileEntry { path, size, sha256 });
    }

    zip.start_file(MANIFEST_NAME, packed).map_err(text)?;
    zip.write_all(&serde_json::to_vec_pretty(manifest).map_err(|e| e.to_string())?).map_err(io)?;
    let mut buffer = zip.finish().map_err(text)?;
    buffer.flush().map_err(io)?;
    buffer.get_ref().sync_all().map_err(io)
}

// ---- Reading the ZIP -----------------------------------------------------------------------

pub fn not_a_backup() -> String {
    format!("File ini bukan cadangan {APP_NAME}.")
}

pub fn from_newer_app() -> String {
    format!("Cadangan ini dibuat oleh versi {APP_NAME} yang lebih baru. Perbarui app dulu, lalu coba lagi.")
}

fn damaged(detail: impl std::fmt::Display) -> String {
    format!("Cadangan ini rusak atau tidak lengkap: {detail}.")
}

/// Whether a path in a backup is one this app writes. Nothing else is ever unpacked, so no entry
/// can reach outside the target folder.
fn known_entry(path: &str) -> bool {
    path == DB_ENTRY || path.strip_prefix(COVERS_PREFIX).is_some_and(|n| parse_cover_name(n).is_some())
}

/// Reads a whole backup and checks it: the manifest, that exactly its files are there, and every
/// size and checksum. With `out`, unpacks into that (existing) folder: `library.db`, `covers/…`.
pub fn read_backup(path: &Path, out: Option<&Path>) -> Result<Manifest, String> {
    let file = File::open(path).map_err(|e| format!("File cadangan tidak bisa dibuka: {e}"))?;
    let mut zip = ZipArchive::new(BufReader::new(file)).map_err(damaged)?;
    let manifest = read_manifest(&mut zip)?;

    let mut expected: BTreeMap<&str, &FileEntry> = BTreeMap::new();
    for entry in &manifest.files {
        if !known_entry(&entry.path) || expected.insert(&entry.path, entry).is_some() {
            return Err(damaged(format!("daftar isinya memuat “{}”", shorten(&entry.path))));
        }
    }
    if !expected.contains_key(DB_ENTRY) {
        return Err(damaged("database tidak ada di daftar isinya"));
    }
    if let Some(out) = out {
        std::fs::create_dir_all(out.join("covers")).map_err(|e| e.to_string())?;
    }

    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(damaged)?;
        let name = entry.name().map_err(damaged)?.into_owned();
        // A folder entry: added by tools that packed the backup again.
        if name == MANIFEST_NAME || name == COVERS_PREFIX {
            continue;
        }
        let Some(want) = expected.remove(name.as_str()) else {
            return Err(damaged(format!("ada file yang tidak dikenal, “{}”", shorten(&name))));
        };
        let cover = name.strip_prefix(COVERS_PREFIX).and_then(parse_cover_name);
        if cover.is_some() && want.size > MAX_COVER_BYTES as u64 {
            return Err(damaged(format!("“{name}” terlalu besar")));
        }
        // One byte more than announced is enough to know the size is wrong.
        let limit = want.size.saturating_add(1);
        let copied = if let Some(format) = cover {
            let mut bytes = Vec::new();
            let copied = copy_hashed(&mut entry, &mut bytes, limit).map_err(damaged)?;
            if !has_magic(&format, &bytes) {
                return Err(damaged(format!("“{name}” bukan gambar cover")));
            }
            if let Some(out) = out {
                std::fs::write(out.join(&name), &bytes).map_err(|e| e.to_string())?;
            }
            copied
        } else if let Some(out) = out {
            let mut target = File::create(out.join(DB_ENTRY)).map_err(|e| e.to_string())?;
            let copied = copy_hashed(&mut entry, &mut target, limit).map_err(damaged)?;
            target.sync_all().map_err(|e| e.to_string())?;
            copied
        } else {
            copy_hashed(&mut entry, &mut std::io::sink(), limit).map_err(damaged)?
        };
        if copied != (want.size, want.sha256.clone()) {
            return Err(damaged(format!("isi “{name}” tidak cocok dengan catatannya")));
        }
    }
    if let Some(missing) = expected.keys().next() {
        return Err(damaged(format!("“{missing}” tidak ada")));
    }
    Ok(manifest)
}

fn read_manifest<R: Read + Seek>(zip: &mut ZipArchive<R>) -> Result<Manifest, String> {
    let entry = zip.by_name(MANIFEST_NAME).map_err(|_| not_a_backup())?;
    let mut bytes = Vec::new();
    entry.take(MAX_MANIFEST_BYTES).read_to_end(&mut bytes).map_err(damaged)?;
    // The identifier and layout version first: a newer layout may differ in everything else.
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Head {
        identifier: String,
        format_version: u32,
    }
    let head: Head = serde_json::from_slice(&bytes).map_err(|_| not_a_backup())?;
    if head.identifier != IDENTIFIER {
        return Err(not_a_backup());
    }
    if head.format_version > FORMAT_VERSION {
        return Err(from_newer_app());
    }
    serde_json::from_slice(&bytes).map_err(damaged)
}

fn shorten(name: &str) -> String {
    name.chars().filter(|c| !c.is_control()).take(80).collect()
}

#[cfg(test)]
#[path = "backup_tests.rs"]
pub(crate) mod tests;
