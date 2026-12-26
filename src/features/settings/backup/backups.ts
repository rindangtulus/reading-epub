import { invoke } from "@tauri-apps/api/core";
import { flushPendingChanges } from "../../../lib/closeGuard";
import { closeDb } from "../../../lib/db";
import { formatCount } from "../../../lib/format";

/** The weekly backup (src-tauri/src/backup.rs `AutoBackupStatus`). */
export interface AutoBackupStatus {
  dir: string;
  last: string | null;
  lastAt: string | null;
  /** Why this run's backup failed. */
  error: string | null;
}

export interface BackupCounts {
  books: number;
  highlights: number;
  bookmarks: number;
  vocab: number;
  lastOpened: string | null;
}

/** A checked backup next to the current data (src-tauri/src/restore.rs `Preview`). */
export interface RestorePreview {
  file: string;
  createdAt: string | null;
  appVersion: string | null;
  /** null: a database file, which has no covers. */
  covers: number | null;
  counts: BackupCounts;
  /** null: the current database can't be read. */
  current: BackupCounts | null;
}

/** What a restore did at this start (src-tauri/src/restore.rs `Outcome`). */
export interface RestoreOutcome {
  restored: boolean;
  detail: string | null;
  createdAt: string | null;
  safety: string | null;
}

export const getAutoBackup = () => invoke<AutoBackupStatus>("get_auto_backup");
export const takeRestoreOutcome = () => invoke<RestoreOutcome | null>("take_restore_outcome");
export const pickBackup = (inBackups: boolean) => invoke<RestorePreview | null>("restore_pick", { inBackups });
export const cancelRestore = () => invoke<void>("restore_cancel");

const dateTime = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeStyle: "short" });

export function formatBackupTime(iso: string | null): string {
  const at = iso ? new Date(iso) : null;
  return at && !Number.isNaN(at.getTime()) ? dateTime.format(at) : "tidak diketahui";
}

/** The local date in a backup's file name: YYYY-MM-DD. */
export function backupDate(at = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** "Cadangkan sekarang…": the path written, or null when the user cancelled the Save dialog. */
export async function backUpNow(): Promise<string | null> {
  await flushPendingChanges();
  return invoke<string | null>("backup_now", { date: backupDate() });
}

/** Rows of the confirmation: the backup's content next to the current data. */
export function compareRows(preview: RestorePreview): { label: string; backup: string; current: string }[] {
  const { counts, current } = preview;
  const row = (label: string, value: (c: BackupCounts) => string) => ({
    label,
    backup: value(counts),
    current: current ? value(current) : "–",
  });
  return [
    row("Buku", (c) => formatCount(c.books)),
    row("Highlight", (c) => formatCount(c.highlights)),
    row("Bookmark", (c) => formatCount(c.bookmarks)),
    row("Kata Vocab", (c) => formatCount(c.vocab)),
    row("Terakhir dibaca", (c) => (c.lastOpened ? formatBackupTime(c.lastOpened) : "–")),
  ];
}

export const UNSAVED_CHANGES =
  "Masih ada perubahan yang belum bisa disimpan (mis. posisi baca atau catatan), jadi pemulihan belum dijalankan. Datamu tidak berubah.";

/**
 * The user confirmed. Pending changes are saved first, so they are part of the backup of the
 * current data; then that backup is made and the app restarts (the swap happens at its start).
 * Throws a message for the user when it can't; the data is as it was then.
 */
export async function startRestore(): Promise<void> {
  if (!(await flushPendingChanges())) throw UNSAVED_CHANGES;
  await invoke("restore_start");
  // The restarted app moves the database file: let go of it. Not fatal, that waits a while.
  await closeDb().catch((err: unknown) => console.error("Database not closed", err));
  await invoke("restart_app");
}
