import { describe, expect, it } from "vitest";
import { sortBooks } from "../listing";
import { applyShelfMove, planShelfMove } from "../shelfDrag";
import {
  cleanName,
  collectionsOfBook,
  indexMemberships,
  isCollectionFilter,
  nameProblem,
  nextPosition,
  orderedCollections,
  type Collection,
} from "./collections";

const col = (id: number, name: string, sort_order = id): Collection => ({ id, name, sort_order, created_at: "" });

describe("collection names", () => {
  const existing = [col(1, "Favorit"), col(2, "Fiksi Ilmiah")];

  it("trims and collapses spaces", () => {
    expect(cleanName("  Bacaan   liburan ")).toBe("Bacaan liburan");
  });

  it("empty, too long, or taken (whatever the case and accents) can't be used", () => {
    expect(nameProblem("   ", existing)).toMatch(/kosong/);
    expect(nameProblem("x".repeat(61), existing)).toMatch(/60/);
    expect(nameProblem("x".repeat(60), existing)).toBeNull();
    expect(nameProblem(" favorit ", existing)).toMatch(/Favorit/);
    expect(nameProblem("fiksi  ilmiah", existing)).toMatch(/sudah dipakai/);
    expect(nameProblem("Favorít", existing)).toMatch(/sudah dipakai/);
    expect(nameProblem("Sejarah", existing)).toBeNull();
  });

  it("renaming a collection to its own name (another case) is fine", () => {
    expect(nameProblem("FAVORIT", existing, 1)).toBeNull();
    expect(nameProblem("Favorit", existing, 2)).toMatch(/sudah dipakai/);
  });
});

describe("collection order and members", () => {
  it("in sort_order, then id", () => {
    expect(orderedCollections([col(3, "C", 1), col(1, "A", 2), col(2, "B", 1)]).map((c) => c.id)).toEqual([2, 3, 1]);
  });

  it("indexes memberships per collection; a book's collections in order", () => {
    const index = indexMemberships([
      { book_id: 10, collection_id: 1, position: 1 },
      { book_id: 11, collection_id: 1, position: 2 },
      { book_id: 10, collection_id: 2, position: 1 },
    ]);
    expect([...(index.get(1) ?? [])]).toEqual([
      [10, 1],
      [11, 2],
    ]);
    const cs = [col(1, "A", 2), col(2, "B", 1), col(3, "C", 3)];
    expect(collectionsOfBook(10, cs, index).map((c) => c.name)).toEqual(["B", "A"]);
    expect(collectionsOfBook(11, cs, index).map((c) => c.name)).toEqual(["A"]);
    expect(collectionsOfBook(12, cs, index)).toEqual([]);
  });

  it("a new member goes last on the collection's shelf", () => {
    expect(nextPosition(undefined)).toBe(1);
    expect(
      nextPosition(
        new Map([
          [1, 4],
          [2, 9],
        ]),
      ),
    ).toBe(10);
  });

  it("the stored filter is a collection id or null", () => {
    expect([null, 1, 42].every(isCollectionFilter)).toBe(true);
    expect([undefined, 0, -1, 1.5, "1", {}].some(isCollectionFilter)).toBe(false);
  });
});

describe("a collection's own shelf order", () => {
  const book = (id: number, shelf_order: number) => ({
    id,
    title: `Buku ${id}`,
    author: null,
    progress: 0,
    added_at: "2026-01-01T00:00:00Z",
    last_opened_at: null,
    shelf_order,
  });
  // Library shelf order: 1, 2, 3; the collection's: 3, 1 (book 2 isn't in it).
  const books = [book(1, 1), book(2, 2), book(3, 3)];
  const positions = new Map([
    [3, 1],
    [1, 2],
  ]);

  it('"Urutan rak" in a collection follows its positions, not the Library\'s', () => {
    const pool = books.filter((b) => positions.has(b.id));
    expect(sortBooks(pool, { key: "shelf", dir: "asc" }, (b) => positions.get(b.id) ?? 0).map((b) => b.id)).toEqual([3, 1]);
    expect(sortBooks(books, { key: "shelf", dir: "asc" }).map((b) => b.id)).toEqual([1, 2, 3]);
  });

  it("moving a book in a collection only renumbers that collection", () => {
    const ordered = [...positions].map(([id, p]) => ({ id, shelf_order: p })).sort((a, b) => a.shelf_order - b.shelf_order);
    const move = planShelfMove(ordered, 1, 0);
    expect(move).toEqual({ id: 1, to: 1, lo: 1, hi: 1, delta: 1 });
    const moved = applyShelfMove(ordered, move!);
    expect(moved.sort((a, b) => a.shelf_order - b.shelf_order).map((b) => b.id)).toEqual([1, 3]);
    // The Library's own order is untouched.
    expect(books.map((b) => b.shelf_order)).toEqual([1, 2, 3]);
  });
});
