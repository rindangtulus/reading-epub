import { sep } from "@tauri-apps/api/path";
import { readDir } from "@tauri-apps/plugin-fs";

const isEpub = (name: string) => /\.epub$/i.test(name);

/**
 * All .epub files under `root`, recursively, sorted by path. Symlinked folders are not followed
 * (avoids loops and leaving the folder the user granted). Unreadable subfolders are skipped.
 */
export async function findEpubFiles(root: string, signal?: AbortSignal): Promise<string[]> {
  const separator = sep();
  const joinPath = (dir: string, name: string) =>
    dir.endsWith(separator) || dir.endsWith("/") ? dir + name : dir + separator + name;

  const found: string[] = [];
  const pending = [root];
  while (pending.length) {
    signal?.throwIfAborted();
    const dir = pending.pop()!;
    let entries;
    try {
      entries = await readDir(dir);
    } catch (err) {
      console.warn(`Folder skipped: ${dir}`, err);
      continue;
    }
    for (const entry of entries) {
      const path = joinPath(dir, entry.name);
      if (entry.isDirectory && !entry.isSymlink) pending.push(path);
      else if (entry.isFile && isEpub(entry.name)) found.push(path);
    }
  }
  return found.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
