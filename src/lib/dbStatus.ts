import { invoke } from "@tauri-apps/api/core";

/** Why the app can't use its database (src-tauri/src/database.rs `DbProblem`). */
export type DbProblem = "openFailed" | "newerVersion" | "backupFailed" | "migrationFailed" | "restoreIncomplete";

/** The database as the app found it at startup (Rust `get_db_status`). */
export interface DbStatus {
  /** null: ready and fully migrated. */
  problem: DbProblem | null;
  /** The underlying error ("Detail teknis"). */
  detail: string | null;
  dbPath: string;
  backupsDir: string;
  /** The backup made at this start, else the newest one in the backups folder. */
  backup: string | null;
  /** True when `backup` was made at this start (before the migrations). */
  backupMade: boolean;
  /** Highest migration version in the database before this start. */
  dbVersion: number | null;
  /** Highest migration version this app knows. */
  appVersion: number;
}

/**
 * Backup and migrations already ran in Rust before the window opened (CLAUDE.md "Keamanan data");
 * the page asks for the outcome before anything opens the database.
 */
export function getDbStatus(): Promise<DbStatus> {
  return invoke<DbStatus>("get_db_status");
}

export interface DbProblemText {
  title: string;
  /** What happened, and that the data is safe. */
  body: string;
  /** What to do now. */
  hint: string;
}

/** The blocking screen's text for each problem. */
export function dbProblemText(status: DbStatus): DbProblemText {
  switch (status.problem) {
    case "newerVersion":
      return {
        title: "Database dari versi app yang lebih baru",
        body:
          `Database ini sudah diperbarui oleh versi app yang lebih baru (database versi ${status.dbVersion ?? "?"}, ` +
          `app ini hanya mengenal sampai versi ${status.appVersion}). Agar datamu tidak rusak, app ini tidak membukanya.`,
        hint: "Pakai versi app yang terbaru untuk membuka database ini.",
      };
    case "backupFailed":
      return {
        title: "Cadangan database gagal dibuat",
        body:
          "Versi app ini perlu memperbarui database. Sebelum memperbarui, app selalu membuat cadangan, " +
          "tapi cadangan itu gagal dibuat, jadi pembaruan tidak dijalankan. Database tidak berubah.",
        hint: "Pastikan disk masih punya ruang kosong dan folder cadangan bisa ditulisi, lalu buka app lagi.",
      };
    case "migrationFailed":
      return {
        title: "Database gagal diperbarui",
        body:
          "Versi app ini perlu memperbarui susunan database, tapi pembaruannya gagal. " +
          "Perubahan itu sudah dibatalkan, jadi database tetap seperti sebelumnya.",
        hint: "Tutup app lalu buka lagi. Bila tetap gagal, pakai versi app sebelumnya: datamu aman.",
      };
    case "restoreIncomplete":
      return {
        title: "Pemulihan belum selesai dikembalikan",
        body:
          "Pemulihan dari cadangan berhenti di tengah jalan, dan data lama belum bisa dikembalikan ke tempatnya, " +
          "biasanya karena filenya masih dipakai program lain. Data lamamu aman, dan app tidak membuka database dulu.",
        hint: "Tutup semua jendela app ini, tunggu sebentar, lalu buka lagi: app mencoba mengembalikannya sendiri.",
      };
    default:
      return {
        title: "Database tidak bisa dibuka",
        body:
          "File database app tidak bisa dibaca. Mungkin file itu rusak, atau sedang dipakai program lain. " +
          "App tidak mengubah apa pun pada file itu.",
        hint: "Tutup app lalu buka lagi. Bila tetap gagal, pakai “Pulihkan dari cadangan…” di bawah.",
      };
  }
}
