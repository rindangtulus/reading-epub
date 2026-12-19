import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { BookThumb } from "./BookThumb";
import type { BookSummary } from "./booksRepo";
import { secondaryButton } from "./buttons";
import { formatProgress, formatRelative } from "./listing";

/** Fixed row height: 60px thumbnail + 8px padding top and bottom. */
const ROW_HEIGHT = 76;

interface BookListViewProps {
  books: readonly BookSummary[];
  missing: ReadonlySet<number>;
  selectedId: number | null;
  onSelect(id: number): void;
  /** Double-click or Enter. (Enter opens Detail Buku once that exists.) */
  onOpen(book: BookSummary): void;
  onRelocate(book: BookSummary): void;
}

export interface BookListViewHandle {
  /** Focuses the list and selects the first book if nothing visible is selected. */
  focus(): void;
}

const rowId = (id: number) => `library-book-${id}`;

const dateTimeFormat = new Intl.DateTimeFormat("id", { dateStyle: "long", timeStyle: "short" });

/** Re-renders every minute so "5 menit lalu" stays true. */
function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/**
 * The List view: one row per book, virtualized so only the visible rows (plus a few) are in the
 * DOM. Keyboard: a listbox with aria-activedescendant, so focus stays on the list while rows
 * mount and unmount.
 */
export const BookListView = forwardRef<BookListViewHandle, BookListViewProps>(function BookListView(
  { books, missing, selectedId, onSelect, onOpen, onRelocate },
  ref,
) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const now = useNow();

  const virtualizer = useVirtualizer({
    count: books.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
    getItemKey: (i) => books[i].id,
  });

  const selectedIndex = selectedId == null ? -1 : books.findIndex((b) => b.id === selectedId);

  const selectIndex = useCallback(
    (index: number) => {
      if (!books.length) return;
      const i = Math.max(0, Math.min(books.length - 1, index));
      onSelect(books[i].id);
      virtualizer.scrollToIndex(i, { align: "auto" });
    },
    [books, onSelect, virtualizer],
  );

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        scrollRef.current?.focus();
        if (selectedIndex < 0) selectIndex(0);
        else virtualizer.scrollToIndex(selectedIndex, { align: "auto" });
      },
    }),
    [selectIndex, selectedIndex, virtualizer],
  );

  const activate = useCallback(
    (book: BookSummary) => (missing.has(book.id) ? onRelocate(book) : onOpen(book)),
    [missing, onOpen, onRelocate],
  );

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? ROW_HEIGHT) / ROW_HEIGHT) - 1);
    const moves: Record<string, number> = {
      ArrowDown: selectedIndex + 1,
      ArrowUp: selectedIndex < 0 ? 0 : selectedIndex - 1,
      PageDown: selectedIndex + page,
      PageUp: selectedIndex - page,
      Home: 0,
      End: books.length - 1,
    };
    if (e.key in moves) {
      e.preventDefault();
      selectIndex(moves[e.key]);
    } else if (e.key === "Enter" && selectedIndex >= 0) {
      e.preventDefault();
      activate(books[selectedIndex]);
    }
  };

  return (
    <div
      ref={scrollRef}
      role="listbox"
      aria-label="Daftar buku"
      tabIndex={0}
      aria-activedescendant={selectedIndex >= 0 ? rowId(books[selectedIndex].id) : undefined}
      onKeyDown={onKeyDown}
      className="group h-full overflow-y-auto outline-none"
    >
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => {
          const book = books[item.index];
          return (
            <BookRow
              key={item.key}
              book={book}
              top={item.start}
              setSize={books.length}
              position={item.index + 1}
              selected={book.id === selectedId}
              isMissing={missing.has(book.id)}
              lastRead={formatRelative(book.last_opened_at, now)}
              onSelect={onSelect}
              onActivate={activate}
              onRelocate={onRelocate}
            />
          );
        })}
      </div>
    </div>
  );
});

interface BookRowProps {
  book: BookSummary;
  top: number;
  setSize: number;
  position: number;
  selected: boolean;
  isMissing: boolean;
  lastRead: string;
  onSelect(id: number): void;
  onActivate(book: BookSummary): void;
  onRelocate(book: BookSummary): void;
}

const BookRow = memo(function BookRow({
  book,
  top,
  setSize,
  position,
  selected,
  isMissing,
  lastRead,
  onSelect,
  onActivate,
  onRelocate,
}: BookRowProps) {
  const progress = formatProgress(book.progress);
  return (
    <div
      id={rowId(book.id)}
      role="option"
      aria-selected={selected}
      aria-setsize={setSize}
      aria-posinset={position}
      onMouseDown={() => onSelect(book.id)}
      onDoubleClick={() => onActivate(book)}
      className={
        "absolute inset-x-0 flex cursor-default items-center gap-4 border-b border-line px-6 select-none " +
        (selected
          ? "bg-accent/12 group-focus-visible:shadow-[inset_3px_0_0_var(--color-accent)]"
          : "hover:bg-panel/70")
      }
      style={{ height: ROW_HEIGHT, transform: `translateY(${top}px)` }}
    >
      <BookThumb book={book} />

      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold" title={book.title}>
          {book.title}
        </p>
        {book.author && (
          <p className="truncate text-sm text-muted" title={book.author}>
            {book.author}
          </p>
        )}
        {isMissing && (
          <p className="truncate text-xs text-red-600" title={book.file_path}>
            File tidak ditemukan
          </p>
        )}
      </div>

      {isMissing && (
        <button
          type="button"
          tabIndex={-1}
          className={secondaryButton}
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={() => onRelocate(book)}
          title={`Pilih lokasi baru untuk ${book.file_path}`}
        >
          Cari ulang file
        </button>
      )}

      <div className="flex w-32 shrink-0 items-center gap-2" title={`Progres ${progress}`}>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-accent" style={{ width: progress }} />
        </div>
        <span className="w-9 text-right text-xs text-muted tabular-nums">{progress}</span>
      </div>

      <p
        className="hidden w-28 shrink-0 truncate text-right text-xs text-muted md:block"
        title={book.last_opened_at ? `Terakhir dibaca ${dateTimeFormat.format(new Date(book.last_opened_at))}` : undefined}
      >
        {lastRead}
      </p>
    </div>
  );
});
