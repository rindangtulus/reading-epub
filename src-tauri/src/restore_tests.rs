use std::collections::BTreeMap;

use super::*;
use crate::backup::tests::{cover_bytes, cover_name, library, make_zip};
use crate::database::tests::{count, database_at, latest, open, run, TempDir, NOW};
use crate::migrations;

fn dirs(t: &TempDir) -> Dirs {
    Dirs { data: t.0.join("data"), patience: Duration::from_millis(300) }
}

fn no_hook() -> impl FnMut(Step) -> Result<(), String> + Send {
    |_| Ok(())
}

fn start_now(d: &Dirs) -> (DbStatus, Option<Outcome>) {
    run(start(d, &migrations(), NOW + 60, &mut no_hook()))
}

/// Every file under a folder with its content.
fn files(dir: &Path) -> BTreeMap<String, Vec<u8>> {
    fn walk(root: &Path, dir: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
        for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            if e.path().is_dir() {
                walk(root, &e.path(), out);
            } else {
                let name = e.path().strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/");
                out.insert(name, std::fs::read(e.path()).unwrap());
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(dir, dir, &mut out);
    out
}

/// The user's own files, without backups and the restore folder.
fn own_files(d: &Dirs) -> BTreeMap<String, Vec<u8>> {
    files(&d.data).into_iter().filter(|(n, _)| !n.starts_with("backups/") && !n.starts_with("restore/")).collect()
}

/// Same files, same bytes (and a readable message when not: names and sizes only).
fn assert_same(left: &BTreeMap<String, Vec<u8>>, right: &BTreeMap<String, Vec<u8>>, what: &str) {
    let sizes = |m: &BTreeMap<String, Vec<u8>>| m.iter().map(|(n, b)| format!("{n} ({})", b.len())).collect::<Vec<_>>();
    assert_eq!(sizes(left), sizes(right), "{what}");
    for (name, bytes) in left {
        assert!(bytes == &right[name], "{what}: {name} differs");
    }
}

/// Puts exactly these files at the database's place. In the app, its own open connection keeps
/// the WAL file when the backup's connection closes; here nothing else is open, so closing it
/// merges the WAL into the database. This brings back the files as the app leaves them.
fn put_files(d: &Dirs, own: &BTreeMap<String, Vec<u8>>) {
    for suffix in ["", "-wal", "-shm"] {
        let _ = std::fs::remove_file(with_suffix(&d.db(), suffix));
    }
    for (name, bytes) in own {
        std::fs::write(d.data.join(name), bytes).unwrap();
    }
}

/// `data`: today's Library, five books, its last changes only in the WAL file (as when the app
/// was closed hard). `cadangan.zip`: three books, one cover that `data` doesn't have.
fn scene(name: &str) -> (TempDir, Dirs, PathBuf) {
    let t = TempDir::new(name);
    let source = t.0.join("source");
    std::fs::create_dir_all(&source).unwrap();
    library(&source);
    let zip = t.0.join("cadangan.zip");
    make_zip(&source, &zip).unwrap();

    let d = dirs(&t);
    std::fs::create_dir_all(d.covers()).unwrap();
    std::fs::write(d.covers().join(cover_name(0)), b"RIFF\0\0\0\0WEBPown cover").unwrap();
    std::fs::write(d.covers().join(cover_name(1)), cover_bytes(1)).unwrap();
    let work = t.0.join("work.db");
    run(database_at(&work, latest()));
    run(async {
        let mut conn = open(&work).await;
        sqlx::raw_sql(
            "PRAGMA wal_autocheckpoint = 0;
             INSERT INTO books (file_path, file_hash, file_size, title, spine_color, spine_text_color, shelf_order)
             VALUES ('C:/b/8.epub', 'hash8', 1, 'Delapan', '#000000', '#FFFFFF', 8),
                    ('C:/b/9.epub', 'hash9', 1, 'Sembilan', '#000000', '#FFFFFF', 9)",
        )
        .execute(&mut conn)
        .await
        .unwrap();
        // Copied while open: the WAL file still holds the two new books.
        for suffix in ["", "-wal", "-shm"] {
            std::fs::copy(with_suffix(&work, suffix), with_suffix(&d.db(), suffix)).unwrap();
        }
        conn.close().await.unwrap();
    });
    assert!(with_suffix(&d.db(), "-wal").metadata().unwrap().len() > 0);
    (t, d, zip)
}

fn stage_now(zip: &Path, d: &Dirs) -> Result<Preview, String> {
    run(stage(zip, d, &migrations(), NOW))
}

/// Checked and confirmed: the state right before the restart.
fn armed(zip: &Path, d: &Dirs) -> PathBuf {
    let preview = stage_now(zip, d).unwrap();
    run(arm(d, preview.created_at, true, NOW)).unwrap().unwrap()
}

#[test]
fn restores_a_backup_and_removes_the_old_files_one_start_later() {
    let (_t, d, zip) = scene("ok");
    let preview = stage_now(&zip, &d).unwrap();
    assert_eq!(preview.counts.books, 3);
    assert_eq!(preview.current.as_ref().unwrap().books, 5, "with what is only in the WAL");
    assert_eq!(preview.covers, Some(3));
    assert_eq!(preview.created_at.as_deref(), Some("2026-12-26T01:15:30Z"));

    let safety = run(arm(&d, preview.created_at, true, NOW)).unwrap().unwrap();
    assert!(safety.starts_with(d.backups().join("sebelum-pemulihan")));
    assert_eq!(run(count(&safety, "books")), 5);
    assert_eq!(run(count(&d.db(), "books")), 5, "nothing is swapped before the restart");

    let (status, outcome) = start_now(&d);
    assert_eq!(status.problem, None, "{:?}", status.detail);
    let outcome = outcome.unwrap();
    assert!(outcome.restored, "{:?}", outcome.detail);
    assert_eq!(outcome.safety, Some(safety));
    assert_eq!(run(count(&d.db(), "books")), 3);
    let mode: String = run(async {
        let mut conn = open(&d.db()).await;
        let mode = sqlx::query_scalar("PRAGMA journal_mode").fetch_one(&mut conn).await.unwrap();
        conn.close().await.unwrap();
        mode
    });
    assert_eq!(mode, "wal");
    // Covers: the missing one is added, the existing ones stay as they were.
    assert_eq!(std::fs::read(d.covers().join(cover_name(2))).unwrap(), cover_bytes(2));
    assert_eq!(std::fs::read(d.covers().join(cover_name(0))).unwrap(), b"RIFF\0\0\0\0WEBPown cover");
    // The old files are kept through this run...
    assert!(d.old_db().exists());
    let (status, outcome) = start_now(&d);
    // ...and go at the next start, after the restored database opened again.
    assert!(status.problem.is_none() && outcome.is_none());
    assert!(!d.root().exists());
    assert_eq!(run(count(&d.db(), "books")), 3);
}

#[test]
fn old_files_stay_while_the_restored_database_does_not_open() {
    let (_t, d, zip) = scene("keepold");
    armed(&zip, &d);
    assert!(start_now(&d).1.unwrap().restored);
    std::fs::write(d.db(), b"broken in the meantime, not a database at all").unwrap();
    let (status, outcome) = start_now(&d);
    assert!(status.problem.is_some() && outcome.is_none());
    assert!(d.old_db().exists());
}

#[test]
fn failing_at_any_step_puts_the_old_files_back_byte_for_byte() {
    for at in Step::ALL {
        let (_t, d, zip) = scene(&format!("fail-{at:?}"));
        let before = own_files(&d);
        armed(&zip, &d);
        put_files(&d, &before);
        let state = read_state(&d).unwrap().unwrap();
        let e = run(swap(&d, &state, &migrations(), NOW, &mut |s| if s == at { Err("uji".into()) } else { Ok(()) }));
        assert_eq!(e.unwrap_err(), "uji");
        let state = read_state(&d).unwrap().unwrap();
        roll_back(&d, &state).unwrap();
        assert_same(&own_files(&d), &before, &format!("{at:?}"));
        assert!(!d.root().exists(), "{at:?}");
        // And through the app's own start: it opens the old data and says why.
        armed_again(&zip, &d);
        let (status, outcome) =
            run(start(&d, &migrations(), NOW, &mut |s| if s == at { Err("uji".into()) } else { Ok(()) }));
        assert_eq!(status.problem, None, "{at:?}: {:?}", status.detail);
        let outcome = outcome.unwrap();
        assert!(!outcome.restored && outcome.detail.as_deref() == Some("uji"), "{at:?}");
        assert_eq!(run(count(&d.db(), "books")), 5, "{at:?}");
        assert!(!d.covers().join(cover_name(2)).exists(), "{at:?}: the added cover is gone again");
    }
}

fn armed_again(zip: &Path, d: &Dirs) {
    let preview = stage_now(zip, d).unwrap();
    run(arm(d, preview.created_at, true, NOW + 5)).unwrap();
}

/// The process ends at a step (power cut, kill): nothing after it runs, not even the roll back.
#[test]
fn stopping_at_any_step_is_undone_by_the_next_start() {
    for at in Step::ALL {
        let (_t, d, zip) = scene(&format!("stop-{at:?}"));
        let before = own_files(&d);
        armed(&zip, &d);
        put_files(&d, &before);
        let state = read_state(&d).unwrap().unwrap();
        // swap() returns at the step without undoing anything: the files are as after a crash.
        let _ = run(swap(&d, &state, &migrations(), NOW, &mut |s| if s == at { Err("stop".into()) } else { Ok(()) }));
        let halfway = files(&d.data);

        // The roll back itself may be stopped too: from every point it can be finished.
        let state = read_state(&d).unwrap().unwrap();
        roll_back(&d, &state).unwrap();
        assert_same(&own_files(&d), &before, &format!("{at:?}"));

        // The same files again, now through the app's start.
        std::fs::remove_dir_all(&d.data).unwrap();
        for (name, bytes) in &halfway {
            let path = d.data.join(name);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, bytes).unwrap();
        }
        let (status, outcome) = start_now(&d);
        assert_eq!(status.problem, None, "{at:?}: {:?}", status.detail);
        let outcome = outcome.unwrap();
        assert!(!outcome.restored, "{at:?}");
        assert!(outcome.detail.unwrap().contains("tertutup sebelum pemulihan selesai"), "{at:?}");
        assert_eq!(run(count(&d.db(), "books")), 5, "{at:?}");
        let (_, outcome) = start_now(&d);
        assert!(outcome.is_none(), "{at:?}: told once");
    }
}

#[test]
fn a_roll_back_stopped_halfway_is_finished_later() {
    let (_t, d, zip) = scene("rollstop");
    let before = own_files(&d);
    armed(&zip, &d);
    put_files(&d, &before);
    let state = read_state(&d).unwrap().unwrap();
    let stop = |s| if s == Step::NewDbInPlace { Err("stop".into()) } else { Ok(()) };
    let _ = run(swap(&d, &state, &migrations(), NOW, &mut { stop }));
    let state = read_state(&d).unwrap().unwrap();
    // Stopped after the database went back, before its WAL file did.
    std::fs::rename(d.old_db(), d.db()).unwrap();
    assert!(with_suffix(&d.old_db(), "-wal").exists());
    roll_back(&d, &state).unwrap();
    assert_same(&own_files(&d), &before, "finished");
}

/// Another program holds the database: the swap fails, and nothing is lost.
#[cfg(windows)]
#[test]
fn a_database_in_use_stops_the_swap() {
    use std::os::windows::fs::OpenOptionsExt;
    let (_t, d, zip) = scene("busy");
    armed(&zip, &d);
    // Like SQLite: others may read and write, not rename or delete.
    let held = std::fs::OpenOptions::new().read(true).share_mode(3).open(d.db()).unwrap();
    let (status, outcome) = start_now(&d);
    assert_eq!(status.problem, None, "{:?}", status.detail);
    assert!(!outcome.unwrap().restored);
    drop(held);
    assert_eq!(run(count(&d.db(), "books")), 5);
}

/// The old files can't go back yet: the app must not open (or create) a database meanwhile.
#[cfg(windows)]
#[test]
fn an_unfinished_roll_back_blocks_the_database() {
    use std::os::windows::fs::OpenOptionsExt;
    let (_t, d, zip) = scene("stuck");
    armed(&zip, &d);
    let state = read_state(&d).unwrap().unwrap();
    let _ = run(swap(&d, &state, &migrations(), NOW, &mut |s| {
        if s == Step::OldDbMoved { Err("stop".into()) } else { Ok(()) }
    }));
    let held = std::fs::OpenOptions::new().read(true).share_mode(3).open(d.old_db()).unwrap();
    let (status, outcome) = start_now(&d);
    assert_eq!(status.problem, Some(DbProblem::RestoreIncomplete));
    assert!(outcome.is_none());
    assert!(!d.db().exists(), "no new empty database");
    drop(held);
    let (status, outcome) = start_now(&d);
    assert_eq!(status.problem, None, "{:?}", status.detail);
    assert!(!outcome.unwrap().restored);
    assert_eq!(run(count(&d.db(), "books")), 5);
}

#[test]
fn an_older_backup_is_migrated_before_the_swap() {
    let (t, d, _) = scene("older");
    let old = t.0.join("library-20260301-080000-v7.db");
    run(database_at(&old, 7));
    let original = std::fs::read(&old).unwrap();
    let preview = stage_now(&old, &d).unwrap();
    assert_eq!(preview.created_at.as_deref(), Some("2026-03-01T08:00:00Z"));
    assert_eq!((preview.covers, preview.app_version), (None, None));
    assert_eq!(std::fs::read(&old).unwrap(), original, "the chosen file is only read");
    run(arm(&d, preview.created_at, true, NOW)).unwrap();
    let (status, outcome) = start_now(&d);
    assert!(outcome.unwrap().restored);
    assert_eq!(status.db_version, Some(latest()));
    assert_eq!(run(count(&d.db(), "book_finishes")), 1);
}

#[test]
fn unusable_backups_are_refused_and_nothing_is_left() {
    let (t, d, _) = scene("refuse");
    let before = files(&d.data);
    let file = |name: &str| t.0.join(name);
    let refused = |path: &Path, part: &str| {
        let e = stage_now(path, &d).unwrap_err();
        assert!(e.contains(part), "{}: {e}", path.display());
        assert_eq!(own_files(&d).keys().filter(|n| n.starts_with("covers")).count(), 2);
        assert!(!before.is_empty() && d.db().exists() && !d.backups().exists());
        assert!(!d.root().exists());
    };

    std::fs::write(file("teks.zip"), b"bukan zip").unwrap();
    refused(&file("teks.zip"), "bukan cadangan Purposetakaan");
    refused(&file("tidak-ada.zip"), "tidak bisa dibuka");

    run(async {
        let mut conn = SqliteConnectOptions::new().filename(file("lain.db")).create_if_missing(true).connect().await.unwrap();
        sqlx::raw_sql("CREATE TABLE books (id INTEGER)").execute(&mut conn).await.unwrap();
        conn.close().await.unwrap();
    });
    refused(&file("lain.db"), "bukan cadangan Purposetakaan");

    run(database_at(&file("baru.db"), latest()));
    run(async {
        let mut conn = open(&file("baru.db")).await;
        sqlx::raw_sql("INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time) VALUES (99, 'x', 1, x'00', 0)")
            .execute(&mut conn).await.unwrap();
        conn.close().await.unwrap();
    });
    refused(&file("baru.db"), "versi Purposetakaan yang lebih baru");

    // A trigger this app never made would run inside the user's database.
    run(database_at(&file("trigger.db"), latest()));
    run(async {
        let mut conn = open(&file("trigger.db")).await;
        sqlx::raw_sql("CREATE TRIGGER t AFTER INSERT ON books BEGIN DELETE FROM highlights; END").execute(&mut conn).await.unwrap();
        conn.close().await.unwrap();
    });
    refused(&file("trigger.db"), "bukan cadangan Purposetakaan");

    // A migration that fails does so here, long before the swap.
    run(database_at(&file("gagal.db"), 9));
    run(async {
        let mut conn = open(&file("gagal.db")).await;
        sqlx::raw_sql("CREATE TABLE book_finishes (x INTEGER)").execute(&mut conn).await.unwrap();
        conn.close().await.unwrap();
    });
    refused(&file("gagal.db"), "rusak");

    run(database_at(&file("robek.db"), latest()));
    let mut bytes = std::fs::read(file("robek.db")).unwrap();
    for b in &mut bytes[4096..12288] {
        *b = 0xAA;
    }
    std::fs::write(file("robek.db"), &bytes).unwrap();
    refused(&file("robek.db"), "rusak");
}

#[test]
fn no_restore_without_a_backup_of_the_current_data() {
    let (_t, d, zip) = scene("nosafety");
    let preview = stage_now(&zip, &d).unwrap();
    std::fs::create_dir_all(d.backups()).unwrap();
    std::fs::write(d.safety(), b"a file where the folder should be").unwrap();
    let e = run(arm(&d, preview.created_at, true, NOW)).unwrap_err();
    assert!(e.contains("pemulihan tidak dijalankan"), "{e}");
    assert!(read_state(&d).is_none());
    let (_, outcome) = start_now(&d);
    assert!(outcome.is_none());
    assert_eq!(own_files(&d).keys().filter(|n| n.starts_with("covers")).count(), 2);
    assert_eq!(run(count(&d.db(), "books")), 5);
}

#[test]
fn a_broken_database_is_copied_as_it_is_and_can_be_replaced() {
    let (_t, d, zip) = scene("broken");
    std::fs::write(d.db(), b"this is not a database, but it may still be of use").unwrap();
    let broken = std::fs::read(d.db()).unwrap();
    let preview = stage_now(&zip, &d).unwrap();
    assert_eq!(preview.current, None);
    // While the app uses its database, a backup of it that fails stops the restore.
    assert!(run(arm(&d, None, true, NOW)).is_err());
    let safety = run(arm(&d, preview.created_at, false, NOW)).unwrap().unwrap();
    assert_eq!(safety.file_name().unwrap(), "library-20261226-011530-rusak");
    assert_eq!(std::fs::read(safety.join("library.db")).unwrap(), broken);
    let (status, outcome) = start_now(&d);
    assert!(status.problem.is_none() && outcome.unwrap().restored);
    assert_eq!(run(count(&d.db(), "books")), 3);
}

#[test]
fn restores_into_an_empty_data_folder() {
    let (t, _, zip) = scene("fresh");
    let d = Dirs { data: t.0.join("new-computer"), patience: Duration::ZERO };
    let preview = stage_now(&zip, &d).unwrap();
    assert_eq!(preview.current, None);
    assert_eq!(run(arm(&d, preview.created_at, true, NOW)).unwrap(), None, "nothing to back up");
    let (status, outcome) = start_now(&d);
    assert!(status.problem.is_none() && outcome.unwrap().restored);
    assert_eq!(run(count(&d.db(), "books")), 3);
}

#[test]
fn only_three_backups_before_restores_are_kept() {
    let (_t, d, zip) = scene("keep3");
    std::fs::create_dir_all(d.safety().join("library-20250101-000000-rusak")).unwrap();
    std::fs::write(d.safety().join("library-20250101-000000-rusak").join("library.db"), b"old").unwrap();
    std::fs::write(d.safety().join("catatan.txt"), b"not a backup").unwrap();
    for i in 0..4 {
        let preview = stage_now(&zip, &d).unwrap();
        run(arm(&d, preview.created_at, true, NOW + i * 100)).unwrap();
        assert!(start_now(&d).1.unwrap().restored, "{i}");
    }
    let mut left: Vec<String> =
        std::fs::read_dir(d.safety()).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).collect();
    left.sort();
    assert_eq!(left.len(), 4, "{left:?}");
    assert_eq!(left[0], "catatan.txt");
    assert!(!left.iter().any(|n| n.contains("rusak") || n.contains("011530")), "{left:?}");
}

#[test]
fn a_checked_backup_that_was_not_confirmed_is_forgotten() {
    let (_t, d, zip) = scene("cancel");
    stage_now(&zip, &d).unwrap();
    assert!(d.staged_db().exists());
    let (status, outcome) = start_now(&d);
    assert!(status.problem.is_none() && outcome.is_none());
    assert!(!d.root().exists());
    assert!(run(arm(&d, None, true, NOW)).is_err(), "nothing checked, nothing to restore");
}
