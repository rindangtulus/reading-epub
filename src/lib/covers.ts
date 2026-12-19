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
/** URLs already loaded, for components that want the cover on their first render. */
const loadedUrls = new Map<string, string>();

/** The object URL if this cover was already loaded this session, else undefined. */
export function loadedCoverUrl(coverFile: string | null): string | undefined {
  return coverFile ? loadedUrls.get(coverFile) : undefined;
}

/** Object URL for a stored thumbnail; cached for the session. */
export function coverUrl(coverFile: string): Promise<string> {
  let url = urlCache.get(coverFile);
  if (!url) {
    url = (async () => {
      const path = await join((await getAppPaths()).coversDir, coverFile);
      const bytes = await readFile(path);
      const type = coverFile.endsWith(".jpg") ? "image/jpeg" : "image/webp";
      const objectUrl = URL.createObjectURL(new Blob([bytes], { type }));
      loadedUrls.set(coverFile, objectUrl);
      return objectUrl;
    })();
    url.catch(() => urlCache.delete(coverFile));
    urlCache.set(coverFile, url);
  }
  return url;
}

/** Removes a stored thumbnail (when its book leaves the Library) and forgets its object URL. */
export async function deleteCover(coverFile: string): Promise<void> {
  const cached = urlCache.get(coverFile);
  urlCache.delete(coverFile);
  loadedUrls.delete(coverFile);
  await invoke("delete_cover", { name: coverFile });
  cached?.then((url) => URL.revokeObjectURL(url)).catch(() => {});
}
