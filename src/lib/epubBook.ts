import { makeBook, NotFoundError, UnsupportedTypeError, type Book } from "foliate-js/view.js";

/**
 * Opening an EPUB the same way for the import and the Reader (CLAUDE.md "EPUB bermasalah"): an
 * empty file, a broken package or DRM gets one plain-language reason, the same in both places.
 */

export type EpubProblemKind = "empty" | "no-container" | "bad-container" | "bad-package" | "not-epub" | "drm";

export const EPUB_PROBLEM_MESSAGES: Record<EpubProblemKind, string> = {
  empty: "File ini kosong (0 byte), bukan EPUB yang bisa dibuka.",
  "no-container": "Bukan EPUB yang lengkap: file petunjuk isinya (META-INF/container.xml) tidak ada.",
  "bad-container": "EPUB rusak: file petunjuk isinya (META-INF/container.xml) tidak bisa dibaca.",
  "bad-package": "EPUB rusak: daftar isi paketnya (file .opf) tidak bisa dibaca.",
  "not-epub": "Bukan file EPUB yang valid, atau file rusak.",
  drm: "Buku ini dilindungi DRM dan tidak bisa dibuka di sini.",
};

/** A known reason an EPUB can't be opened; `message` is the text for the reader. */
export class EpubProblem extends Error {
  constructor(
    readonly kind: EpubProblemKind,
    options?: { cause?: unknown },
  ) {
    super(EPUB_PROBLEM_MESSAGES[kind], options);
    this.name = "EpubProblem";
  }
}

/**
 * The kind of problem behind an error from foliate-js or zip.js while opening a book, or null
 * when it isn't one of them (the raw error then stays as it is).
 */
export function epubProblemOf(err: unknown): EpubProblemKind | null {
  if (err instanceof EpubProblem) return err.kind;
  if (err instanceof NotFoundError) return "empty"; // foliate-js: "File not found" for size 0
  const raw = err instanceof Error ? err.message : String(err);
  if (/^Failed to load container file/.test(raw)) return "no-container";
  if (/^XML parsing error: META-INF\/container\.xml/.test(raw)) return "bad-container";
  if (/^(No package document defined in container|Failed to load package document)/.test(raw)) return "bad-package";
  if (/^XML parsing error: [^\n]*\.opf\s*$/im.test(raw)) return "bad-package";
  const name = err instanceof Error ? err.name : "";
  if (err instanceof UnsupportedTypeError || name === "UnsupportedTypeError") return "not-epub";
  // zip.js: "End of central directory not found", "Local file header not found", "File format is
  // not recognized", "… not supported" (no bare "zip": a folder name in a path could match it)
  if (/not supported|not recognized|central directory|local file header|zip64/i.test(raw)) return "not-epub";
  return null;
}

/** The reader-facing text for a known problem, or null (see epubProblemOf). */
export function epubProblemMessage(err: unknown): string | null {
  const kind = epubProblemOf(err);
  return kind ? EPUB_PROBLEM_MESSAGES[kind] : null;
}

const XMLENC_NS = "http://www.w3.org/2001/04/xmlenc#";

/** Font obfuscation (IDPF and Adobe): only fonts are scrambled and foliate-js undoes it; not DRM. */
const FONT_OBFUSCATION = new Set(["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"]);

/**
 * Whether META-INF/encryption.xml says the book is DRM-protected: any encryption method other
 * than font obfuscation (Adobe ADEPT, Readium LCP, Apple FairPlay… all use real ciphers whose
 * keys the app doesn't have, so the text would only show as noise). An unreadable file counts as
 * no DRM: foliate-js refuses such a book before this is asked.
 */
export function isDrmProtected(encryptionXml: string): boolean {
  const doc = new DOMParser().parseFromString(encryptionXml, "application/xml");
  if (doc.querySelector("parsererror")) return false;
  return Array.from(doc.getElementsByTagName("*")).some(
    (el) =>
      el.namespaceURI === XMLENC_NS &&
      el.localName === "EncryptionMethod" &&
      !FONT_OBFUSCATION.has((el.getAttribute("Algorithm") ?? "").trim()),
  );
}

/**
 * Opens an EPUB file with foliate-js. Throws EpubProblem (with the original error as `cause`)
 * for an empty file, a broken package or DRM; other errors are thrown as they are.
 */
export async function openEpubBook(file: File): Promise<Book> {
  if (file.size === 0) throw new EpubProblem("empty");
  let book: Book;
  try {
    book = await makeBook(file);
  } catch (err) {
    const kind = epubProblemOf(err);
    throw kind ? new EpubProblem(kind, { cause: err }) : err;
  }
  const encryption = await book.loadText?.("META-INF/encryption.xml");
  if (encryption && isDrmProtected(encryption)) {
    book.destroy?.();
    throw new EpubProblem("drm");
  }
  return book;
}
