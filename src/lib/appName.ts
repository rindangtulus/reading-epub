import appName from "../app-name.txt?raw";

/**
 * The app's name. src/app-name.txt is its only source: the Rust side (src-tauri/src/app_name.rs)
 * and index.html (vite.config.ts) read the same file. The identifier `com.rindang.readingepub`
 * and the data folders do not follow the name.
 */
export const APP_NAME = appName.trim();

/** The name as shown for a data profile: "Purposetakaan", or "Purposetakaan [test]". */
export function appTitle(profile: string | null): string {
  return profile ? `${APP_NAME} [${profile}]` : APP_NAME;
}
