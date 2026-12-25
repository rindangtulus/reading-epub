import { getDb } from "../../lib/db";
import type { BookFields } from "./import/bookFields";
import type { ShelfMove } from "./shelfDrag";

/** One row of the `books` table (src-tauri/migrations/0001_init.sql). */
export interface BookRecord extends BookFields {
  id: number;
  file_path: string;
  file_hash: string;
  file_size: number;
  cover_file: string | null;
  spine_color: string;
  spine_text_color: string;
  shelf_order: number;
  progress: number;
  last_cfi: string | null;
  added_at: string;
  last_opened_at: string | null;
  /** Last time the book was read to its end, ISO 8601; null if never. */
  finished_at: string | null;
  /**
   * A re-read of a finished book in progress: bytes read since it began (readingProgress
   * stepFinish); null when none.
   */
  reread_chars: number | null;
}

export type NewBook = Omit<
  BookRecord,
  "id" | "shelf_order" | "progress" | "last_cfi" | "added_at" | "last_opened_at" | "finished_at" | "reread_chars"
>;

const COLUMNS = [
  "file_path",
  "file_hash",
  "file_size",
  "title",
  "author",
  "description",
  "publisher",
  "language",
  "published_date",
  "series",
  "series_index",
  "cover_file",
  "spine_color",
  "spine_text_color",
  "length_estimate",
] as const satisfies ReadonlyArray<keyof NewBook>;

/** What the Library views need: every column except the (possibly long) description. */
export type BookSummary = Omit<BookRecord, "description">;

const SUMMARY_COLUMNS = `id, file_path, file_hash, file_size, title, author, publisher, language,
  published_date, series, series_index, cover_file, spine_color, spine_text_color,
  length_estimate, shelf_order, progress, last_cfi, added_at, last_opened_at, finished_at, reread_chars`;

/** All books, unsorted (the views sort in memory). */
export async function listBooks(): Promise<BookSummary[]> {
  const db = await getDb();
  return db.select<BookSummary[]>(`SELECT ${SUMMARY_COLUMNS} FROM books`);
}

export async function getBook(id: number): Promise<BookRecord | null> {
  const db = await getDb();
  const rows = await db.select<BookRecord[]>("SELECT * FROM books WHERE id = $1", [id]);
  return rows[0] ?? null;
}

export async function findBookByHash(hash: string): Promise<BookRecord | null> {
  const db = await getDb();
  const rows = await db.select<BookRecord[]>("SELECT * FROM books WHERE file_hash = $1", [hash]);
  return rows[0] ?? null;
}

/** Inserts a book at the end of the shelf and returns its new row. */
export async function insertBook(book: NewBook): Promise<BookRecord> {
  const db = await getDb();
  const placeholders = COLUMNS.map((_, i) => `$${i + 1}`).join(", ");
  const result = await db.execute(
    `INSERT INTO books (${COLUMNS.join(", ")}, shelf_order)
     VALUES (${placeholders}, (SELECT COALESCE(MAX(shelf_order), 0) + 1 FROM books))`,
    COLUMNS.map((c) => book[c]),
  );
  const id = result.lastInsertId;
  const row = id != null ? await getBook(id) : await findBookByHash(book.file_hash);
  if (!row) throw new Error("Buku tidak tersimpan.");
  return row;
}

/** Points a book at a new file location (after the original was moved or renamed). */
export async function updateBookFile(
  id: number,
  file: { path: string; hash: string; size: number },
): Promise<void> {
  const db = await getDb();
  await db.execute(
    "UPDATE books SET file_path = $1, file_hash = $2, file_size = $3 WHERE id = $4",
    [file.path, file.hash, file.size, id],
  );
}

/** Stamps the book as opened now; returns the stored timestamp. */
export async function markBookOpened(id: number): Promise<string> {
  const now = new Date().toISOString();
  const db = await getDb();
  await db.execute("UPDATE books SET last_opened_at = $1 WHERE id = $2", [now, id]);
  return now;
}

