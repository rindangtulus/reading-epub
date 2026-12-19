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

export type NewHighlight = Pick<Highlight, "book_id" | "cfi_range" | "text" | "color" | "chapter_title">;

const COLUMNS = "id, book_id, cfi_range, text, color, note, chapter_title, created_at, updated_at";

export async function listHighlights(bookId: number): Promise<Highlight[]> {
  const db = await getDb();
  return db.select<Highlight[]>(`SELECT ${COLUMNS} FROM highlights WHERE book_id = $1 ORDER BY id`, [bookId]);
}

/**
 * Saves a highlight. The same text of the same book highlighted again keeps its row (and note)
 * and only takes the new color.
 */
export async function saveHighlight(h: NewHighlight): Promise<Highlight> {
  const db = await getDb();
  const rows = await db.select<Highlight[]>(
    `INSERT INTO highlights (book_id, cfi_range, text, color, chapter_title)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (book_id, cfi_range) DO UPDATE SET
       color = excluded.color,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     RETURNING ${COLUMNS}`,
    [h.book_id, h.cfi_range, h.text, h.color, h.chapter_title],
  );
  return rows[0];
}
