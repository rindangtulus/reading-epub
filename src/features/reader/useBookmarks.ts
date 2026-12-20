import type { RelocateDetail, View } from "foliate-js/view.js";
import { collapse } from "foliate-js/epubcfi.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bookmarkLabel, bookmarksOnPage, byPosition, firstCharRange, type BookmarkToggle } from "./bookmarks";
import { addBookmark, deleteBookmarks, listBookmarks, type Bookmark } from "./bookmarksRepo";

/**
 * The book's bookmarks, in reading order, and those on the page on screen. `toggle` marks the
 * page, or takes its marks away when it has some.
 */
export function useBookmarks(bookId: number, location: RelocateDetail | null, getView: () => View | null) {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const list = useRef<Bookmark[]>([]);
  const busy = useRef(false);

  const replace = useCallback((next: Bookmark[]) => {
    list.current = byPosition(next, (b) => b.cfi);
    setBookmarks(list.current);
  }, []);

  useEffect(() => {
    let cancelled = false;
    replace([]);
    listBookmarks(bookId)
      .then((rows) => {
        if (!cancelled) replace(rows);
      })
      .catch((err: unknown) => console.error("Bookmarks not loaded", err));
    return () => {
      cancelled = true;
    };
  }, [bookId, replace]);

  const cfi = location?.cfi ?? null;
  const onPage = useMemo(() => (cfi ? bookmarksOnPage(bookmarks, cfi) : []), [bookmarks, cfi]);

  /**
   * Marks the page, or takes away ONE mark on it: the one nearest the page's start (after a
   * change of layout a page can hold several). Null when there is no page to mark (yet), or a
   * toggle is running.
   */
  const toggle = useCallback(async (): Promise<BookmarkToggle | null> => {
    if (!location?.cfi || busy.current) return null;
    busy.current = true;
    try {
      // In reading order, so the first is the nearest to the page's start.
      const here = bookmarksOnPage(list.current, location.cfi);
      if (here.length) {
        const first = here[0];
        await deleteBookmarks([first.id]);
        replace(list.current.filter((b) => b.id !== first.id));
        return { kind: "removed", remaining: here.length - 1 };
      }
      // The page's first letter; the start of its range when there is none (no text).
      const view = getView();
      const index = location.section?.current;
      const first = location.range ? firstCharRange(location.range) : null;
      const cfi = view && index != null && first ? view.getCFI(index, first) : collapse(location.cfi);
      const saved = await addBookmark({
        book_id: bookId,
        cfi,
        label: bookmarkLabel(location.tocItem?.label, location.range?.toString() ?? ""),
      });
      replace([...list.current.filter((b) => b.id !== saved.id), saved]);
      return { kind: "added" };
    } finally {
      busy.current = false;
    }
  }, [bookId, location, getView, replace]);

  const remove = useCallback(
    async (bookmark: Bookmark) => {
      await deleteBookmarks([bookmark.id]);
      replace(list.current.filter((b) => b.id !== bookmark.id));
    },
    [replace],
  );

  return { bookmarks, onPage, toggle, remove };
}
