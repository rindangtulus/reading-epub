import { useEffect, useState } from "react";
import { readingSpeed, type ReadingSpeed } from "./stats";
import { bookTotalsAndSpeed, type BookReadingTotals } from "./statsRepo";

export interface BookReading {
  /** The book's sessions summed up; null without any. */
  totals: BookReadingTotals | null;
  /** Speed for estimates (the book's own, else all books'); null while there is too little. */
  speed: ReadingSpeed | null;
}

const NONE: BookReading = { totals: null, speed: null };

/**
 * One book's reading time and the reading speed for its estimates (Detail Buku, Reader footer).
 * Loaded when `bookId` or `reloadKey` changes; nothing (null) until loaded or when it fails.
 */
export function useBookReading(bookId: number, reloadKey: unknown = null): BookReading {
  const [reading, setReading] = useState<BookReading & { bookId: number | null }>({ ...NONE, bookId: null });
  useEffect(() => {
    let cancelled = false;
    bookTotalsAndSpeed(bookId)
      .then(({ book, all }) => {
        if (!cancelled) setReading({ bookId, totals: book, speed: readingSpeed(book, all) });
      })
      .catch((err: unknown) => console.error("Reading statistics not loaded", err));
    return () => {
      cancelled = true;
    };
  }, [bookId, reloadKey]);
  return reading.bookId === bookId ? reading : NONE;
}
