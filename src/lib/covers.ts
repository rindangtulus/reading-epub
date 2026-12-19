import { invoke } from "@tauri-apps/api/core";
import { join } from "@tauri-apps/api/path";
import { readFile } from "@tauri-apps/plugin-fs";
import { getAppPaths } from "./appPaths";

/**
 * Cover thumbnails live in the profile's covers folder (<app data>/covers by default) as `<sha256 of the EPUB>.webp` (or `.jpg`). They are
 * written by the Rust `save_cover` command (the frontend has no fs write permission) and read
 * back with fs:allow-read-file, which is scoped to that folder for app files.
 */
export async function saveCover(
  fileHash: string,
  image: Blob,
  extension: "webp" | "jpg",
): Promise<string> {
  const bytes = new Uint8Array(await image.arrayBuffer());
  return invoke<string>("save_cover", bytes, {
    headers: { "x-cover-name": `${fileHash}.${extension}` },
  });
}

const urlCache = new Map<string, Promise<string>>();

/** Object URL for a stored thumbnail; cached for the session. */
export function coverUrl(coverFile: string): Promise<string> {
  let url = urlCache.get(coverFile);
  if (!url) {
    url = (async () => {
      const path = await join((await getAppPaths()).coversDir, coverFile);
      const bytes = await readFile(path);
      const type = coverFile.endsWith(".jpg") ? "image/jpeg" : "image/webp";
      return URL.createObjectURL(new Blob([bytes], { type }));
    })();
    url.catch(() => urlCache.delete(coverFile));
    urlCache.set(coverFile, url);
  }
  return url;
}
