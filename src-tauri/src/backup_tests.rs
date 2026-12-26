use super::*;
use crate::database::tests::{count, database_at, latest, open, run, TempDir, NOW};

pub(crate) fn cover_name(i: u8) -> String {
    format!("{}.webp", format!("{i:02x}").repeat(32))
}
pub(crate) fn cover_bytes(i: u8) -> Vec<u8> {
    [b"RIFF\0\0\0\0WEBPVP8 ".as_slice(), &[i; 50]].concat()
}

/// A Library of three books with covers 0–2 (and one cover file no book uses).
pub(crate) fn library(dir: &Path) {
    let db = dir.join("library.db");
    run(database_at(&db, latest()));
    std::fs::create_dir_all(dir.join("covers")).unwrap();
    run(async {
        let mut conn = open(&db).await;
        for i in 0..3u8 {
            std::fs::write(dir.join("covers").join(cover_name(i)), cover_bytes(i)).unwrap();
            sqlx::query("UPDATE books SET cover_file = ?1, last_opened_at = ?2 WHERE file_hash = ?3")
                .bind(cover_name(i))
                .bind(format!("2026-12-0{}T10:00:00.000Z", i + 1))
                .bind(format!("hash{i}"))
                .execute(&mut conn)
                .await
                .unwrap();
        }
        conn.close().await.unwrap();
    });
    std::fs::write(dir.join("covers").join(cover_name(9)), cover_bytes(9)).unwrap();
}

pub(crate) fn make_zip(dir: &Path, target: &Path) -> Result<Manifest, String> {
    run(write_backup(target, &dir.join("library.db"), &dir.join("covers"), &dir.join("backup-work"), "0.1.0", NOW))
}

/// Writes a ZIP with exactly these entries.
pub(crate) fn raw_zip(path: &Path, entries: &[(&str, &[u8])]) {
    let mut zip = ZipWriter::new(File::create(path).unwrap());
    for (name, bytes) in entries {
        zip.start_file(*name, SimpleFileOptions::default().compression_method(CompressionMethod::Stored)).unwrap();
        zip.write_all(bytes).unwrap();
    }
    zip.finish().unwrap();
}

/// The entries of a ZIP, to change one and pack it again.
pub(crate) fn unzip(path: &Path) -> Vec<(String, Vec<u8>)> {
    let mut zip = ZipArchive::new(File::open(path).unwrap()).unwrap();
    (0..zip.len())
        .map(|i| {
            let mut entry = zip.by_index(i).unwrap();
            let name = entry.name().unwrap().into_owned();
            let mut bytes = Vec::new();
            entry.read_to_end(&mut bytes).unwrap();
            (name, bytes)
        })
        .collect()
}

fn repack(path: &Path, entries: &[(String, Vec<u8>)]) {
    let list: Vec<(&str, &[u8])> = entries.iter().map(|(n, b)| (n.as_str(), b.as_slice())).collect();
    raw_zip(path, &list);
}

#[test]
fn names() {
    assert_eq!(backup_zip_name("2026-12-26").unwrap(), "Purposetakaan-cadangan-2026-12-26.zip");
    for bad in ["", "2026-12-2", "2026/12/26", "../../x.zip", "2026-12-26x"] {
        assert!(backup_zip_name(bad).is_err(), "{bad}");
    }
    assert!(known_entry("library.db") && known_entry(&format!("covers/{}", cover_name(1))));
    for bad in ["../library.db", "covers/../../x.webp", "covers\\x.webp", "C:/x", "/library.db", "library.db-wal"] {
        assert!(!known_entry(bad), "{bad}");
    }
}

#[test]
fn identifier_is_the_apps() {
    let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
    assert_eq!(conf["identifier"], IDENTIFIER);
}

