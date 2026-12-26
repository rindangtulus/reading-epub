import { colorFromText, readableTextColor } from "../../../lib/color";
import { saveCover } from "../../../lib/covers";
import { openEpubBook } from "../../../lib/epubBook";
import { sha256Hex } from "../../../lib/hash";
import { epubFile, fileExists, fileNameOf, readEpubBytes } from "../../../lib/openEpubFile";
import {
  findBookByHash,
  insertBook,
  updateBookFile,
  type BookRecord,
} from "../booksRepo";
import { bookFieldsFrom } from "./bookFields";
import { processCover } from "./coverImage";
import { errorMessage, importErrorMessage } from "./errors";

export type ImportOutcome =
  | { kind: "imported"; path: string; book: BookRecord }
  /** Same content already in the Library; nothing changed. */
  | { kind: "duplicate"; path: string; book: BookRecord }
  /** Same content already in the Library but its old file was gone: path updated to this one. */
  | { kind: "relinked"; path: string; book: BookRecord }
  | { kind: "failed"; path: string; error: string };

/** Thumbnail + colors; a broken or missing cover never fails the import. */
async function coverAndColors(
  getCover: (() => Promise<Blob | null> | null) | undefined,
  fileHash: string,
  title: string,
): Promise<{ cover_file: string | null; spine_color: string; spine_text_color: string }> {
  let cover_file: string | null = null;
  let spine_color = colorFromText(title);
  try {
    const blob = await getCover?.();
    if (blob && blob.size > 0) {
      const cover = await processCover(blob);
      cover_file = await saveCover(fileHash, cover.image, cover.extension);
      if (cover.dominant) spine_color = cover.dominant;
    }
  } catch (err) {
    console.warn("Cover skipped:", errorMessage(err));
  }
  return { cover_file, spine_color, spine_text_color: readableTextColor(spine_color) };
}

/**
 * Imports one EPUB into the Library: reads it (read-only), skips it when the same content
 * (SHA-256) is already there, otherwise extracts metadata, cover thumbnail and colors and
 * inserts a `books` row. Never throws; failures come back as `{ kind: "failed" }`.
 */
export async function importEpub(path: string): Promise<ImportOutcome> {
  try {
    const bytes = await readEpubBytes(path);
    const file_hash = await sha256Hex(bytes);

    const existing = await findBookByHash(file_hash);
    if (existing) {
      if (existing.file_path !== path && !(await fileExists(existing.file_path))) {
        await updateBookFile(existing.id, { path, hash: file_hash, size: bytes.byteLength });
        return { kind: "relinked", path, book: { ...existing, file_path: path } };
      }
      return { kind: "duplicate", path, book: existing };
    }

    // Empty, broken and DRM-protected files are refused here with their reason (epubBook.ts).
    const book = await openEpubBook(epubFile(bytes, path));
    const fields = bookFieldsFrom(book.metadata, book.sections, fileNameOf(path), book.resources?.opf);
    const colors = await coverAndColors(book.getCover?.bind(book), file_hash, fields.title);

    const record = await insertBook({
      ...fields,
      ...colors,
      file_path: path,
      file_hash,
      file_size: bytes.byteLength,
    });
    return { kind: "imported", path, book: record };
  } catch (err) {
    console.error(`Import failed: ${path}`, err);
    return { kind: "failed", path, error: importErrorMessage(err) };
  }
}
