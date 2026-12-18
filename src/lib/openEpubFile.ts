import { isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { readFile } from "@tauri-apps/plugin-fs";

export interface OpenedEpub {
  /** Absolute path on disk (Tauri) or the file name (browser fallback). Never modified. */
  path: string;
  file: File;
}

const EPUB_MIME = "application/epub+zip";

const baseName = (path: string): string => path.split(/[\\/]/).pop() || "book.epub";

/**
 * Lets the user pick an .epub file and returns its bytes as a File, read-only.
 * In Tauri: native dialog + fs plugin. Plain browser (`npm run dev` without Tauri): <input type=file>.
 * Resolves to null when the user cancels.
 */
export async function pickEpubFile(): Promise<OpenedEpub | null> {
  if (!isTauri()) return pickWithInput();

  const path = await open({
    multiple: false,
    directory: false,
    filters: [{ name: "EPUB", extensions: ["epub"] }],
  });
  if (typeof path !== "string") return null;

  const bytes = await readFile(path);
  return { path, file: new File([bytes], baseName(path), { type: EPUB_MIME }) };
}

function pickWithInput(): Promise<OpenedEpub | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = `.epub,${EPUB_MIME}`;
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      resolve(file ? { path: file.name, file } : null);
    });
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}
