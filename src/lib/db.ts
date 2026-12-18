import Database from "@tauri-apps/plugin-sql";
import { appDataDir, join } from "@tauri-apps/api/path";

/** SQLite file inside Tauri's app data directory (created at startup in src-tauri/src/lib.rs). */
export const DB_FILE_NAME = "library.db";

let dbPromise: Promise<Database> | null = null;

/** Absolute path of the database file (shown later in Pengaturan → Data). */
export async function getDbPath(): Promise<string> {
  return join(await appDataDir(), DB_FILE_NAME);
}

/**
 * Shared connection. tauri-plugin-sql resolves relative paths against the app *config* dir,
 * so an absolute path is passed to keep the DB in the app *data* dir as CLAUDE.md requires.
 * Tables and migrations are added by the features that need them.
 */
export function getDb(): Promise<Database> {
  dbPromise ??= getDbPath()
    .then((path) => Database.load(`sqlite:${path}`))
    .catch((err: unknown) => {
      dbPromise = null; // allow a retry on the next call
      throw err;
    });
  return dbPromise;
}
