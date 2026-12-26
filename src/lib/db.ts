import Database from "@tauri-apps/plugin-sql";
import { getAppPaths } from "./appPaths";

let dbPromise: Promise<Database> | null = null;

/** Absolute path of the database file (shown in Pengaturan › Data). */
export async function getDbPath(): Promise<string> {
  return (await getAppPaths()).dbUrl.replace(/^sqlite:/, "");
}

/**
 * Shared connection. Migrations already ran in Rust at startup (src-tauri/src/database.rs), and
 * the page only gets this far when the database is ready (main.tsx checks `get_db_status`).
 */
export function getDb(): Promise<Database> {
  dbPromise ??= getAppPaths()
    .then(({ dbUrl }) => Database.load(dbUrl))
    .catch((err: unknown) => {
      dbPromise = null; // allow a retry on the next call
      throw err;
    });
  return dbPromise;
}

/** Closes the connection, if there is one: the app is about to restart for a restore. */
export async function closeDb(): Promise<void> {
  await (await dbPromise)?.close();
}
