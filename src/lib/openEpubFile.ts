import { open } from "@tauri-apps/plugin-dialog";
import { exists, readFile } from "@tauri-apps/plugin-fs";

const EPUB_MIME = "application/epub+zip";
const EPUB_FILTER = [{ name: "EPUB", extensions: ["epub"] }];

/** File name part of a path (handles both / and \ separators). */
export const fileNameOf = (path: string): string => path.split(/[\\/]/).pop() || path;

/**
 * Native open dialog for one .epub file. Resolves to its absolute path (the only thing the app
 * stores), or null when cancelled. The dialog adds the path to the fs scope, and
 * tauri-plugin-persisted-scope keeps it across restarts.
 */
export async function pickEpubPath(): Promise<string | null> {
  const path = await open({ multiple: false, directory: false, filters: EPUB_FILTER });
  return typeof path === "string" ? path : null;
}

/** Native open dialog for one or more .epub files. */
export async function pickEpubPaths(): Promise<string[]> {
  const paths = await open({ multiple: true, directory: false, filters: EPUB_FILTER });
  return paths ?? [];
}

/** Native folder dialog; the folder is granted to the fs scope recursively (subfolders too). */
export async function pickEpubFolder(): Promise<string | null> {
  const path = await open({ multiple: false, directory: true, recursive: true });
  return typeof path === "string" ? path : null;
}

/** Reads an EPUB's bytes, read-only; the file itself is never modified or moved. */
export async function readEpubBytes(path: string): Promise<Uint8Array<ArrayBuffer>> {
  return readFile(path);
}

export function epubFile(bytes: Uint8Array<ArrayBuffer>, path: string): File {
  return new File([bytes], fileNameOf(path), { type: EPUB_MIME });
}

/** Reads an EPUB from disk as a File, read-only. */
export async function readEpubFile(path: string): Promise<File> {
  return epubFile(await readEpubBytes(path), path);
}

/**
 * Whether the file is still there. False also when the path is no longer in the fs scope:
 * either way the app can't read it and the user has to locate it again.
 */
export async function fileExists(path: string): Promise<boolean> {
  try {
    return await exists(path);
  } catch {
    return false;
  }
}
