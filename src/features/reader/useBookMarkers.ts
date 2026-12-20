import type { View } from "foliate-js/view.js";
import { useEffect, useMemo, useRef, useState } from "react";
import type { HighlightColor } from "../highlights/highlightColors";
import { flattenToc, fractionsOf } from "./bookFractions";

export interface ChapterMark {
  fraction: number;
  label: string;
  depth: number;
}

interface Located {
  id: number;
}

/**
 * Where chapters, highlights and bookmarks lie in the book (0–1), for the progress bar. Worked
 * out in the background once the book is open, and for new highlights or bookmarks as they come;
 * the places found are kept, so a change costs only the new ones.
 */
export function useBookMarkers(
  getView: () => View | null,
  /** The book is open (a new book: everything again). */
  ready: boolean,
  highlights: readonly (Located & { cfi_range: string; color: HighlightColor })[],
  bookmarks: readonly (Located & { cfi: string })[],
) {
  const [chapters, setChapters] = useState<ChapterMark[]>([]);
  const [known, setKnown] = useState<ReadonlyMap<string, number>>(new Map());
  const cache = useRef(new Map<string, number>());

  // A new book: nothing known.
  useEffect(() => {
    cache.current = new Map();
    setKnown(new Map());
    setChapters([]);
    if (!ready) return;
    const view = getView();
    if (!view) return;
    let cancelled = false;
    const toc = flattenToc(view.book?.toc).filter((t) => t.href);
    fractionsOf(view, toc.map((t) => t.href))
      .then((found) => {
        if (cancelled) return;
        setChapters(
          toc.flatMap((t) => {
            const fraction = found.get(t.href);
            return fraction === undefined ? [] : [{ fraction, label: t.label, depth: t.depth }];
          }),
        );
      })
      .catch((err: unknown) => console.error("Chapter places not found", err));
    return () => {
      cancelled = true;
    };
  }, [ready, getView]);

  // Highlights and bookmarks not placed yet.
  const targets = useMemo(
    () => [...highlights.map((h) => h.cfi_range), ...bookmarks.map((b) => b.cfi)],
    [highlights, bookmarks],
  );
  useEffect(() => {
    const view = getView();
    if (!ready || !view) return;
    const missing = [...new Set(targets)].filter((t) => !cache.current.has(t));
    if (!missing.length) return;
    // Places found stay good for this book, even when the list changed meanwhile.
    const book = cache.current;
    fractionsOf(view, missing)
      .then((found) => {
        if (book !== cache.current) return;
        for (const [k, v] of found) book.set(k, v);
        setKnown(new Map(book));
      })
      .catch((err: unknown) => console.error("Marker places not found", err));
  }, [targets, ready, getView]);

  const highlightMarks = useMemo(
    () =>
      highlights.flatMap((h) => {
        const fraction = known.get(h.cfi_range);
        return fraction === undefined ? [] : [{ id: h.id, fraction, color: h.color }];
      }),
    [highlights, known],
  );
  const bookmarkMarks = useMemo(
    () =>
      bookmarks.flatMap((b) => {
        const fraction = known.get(b.cfi);
        return fraction === undefined ? [] : [{ id: b.id, fraction }];
      }),
    [bookmarks, known],
  );

  return { chapters, highlightMarks, bookmarkMarks };
}
