import { open } from "@tauri-apps/plugin-dialog";
import { readFile } from "@tauri-apps/plugin-fs";

const EPUB_MIME = "application/epub+zip";

/** File name part of a path (handles both / and \ separators). */
export const fileNameOf = (path: string): string => path.split(/[\\/]/).pop() || path;

/**
 * Shows the native open dialog for one .epub file.
 * Resolves to the absolute path (the only thing the app stores), or null when cancelled.
 * The dialog plugin adds the chosen path to the fs scope for this session.
 */
export async function pickEpubPath(): Promise<string | null> {
  const path = await open({
    multiple: false,
    directory: false,
    filters: [{ name: "EPUB", extensions: ["epub"] }],
  });
  return typeof path === "string" ? path : null;
}

/** Reads an EPUB from disk, read-only; the file itself is never modified or moved. */
export async function readEpubFile(path: string): Promise<File> {
  const bytes = await readFile(path);
  return new File([bytes], fileNameOf(path), { type: EPUB_MIME });
}