#[test]
fn a_backup_holds_the_database_and_the_covers_in_use() {
    let t = TempDir::new("zip");
    library(&t.0);
    let target = t.0.join("cadangan.zip");
    std::fs::write(&target, b"older backup").unwrap();
    let manifest = make_zip(&t.0, &target).unwrap();
    assert_eq!(manifest.identifier, "com.rindang.readingepub");
    assert_eq!(manifest.db_version, latest());
    assert_eq!(manifest.created_at, "2026-12-26T01:15:30Z");
    assert_eq!(manifest.counts.books, 3);
    assert_eq!(manifest.counts.last_opened.as_deref(), Some("2026-12-03T10:00:00.000Z"));
    assert_eq!(manifest.files.len(), 4, "the cover no book uses stays out");

    let out = t.0.join("out");
    assert_eq!(read_backup(&target, Some(&out)).unwrap(), manifest);
    assert_eq!(run(count(&out.join("library.db"), "books")), 3);
    assert_eq!(std::fs::read(out.join("covers").join(cover_name(1))).unwrap(), cover_bytes(1));
    // Nothing is left behind: no partial file, no work folder.
    assert!(!t.0.join("backup-work").exists());
    assert!(std::fs::read_dir(&t.0).unwrap().flatten().all(|e| !e.file_name().to_string_lossy().ends_with(".tmp")));
}

#[test]
fn a_failed_backup_leaves_the_older_file() {
    let t = TempDir::new("zipfail");
    library(&t.0);
    let target = t.0.join("cadangan.zip");
    std::fs::write(&target, b"older backup").unwrap();
    // The database is gone: nothing to back up.
    let missing = t.0.join("tidak-ada.db");
    let e = run(write_backup(&target, &missing, &t.0.join("covers"), &t.0.join("w"), "0.1.0", NOW)).unwrap_err();
    assert!(e.starts_with("Cadangan tidak bisa disimpan"), "{e}");
    assert_eq!(std::fs::read(&target).unwrap(), b"older backup");
    // A folder that isn't there (a USB stick that was pulled out).
    assert!(make_zip(&t.0, &t.0.join("flashdisk").join("cadangan.zip")).is_err());
    assert!(!t.0.join("backup-work").exists());
}

#[test]
fn recognized_by_the_identifier_not_the_name() {
    let t = TempDir::new("ident");
    library(&t.0);
    let zip = t.0.join("a.zip");
    make_zip(&t.0, &zip).unwrap();
    let mut entries = unzip(&zip);
    let i = entries.iter().position(|(n, _)| n == MANIFEST_NAME).unwrap();
    let original = String::from_utf8(entries[i].1.clone()).unwrap();

    entries[i].1 = original.replace("Purposetakaan", "Nama Lama").into_bytes();
    repack(&zip, &entries);
    assert_eq!(read_backup(&zip, None).unwrap().app_name, "Nama Lama");

    entries[i].1 = original.replace(IDENTIFIER, "com.lain.app").into_bytes();
    repack(&zip, &entries);
    assert_eq!(read_backup(&zip, None).unwrap_err(), not_a_backup());

    entries[i].1 = original.replace("\"formatVersion\": 1", "\"formatVersion\": 2").into_bytes();
    repack(&zip, &entries);
    assert_eq!(read_backup(&zip, None).unwrap_err(), from_newer_app());
}

