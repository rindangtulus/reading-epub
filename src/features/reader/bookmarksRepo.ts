import { getDb } from "../../lib/db";

/** One row of the `bookmarks` table (src-tauri/migrations/0004_bookmarks.sql). */
export interface Bookmark {
  id: number;
  book_id: number;
  /** EPUB CFI of the start of the marked page. */
  cfi: string;
  label: string;
  created_at: string;
}

const COLUMNS = "id, book_id, cfi, label, created_at";

export async function listBookmarks(bookId: number): Promise<Bookmark[]> {
  const db = await getDb();
  return db.select<Bookmark[]>(`SELECT ${COLUMNS} FROM bookmarks WHERE book_id = $1 ORDER BY id`, [bookId]);
}

/** Marks a page; marking the same place again keeps the bookmark there. */
export async function addBookmark(b: Pick<Bookmark, "book_id" | "cfi" | "label">): Promise<Bookmark> {
  const db = await getDb();
  const rows = await db.select<Bookmark[]>(
    `INSERT INTO bookmarks (book_id, cfi, label) VALUES ($1, $2, $3)
     ON CONFLICT (book_id, cfi) DO UPDATE SET label = bookmarks.label
     RETURNING ${COLUMNS}`,
    [b.book_id, b.cfi, b.label],
  );
  return rows[0];
}

export async function deleteBookmarks(ids: readonly number[]): Promise<void> {
  if (!ids.length) return;
  const db = await getDb();
  const params = ids.map((_, i) => `$${i + 1}`).join(", ");
  await db.execute(`DELETE FROM bookmarks WHERE id IN (${params})`, [...ids]);
}
