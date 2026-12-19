import Database from "@tauri-apps/plugin-sql";
import { invoke } from "@tauri-apps/api/core";

let dbPromise: Promise<Database> | null = null;

/**
 * Connection string of the SQLite DB in the app data dir. It comes from the Rust side so it is
 * byte-for-byte the URL the migrations (src-tauri/migrations) are registered under.
 */
async function getDbUrl(): Promise<string> {
  return invoke<string>("get_db_url");
}

/** Absolute path of the database file (shown later in Pengaturan → Data). */
export async function getDbPath(): Promise<string> {
  return (await getDbUrl()).replace(/^sqlite:/, "");
}

/** Shared connection; pending migrations run the first time it is opened. */
export function getDb(): Promise<Database> {
  dbPromise ??= getDbUrl()
    .then((url) => Database.load(url))
    .catch((err: unknown) => {
      dbPromise = null; // allow a retry on the next call
      throw err;
    });
  return dbPromise;
}
