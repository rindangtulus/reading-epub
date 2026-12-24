/** Pure helpers for collections (CLAUDE.md "Library" > Koleksi). */
import { foldForSearch } from "../listing";

/** One row of `collections` (src-tauri/migrations/0008_collections.sql). */
export interface Collection {
  id: number;
  name: string;
  sort_order: number;
  created_at: string;
}

/** One row of `book_collections`: a book in a collection, at its place on that collection's shelf. */
export interface Membership {
  book_id: number;
  collection_id: number;
  position: number;
}

export const NAME_MAX_LENGTH = 60;

/** Spaces trimmed and runs of whitespace made one space. */
export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/** Why `name` can't be used (empty, too long, taken by another collection), or null when it can. */
export function nameProblem(name: string, collections: readonly Collection[], exceptId?: number): string | null {
  const clean = cleanName(name);
  if (!clean) return "Nama koleksi tidak boleh kosong.";
  if (clean.length > NAME_MAX_LENGTH) return `Nama koleksi maksimal ${NAME_MAX_LENGTH} karakter.`;
  const key = foldForSearch(clean);
  const taken = collections.find((c) => c.id !== exceptId && foldForSearch(c.name) === key);
  return taken ? `Nama “${taken.name}” sudah dipakai koleksi lain.` : null;
}

/** Collections in their order (sort_order, then id). */
export function orderedCollections(collections: readonly Collection[]): Collection[] {
  return collections.slice().sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
}

/** Per collection: its books and their positions. */
export type CollectionIndex = ReadonlyMap<number, ReadonlyMap<number, number>>;

export function indexMemberships(memberships: readonly Membership[]): Map<number, Map<number, number>> {
  const index = new Map<number, Map<number, number>>();
  for (const m of memberships) {
    let books = index.get(m.collection_id);
    if (!books) index.set(m.collection_id, (books = new Map()));
    books.set(m.book_id, m.position);
  }
  return index;
}

/** The collections a book is in, in collection order. */
export function collectionsOfBook(
  bookId: number,
  collections: readonly Collection[],
  index: CollectionIndex,
): Collection[] {
  return orderedCollections(collections).filter((c) => index.get(c.id)?.has(bookId));
}

/** The next position on a collection's shelf: after its last book. */
export function nextPosition(positions: ReadonlyMap<number, number> | undefined): number {
  let max = 0;
  for (const p of positions?.values() ?? []) if (p > max) max = p;
  return max + 1;
}

/** A stored filter value: a collection id, or null for "Semua buku". */
export const isCollectionFilter = (v: unknown): v is number | null =>
  v === null || (typeof v === "number" && Number.isInteger(v) && v > 0);
