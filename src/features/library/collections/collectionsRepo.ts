import { getDb } from "../../../lib/db";
import type { ShelfMove } from "../shelfDrag";
import type { Collection, Membership } from "./collections";

/** Collections and memberships (src-tauri/migrations/0008_collections.sql). */

export async function listCollections(): Promise<Collection[]> {
  const db = await getDb();
  return db.select<Collection[]>("SELECT id, name, sort_order, created_at FROM collections ORDER BY sort_order, id");
}

export async function listMemberships(): Promise<Membership[]> {
  const db = await getDb();
  return db.select<Membership[]>("SELECT book_id, collection_id, position FROM book_collections");
}

/** A new collection, last in the order. `name` is already cleaned and checked. */
export async function createCollection(name: string): Promise<Collection> {
  const db = await getDb();
  const result = await db.execute(
    "INSERT INTO collections (name, sort_order) VALUES ($1, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM collections))",
    [name],
  );
  const rows = await db.select<Collection[]>(
    "SELECT id, name, sort_order, created_at FROM collections WHERE id = $1",
    [result.lastInsertId],
  );
  if (!rows[0]) throw new Error("Koleksi baru tidak ditemukan setelah disimpan.");
  return rows[0];
}

export async function renameCollection(id: number, name: string): Promise<void> {
  const db = await getDb();
  await db.execute("UPDATE collections SET name = $2 WHERE id = $1", [id, name]);
}

/** Removes the collection and its memberships (cascade); the books stay in the Library. */
export async function deleteCollection(id: number): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM collections WHERE id = $1", [id]);
}

/** Two collections trade places in the order (one statement). */
export async function swapCollectionOrder(a: Collection, b: Collection): Promise<void> {
  const db = await getDb();
  await db.execute(
    "UPDATE collections SET sort_order = CASE WHEN id = $1 THEN $2 ELSE $3 END WHERE id IN ($1, $4)",
    [a.id, b.sort_order, a.sort_order, b.id],
  );
}

/** Puts the book last on the collection's shelf (nothing changes when it's already in). */
export async function addToCollection(bookId: number, collectionId: number, position: number): Promise<void> {
  const db = await getDb();
  await db.execute(
    "INSERT OR IGNORE INTO book_collections (book_id, collection_id, position) VALUES ($1, $2, $3)",
    [bookId, collectionId, position],
  );
}

export async function removeFromCollection(bookId: number, collectionId: number): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM book_collections WHERE book_id = $1 AND collection_id = $2", [bookId, collectionId]);
}

/**
 * A book's new place on a collection's shelf: like the Library's shelf order (CLAUDE.md "Shelf" >
 * Drag), only the books it passed shift by one, in a single statement.
 */
export async function saveCollectionMove(collectionId: number, move: ShelfMove): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE book_collections SET position = CASE WHEN book_id = $1 THEN $2 ELSE position + $3 END
     WHERE collection_id = $6 AND (book_id = $1 OR position BETWEEN $4 AND $5)`,
    [move.id, move.to, move.delta, move.lo, move.hi, collectionId],
  );
}
