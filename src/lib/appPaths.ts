import { invoke } from "@tauri-apps/api/core";

/** Locations of the active data profile, from the Rust side (src-tauri/src/lib.rs). */
export interface AppPaths {
  /** Connection string for `Database.load`; matches the URL the migrations are registered under. */
  dbUrl: string;
  /** Folder of the cover thumbnails. */
  coversDir: string;
  /** null for the user's normal data, e.g. "test" when READING_EPUB_PROFILE=test. */
  profile: string | null;
}

let pathsPromise: Promise<AppPaths> | null = null;

export function getAppPaths(): Promise<AppPaths> {
  pathsPromise ??= invoke<AppPaths>("get_app_paths").catch((err: unknown) => {
    pathsPromise = null;
    throw err;
  });
  return pathsPromise;
}
