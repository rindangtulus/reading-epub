import { useRef } from "react";
import { IconBookmark, IconTrash } from "../../lib/icons";
import type { Bookmark } from "./bookmarksRepo";
import { isMacPlatform } from "./shortcutGuide";
import { useFocusAfterRemove } from "./useFocusAfterRemove";

interface BookmarkListProps {
  /** In reading order. */
  bookmarks: readonly Bookmark[];
  /** Bookmarks on the page on screen: marked in the list. */
  onPage: readonly Bookmark[];
  onGo(bookmark: Bookmark): void;
  onDelete(bookmark: Bookmark): Promise<void>;
}

/** The "Bookmark" tab of the Reader's sidebar: marked pages in reading order. */
export function BookmarkList({ bookmarks, onPage, onGo, onDelete }: BookmarkListProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const focusAfterRemove = useFocusAfterRemove(listRef);
  const mod = isMacPlatform() ? "⌘" : "Ctrl";

  if (!bookmarks.length) {
    return (
      <p className="px-4 py-3 text-body text-muted">
        Belum ada bookmark. Tekan {mod}+B atau tombol pita di atas untuk menandai halaman ini.
      </p>
    );
  }
  return (
    <ul ref={listRef} className="m-0 list-none px-2 py-2">
      {bookmarks.map((b) => {
        const here = onPage.includes(b);
        return (
          <li key={b.id} data-list-item className="flex items-start gap-1 rounded-md hover:bg-line/40">
            <button
              type="button"
              data-list-main
              onClick={() => onGo(b)}
              aria-current={here ? "location" : undefined}
              className="flex min-w-0 flex-1 gap-2 rounded-md px-2 py-2 text-left focus-visible:outline-2 focus-visible:outline-accent"
            >
              <IconBookmark
                width={16}
                height={16}
                filled={here}
                className={`mt-0.5 shrink-0 ${here ? "text-accent" : "text-muted"}`}
              />
              <span className={`line-clamp-2 min-w-0 text-body ${here ? "font-medium text-ink" : "text-ink"}`}>
                {b.label}
                {here && <span className="sr-only"> (halaman ini)</span>}
              </span>
            </button>
            <button
              type="button"
              onClick={(e) => focusAfterRemove(e.currentTarget, () => onDelete(b))}
              aria-label={`Hapus bookmark: ${b.label}`}
              title="Hapus bookmark"
              className="mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-line/60 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <IconTrash width={15} height={15} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
