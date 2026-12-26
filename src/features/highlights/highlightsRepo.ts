import { getDb } from "../../lib/db";
import type { HighlightColor } from "./highlightColors";

/** One row of the `highlights` table (src-tauri/migrations/0003_highlights.sql). */
export interface Highlight {
  id: number;
  book_id: number;
  /** EPUB CFI range of the text. */
  cfi_range: string;
  /** The quoted text. */
  text: string;
  color: HighlightColor;
  note: string | null;
  chapter_title: string | null;
  created_at: string;
  updated_at: string;
}

export type NewHighlight = Pick<Highlight, "book_id" | "cfi_range" | "text" | "color" | "chapter_title"> & {
  /** Notes of highlights merged into this one; null keeps the row's own note. */
  note?: string | null;
};

const COLUMNS = "id, book_id, cfi_range, text, color, note, chapter_title, created_at, updated_at";

export async function listHighlights(bookId: number): Promise<Highlight[]> {
  const db = await getDb();
  return db.select<Highlight[]>(`SELECT ${COLUMNS} FROM highlights WHERE book_id = $1 ORDER BY id`, [bookId]);
}

/** The highlights of every book, with the book's title and author (Pengaturan > Data > ekspor). */
export async function listAllHighlights(): Promise<Array<Highlight & { book_title: string; book_author: string | null }>> {
  const db = await getDb();
  const columns = COLUMNS.split(", ").map((c) => `h.${c}`).join(", ");
  return db.select(
    `SELECT ${columns}, b.title AS book_title, b.author AS book_author
     FROM highlights h JOIN books b ON b.id = h.book_id ORDER BY h.book_id, h.id`,
  );
}

/**
 * Saves a highlight. The same text of the same book highlighted again keeps its row and only
 * takes the new color (and the merged notes, when given).
 */
export async function saveHighlight(h: NewHighlight): Promise<Highlight> {
  const db = await getDb();
  const rows = await db.select<Highlight[]>(
    `INSERT INTO highlights (book_id, cfi_range, text, color, chapter_title, note)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (book_id, cfi_range) DO UPDATE SET
       color = excluded.color,
       note = COALESCE(excluded.note, highlights.note),
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     RETURNING ${COLUMNS}`,
    [h.book_id, h.cfi_range, h.text, h.color, h.chapter_title, h.note ?? null],
  );
  return rows[0];
}

export async function deleteHighlights(ids: readonly number[]): Promise<void> {
  if (!ids.length) return;
  const db = await getDb();
  const params = ids.map((_, i) => `$${i + 1}`).join(", ");
  await db.execute(`DELETE FROM highlights WHERE id IN (${params})`, [...ids]);
}

/** Sets the note of a highlight (null: no note). Null when the highlight no longer exists. */
export async function setHighlightNote(id: number, note: string | null): Promise<Highlight | null> {
  const db = await getDb();
  const rows = await db.select<Highlight[]>(
    `UPDATE highlights SET note = $1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = $2 RETURNING ${COLUMNS}`,
    [note, id],
  );
  return rows[0] ?? null;
}

/** A note as stored: trimmed, and an empty one is no note at all. */
export function normalizeNote(text: string): string | null {
  const trimmed = text.trim();
  return trimmed ? trimmed : null;
}

/** How much a reader has marked in a book (Detail Buku's summary). */
export interface AnnotationCounts {
  highlights: number;
  /** Highlights with a note. */
  notes: number;
  bookmarks: number;
  /** Saved Vocab words with a context in the book. */
  vocab: number;
}

export async function countAnnotations(bookId: number): Promise<AnnotationCounts> {
  const db = await getDb();
  const rows = await db.select<AnnotationCounts[]>(
    `SELECT
       (SELECT COUNT(*) FROM highlights WHERE book_id = $1) AS highlights,
       (SELECT COUNT(*) FROM highlights WHERE book_id = $1 AND TRIM(COALESCE(note, '')) <> '') AS notes,
       (SELECT COUNT(*) FROM bookmarks WHERE book_id = $1) AS bookmarks,
       (SELECT COUNT(DISTINCT vocab_id) FROM vocab_contexts WHERE book_id = $1) AS vocab`,
    [bookId],
  );
  const r = rows[0];
  return {
    highlights: Number(r?.highlights ?? 0),
    notes: Number(r?.notes ?? 0),
    bookmarks: Number(r?.bookmarks ?? 0),
    vocab: Number(r?.vocab ?? 0),
  };
}
