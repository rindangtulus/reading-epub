import { describe, expect, it } from "vitest";
import {
  filterBooks,
  formatProgress,
  formatRelative,
  hasDirection,
  isSortState,
  sortBooks,
  type ListableBook,
} from "./listing";

const book = (id: number, over: Partial<ListableBook> = {}): ListableBook => ({
  id,
  title: `Buku ${id}`,
  author: null,
  progress: 0,
  added_at: "2026-01-01T00:00:00.000Z",
  last_opened_at: null,
  ...over,
});

const ids = (books: ListableBook[]) => books.map((b) => b.id);

describe("filterBooks", () => {
  const books = [
    book(1, { title: "Bumi Manusia", author: "Pramoedya Ananta Toer" }),
    book(2, { title: "Laskar Pelangi", author: "Andrea Hirata" }),
    book(3, { title: "Café Society", author: "Enéas Silva" }),
  ];

  it("matches title or author, case- and accent-insensitive, every word", () => {
    expect(ids(filterBooks(books, "bumi"))).toEqual([1]);
    expect(ids(filterBooks(books, "HIRATA"))).toEqual([2]);
    expect(ids(filterBooks(books, "eneas cafe"))).toEqual([3]);
    expect(ids(filterBooks(books, "pramoedya pelangi"))).toEqual([]);
    expect(ids(filterBooks(books, "  "))).toEqual([1, 2, 3]);
  });
});

describe("sortBooks", () => {
  const books = [
    book(1, { title: "Jilid 10", author: "Budi", progress: 0.5, added_at: "2026-03-01T00:00:00.000Z" }),
    book(2, { title: "jilid 2", author: null, progress: 0.9, last_opened_at: "2026-05-01T10:00:00.000Z" }),
    book(3, { title: "Ápel", author: "andi", progress: 0, last_opened_at: "2026-06-01T10:00:00.000Z" }),
    book(4, { title: "Zebra", author: "Budi", progress: 0.5, added_at: "2026-02-01T00:00:00.000Z" }),
  ];

  it("sorts titles naturally and case/accent-insensitively", () => {
    expect(ids(sortBooks(books, { key: "title", dir: "asc" }))).toEqual([3, 2, 1, 4]);
    expect(ids(sortBooks(books, { key: "title", dir: "desc" }))).toEqual([4, 1, 2, 3]);
  });

  it("keeps missing values last in both directions, ties by title", () => {
    expect(ids(sortBooks(books, { key: "author", dir: "asc" }))).toEqual([3, 1, 4, 2]);
    expect(ids(sortBooks(books, { key: "author", dir: "desc" }))).toEqual([1, 4, 3, 2]);
    expect(ids(sortBooks(books, { key: "last_opened", dir: "desc" }))).toEqual([3, 2, 1, 4]);
    expect(ids(sortBooks(books, { key: "last_opened", dir: "asc" }))).toEqual([2, 3, 1, 4]);
  });

  it("sorts by date added and progress", () => {
    expect(ids(sortBooks(books, { key: "added", dir: "desc" }))).toEqual([1, 4, 3, 2]);
    expect(ids(sortBooks(books, { key: "progress", dir: "desc" }))).toEqual([2, 1, 4, 3]);
  });

  it("Urutan rak: by shelf_order, always ascending", () => {
    const shelved = [book(1, { shelf_order: 3 }), book(2, { shelf_order: 1 }), book(3, { shelf_order: 2 })];
    expect(ids(sortBooks(shelved, { key: "shelf", dir: "asc" }))).toEqual([2, 3, 1]);
    expect(ids(sortBooks(shelved, { key: "shelf", dir: "desc" }))).toEqual([2, 3, 1]);
    expect(hasDirection("shelf")).toBe(false);
    expect(hasDirection("title")).toBe(true);
    expect(isSortState({ key: "shelf", dir: "asc" })).toBe(true);
  });

  it("does not mutate the input", () => {
    const copy = books.slice();
    sortBooks(books, { key: "progress", dir: "asc" });
    expect(books).toEqual(copy);
  });
});

describe("isSortState", () => {
  it("validates stored values", () => {
    expect(isSortState({ key: "author", dir: "desc" })).toBe(true);
    expect(isSortState({ key: "rating", dir: "desc" })).toBe(false);
    expect(isSortState({ key: "title", dir: "up" })).toBe(false);
    expect(isSortState("title")).toBe(false);
  });
});

describe("formatRelative", () => {
  const now = new Date(2026, 11, 19, 15, 0, 0); // local time
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const atLocal = (y: number, m: number, d: number, h = 12) => new Date(y, m, d, h).toISOString();

  it("uses short Indonesian phrases", () => {
    expect(formatRelative(null, now)).toBe("Belum dibaca");
    expect(formatRelative(ago(20_000), now)).toBe("baru saja");
    expect(formatRelative(ago(5 * 60_000), now)).toBe("5 menit lalu");
    expect(formatRelative(ago(3 * 3_600_000), now)).toBe("3 jam lalu");
    expect(formatRelative(atLocal(2026, 11, 18, 23), now)).toBe("kemarin");
    expect(formatRelative(atLocal(2026, 11, 17), now)).toBe("2 hari lalu");
    expect(formatRelative(atLocal(2026, 11, 5), now)).toBe("2 minggu lalu");
    expect(formatRelative(atLocal(2026, 7, 1), now)).toBe("4 bulan lalu");
    expect(formatRelative(atLocal(2024, 11, 1), now)).toBe("2 tahun lalu");
  });

  it("says kemarin across midnight", () => {
    const justAfterMidnight = new Date(2026, 11, 19, 0, 10);
    expect(formatRelative(new Date(2026, 11, 18, 23, 50).toISOString(), justAfterMidnight)).toBe(
      "20 menit lalu",
    );
    expect(formatRelative(new Date(2026, 11, 18, 22, 0).toISOString(), justAfterMidnight)).toBe(
      "kemarin",
    );
  });
});

describe("formatProgress", () => {
  it("rounds down, but never shows 0% for a started book", () => {
    expect(formatProgress(0)).toBe("0%");
    expect(formatProgress(0.004)).toBe("1%");
    expect(formatProgress(0.456)).toBe("45%");
    expect(formatProgress(0.999)).toBe("99%");
    expect(formatProgress(1)).toBe("100%");
  });
});