export interface SavedPosition {
  cfi: string;
  /** 0–1; 1 once the book is finished. */
  progress: number;
  /** ISO time when this position finished the book, else null (finished_at is kept). */
  finishedAt: string | null;
  /** books.reread_chars after this position. */
  rereadChars: number | null;
  /** Finishes to record in book_finishes (ISO times; usually none). */
  finishes: readonly string[];
}

/**
 * Stores the reading position; finished_at changes only when this position finishes the book.
 * New finishes (the first one, or a re-read: readingProgress stepFinish) go to book_finishes.
 */
export async function saveReadingPosition(id: number, position: SavedPosition): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE books SET last_cfi = $1, progress = $2, finished_at = COALESCE($3, finished_at), reread_chars = $4
     WHERE id = $5`,
    [position.cfi, position.progress, position.finishedAt, position.rereadChars, id],
  );
  for (const at of position.finishes) {
    await db.execute("INSERT INTO book_finishes (book_id, finished_at) VALUES ($1, $2)", [id, at]);
  }
}

/**
 * What goes with a book when it is removed from the Library (ON DELETE CASCADE): the
 * confirmation lists it (CLAUDE.md "Detail Buku" > hapus).
 */
export interface BookDataCounts {
  highlights: number;
  /** Highlights with a note. */
  notes: number;
  bookmarks: number;
  /** Vocab contexts from this book (the words themselves stay in Vocab). */
  vocabContexts: number;
  sessions: number;
  /** Active reading time over those sessions. */
  sessionSeconds: number;
  /** Times the book was finished (book_finishes, Statistik). */
  finishes: number;
}

export async function countBookData(bookId: number): Promise<BookDataCounts> {
  const db = await getDb();
  const rows = await db.select<Record<keyof BookDataCounts, number | null>[]>(
    `SELECT
       (SELECT COUNT(*) FROM highlights WHERE book_id = $1) AS highlights,
       (SELECT COUNT(*) FROM highlights WHERE book_id = $1 AND TRIM(COALESCE(note, '')) <> '') AS notes,
       (SELECT COUNT(*) FROM bookmarks WHERE book_id = $1) AS bookmarks,
       (SELECT COUNT(*) FROM vocab_contexts WHERE book_id = $1) AS vocabContexts,
       (SELECT COUNT(*) FROM reading_sessions WHERE book_id = $1) AS sessions,
       (SELECT COALESCE(SUM(active_seconds), 0) FROM reading_sessions WHERE book_id = $1) AS sessionSeconds,
       (SELECT COUNT(*) FROM book_finishes WHERE book_id = $1) AS finishes`,
    [bookId],
  );
  const r = rows[0];
  const n = (key: keyof BookDataCounts) => Number(r?.[key] ?? 0);
  return {
    highlights: n("highlights"),
    notes: n("notes"),
    bookmarks: n("bookmarks"),
    vocabContexts: n("vocabContexts"),
    sessions: n("sessions"),
    sessionSeconds: n("sessionSeconds"),
    finishes: n("finishes"),
  };
}

/**
 * Removes the book's row, and with it (ON DELETE CASCADE) its highlights, bookmarks, Vocab
 * contexts, reading sessions, finishes and collection places. The EPUB file is never touched.
 */
export async function deleteBook(id: number): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM books WHERE id = $1", [id]);
}

/**
 * A book's new place on the shelves (CLAUDE.md "Shelf" > Drag): it takes `to` and only the books
 * it passed shift by one, in a single statement.
 */
export async function saveShelfMove(move: ShelfMove): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE books SET shelf_order = CASE WHEN id = $1 THEN $2 ELSE shelf_order + $3 END
     WHERE id = $1 OR (shelf_order BETWEEN $4 AND $5)`,
    [move.id, move.to, move.delta, move.lo, move.hi],
  );
}
