import Database from "@tauri-apps/plugin-sql";
import { getAppPaths } from "./appPaths";

let dbPromise: Promise<Database> | null = null;

/** Absolute path of the database file (shown later in Pengaturan → Data). */
export async function getDbPath(): Promise<string> {
  return (await getAppPaths()).dbUrl.replace(/^sqlite:/, "");
}

/** Shared connection; pending migrations run the first time it is opened. */
export function getDb(): Promise<Database> {
  dbPromise ??= getAppPaths()
    .then(({ dbUrl }) => Database.load(dbUrl))
    .catch((err: unknown) => {
      dbPromise = null; // allow a retry on the next call
      throw err;
    });
  return dbPromise;
}