#[test]
fn damaged_and_hostile_files_are_refused() {
    let t = TempDir::new("bad");
    library(&t.0);
    let zip = t.0.join("a.zip");
    make_zip(&t.0, &zip).unwrap();
    let good = std::fs::read(&zip).unwrap();
    let entries = unzip(&zip);
    let bad = t.0.join("b.zip");
    let refused = |what: &str| {
        let out = t.0.join("sub").join("out");
        let _ = std::fs::remove_dir_all(t.0.join("sub"));
        std::fs::create_dir_all(&out).unwrap();
        let e = read_backup(&bad, Some(&out)).expect_err(what);
        assert!(e.contains("rusak") || e == not_a_backup(), "{what}: {e}");
        // Nothing outside the target folder.
        assert_eq!(std::fs::read_dir(t.0.join("sub")).unwrap().count(), 1, "{what}");
    };

    std::fs::write(&bad, &good[..good.len() / 2]).unwrap();
    refused("cut in half");
    std::fs::write(&bad, b"").unwrap();
    refused("empty");
    let mut flipped = good.clone();
    let at = good.windows(4).position(|w| w == b"RIFF").unwrap() + 30;
    flipped[at] ^= 0xFF;
    std::fs::write(&bad, &flipped).unwrap();
    refused("one byte changed");

    // Content changed with a correct ZIP around it: the manifest's checksum notices.
    let mut changed = entries.clone();
    changed[0].1[200] ^= 0xFF;
    repack(&bad, &changed);
    refused("database changed");

    repack(&bad, &entries.iter().filter(|(n, _)| !n.starts_with("covers/")).cloned().collect::<Vec<_>>());
    refused("covers missing");
    repack(&bad, &entries.iter().filter(|(n, _)| n != MANIFEST_NAME).cloned().collect::<Vec<_>>());
    refused("no manifest");

    for path in ["../evil.txt", "..\\evil.txt", "C:/evil.txt", "/evil.txt", "extra.exe"] {
        let mut extra = entries.clone();
        extra.push((path.into(), b"x".to_vec()));
        repack(&bad, &extra);
        refused(path);
        // Also when the manifest names it.
        let sha = hex(&Sha256::digest(b"x"));
        let mut manifest: Manifest =
            serde_json::from_slice(&entries.iter().find(|(n, _)| n == MANIFEST_NAME).unwrap().1).unwrap();
        manifest.files.push(FileEntry { path: path.into(), size: 1, sha256: sha });
        let i = extra.iter().position(|(n, _)| n == MANIFEST_NAME).unwrap();
        extra[i].1 = serde_json::to_vec(&manifest).unwrap();
        repack(&bad, &extra);
        refused(path);
    }
}

#[test]
fn automatic_backup_once_a_week() {
    let week = AUTO_EVERY_SECS;
    assert!(auto_due(None, NOW));
    assert!(!auto_due(Some(NOW), NOW));
    assert!(!auto_due(Some(NOW - week), NOW), "exactly 7 days");
    assert!(auto_due(Some(NOW - week - 1), NOW));
    assert!(!auto_due(Some(NOW + 3600), NOW), "the clock moved a little");
    assert!(auto_due(Some(NOW + 2 * week), NOW), "made while the clock was wrong");
}

#[test]
fn automatic_backups_are_kept_apart_and_limited() {
    let t = TempDir::new("auto");
    library(&t.0);
    let backups = t.0.join("backups");
    let dir = backups.join(AUTO_DIR);
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(backups.join("library-20260101-000000-v8.db"), b"before a migration").unwrap();
    std::fs::write(dir.join("library-20200101-000000-v8.db.tmp"), b"interrupted").unwrap();
    let db = t.0.join("library.db");
    let auto = AutoBackup::default();
    for i in 0..5 {
        run(auto.run(&db, &dir, NOW + i * (AUTO_EVERY_SECS + 60)));
        run(auto.run(&db, &dir, NOW + i * (AUTO_EVERY_SECS + 60) + 120)); // the same day again: nothing
    }
    let status = auto.status(&dir);
    assert_eq!(status.error, None);
    assert_eq!(status.last_at.as_deref(), Some(iso_time(NOW + 4 * (AUTO_EVERY_SECS + 60)).as_str()));
    assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 3, "three kept, the interrupted one removed");
    assert_eq!(run(count(status.last.as_ref().unwrap(), "books")), 3);
    assert!(backups.join("library-20260101-000000-v8.db").exists());
}

#[test]
fn automatic_backup_problems() {
    let t = TempDir::new("autofail");
    library(&t.0);
    let dir = t.0.join("backups").join(AUTO_DIR);
    std::fs::write(t.0.join("backups"), b"a file where the folder should be").unwrap();
    let auto = AutoBackup::default();
    run(auto.run(&t.0.join("library.db"), &dir, NOW));
    assert!(auto.status(&dir).error.is_some());

    // An empty Library doesn't replace the backups of a full one.
    let empty = TempDir::new("autoempty");
    let db = empty.0.join("library.db");
    run(database_at(&db, latest()));
    run(async {
        let mut conn = open(&db).await;
        sqlx::raw_sql("DELETE FROM books").execute(&mut conn).await.unwrap();
        conn.close().await.unwrap();
    });
    assert_eq!(run(auto_backup(&db, &empty.0.join("auto"), NOW)), Ok(None));
    assert!(!empty.0.join("auto").exists());
}
