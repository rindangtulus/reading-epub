import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { BookListViewHandle } from "./BookListView";
import { useCoverSrc } from "./BookThumb";
import type { BookSummary } from "./booksRepo";
import {
  CARD_PADDING,
  GRID_GAP_X,
  GRID_GAP_Y,
  GRID_PADDING_X,
  gridMetrics,
  isGridKey,
  moveInGrid,
  type GridMetrics,
} from "./gridLayout";
import { formatProgress } from "./listing";
import { ReadButton } from "./ReadButton";

interface BookGridViewProps {
  books: readonly BookSummary[];
  missing: ReadonlySet<number>;
  selectedId: number | null;
  onSelect(id: number): void;
  /** A click on the card or Enter: Detail Buku. */
  onDetail(book: BookSummary): void;
  /** The card's "Baca" pill or Ctrl/Cmd+Enter: straight to the Reader. */
  onOpen(book: BookSummary): void;
  /** Same entry points as onOpen when the file is missing ("Cari ulang"). */
  onRelocate(book: BookSummary): void;
}

const cardId = (id: number) => `library-book-${id}`;

/** Space above the first row, so a lifted card isn't cut off. */
const GRID_PADDING_TOP = 16;

/**
 * The Grid view (CLAUDE.md "Library" > "Grid"): cover cards in as many columns as fit,
 * virtualized per row. Keyboard: a listbox with aria-activedescendant like the List, with
 * arrows in four directions.
 */
export const BookGridView = forwardRef<BookListViewHandle, BookGridViewProps>(function BookGridView(
  { books, missing, selectedId, onSelect, onDetail, onOpen, onRelocate },
  ref,
) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  // Columns follow the scroll area's width (scrollbar excluded).
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const metrics = useMemo(() => gridMetrics(width), [width]);
  const { columns, rowHeight } = metrics;
  const rowCount = Math.ceil(books.length / columns);

  const virtualizer = useVirtualizer({
    count: width ? rowCount : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    paddingStart: GRID_PADDING_TOP,
    paddingEnd: GRID_PADDING_TOP,
    overscan: 3,
  });

  // Every row has the same height, which changes with the width: measure again.
  useLayoutEffect(() => virtualizer.measure(), [rowHeight, virtualizer]);

  const selectedIndex = selectedId == null ? -1 : books.findIndex((b) => b.id === selectedId);

  const reveal = useCallback(
    (index: number) => {
      const row = Math.floor(index / columns);
      // The first row: all the way up, padding included.
      if (row === 0) virtualizer.scrollToOffset(0);
      else virtualizer.scrollToIndex(row, { align: "auto" });
    },
    [virtualizer, columns],
  );

  // The first layout (e.g. coming from the List), and a new number of columns, which moves the
  // selected book to another row: keep it in view.
  const shownColumns = useRef<number | null>(null);
  useEffect(() => {
    if (!width || shownColumns.current === columns) return;
    shownColumns.current = columns;
    if (selectedIndex >= 0) reveal(selectedIndex);
  }, [width, columns, selectedIndex, reveal]);

  const selectIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= books.length) return;
      onSelect(books[index].id);
      reveal(index);
    },
    [books, onSelect, reveal],
  );

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        scrollRef.current?.focus();
        if (selectedIndex < 0) selectIndex(0);
        else reveal(selectedIndex);
      },
    }),
    [selectIndex, selectedIndex, reveal],
  );

  const activate = useCallback(
    (book: BookSummary) => (missing.has(book.id) ? onRelocate(book) : onOpen(book)),
    [missing, onOpen, onRelocate],
  );

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" && selectedIndex >= 0 && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      const book = books[selectedIndex];
      if (e.ctrlKey || e.metaKey) activate(book);
      else onDetail(book);
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey || !isGridKey(e.key)) return;
    e.preventDefault();
    const pageRows = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? rowHeight) / rowHeight) - 1);
    selectIndex(moveInGrid(selectedIndex, e.key, columns, books.length, pageRows));
  };

  return (
    <div
      ref={scrollRef}
      role="listbox"
      aria-label="Grid buku"
      aria-orientation="horizontal"
      tabIndex={0}
      aria-activedescendant={selectedIndex >= 0 ? cardId(books[selectedIndex].id) : undefined}
      onKeyDown={onKeyDown}
      className="group h-full overflow-y-auto outline-none"
    >
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((row) => {
          const start = row.index * columns;
          return (
            <div
              key={row.key}
              className="absolute inset-x-0 flex"
              style={{
                top: 0,
                height: rowHeight - GRID_GAP_Y,
                transform: `translateY(${row.start}px)`,
                gap: GRID_GAP_X,
                paddingInline: GRID_PADDING_X,
              }}
            >
              {books.slice(start, start + columns).map((book, i) => (
                <BookCard
                  key={book.id}
                  book={book}
                  metrics={metrics}
                  setSize={books.length}
                  position={start + i + 1}
                  selected={book.id === selectedId}
                  isMissing={missing.has(book.id)}
                  onSelect={onSelect}
                  onActivate={activate}
                  onDetail={onDetail}
                />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
});

interface BookCardProps {
  book: BookSummary;
  metrics: GridMetrics;
  setSize: number;
  position: number;
  selected: boolean;
  isMissing: boolean;
  onSelect(id: number): void;
  onActivate(book: BookSummary): void;
  onDetail(book: BookSummary): void;
}

const BookCard = memo(function BookCard({
  book,
  metrics,
  setSize,
  position,
  selected,
  isMissing,
  onSelect,
  onActivate,
  onDetail,
}: BookCardProps) {
  return (
    <div
      id={cardId(book.id)}
      role="option"
      aria-selected={selected}
      aria-setsize={setSize}
      aria-posinset={position}
      aria-label={book.author ? `${book.title}, ${book.author}` : book.title}
      onMouseDown={() => onSelect(book.id)}
      onClick={() => onDetail(book)}
      className={
        "group/card flex shrink-0 cursor-pointer flex-col rounded-lg select-none " +
        "transition-transform duration-150 ease-out hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0 " +
        (selected ? "bg-accent/12 group-focus-visible:shadow-[inset_0_0_0_2px_var(--color-accent)]" : "hover:bg-panel/70")
      }
      style={{ width: metrics.cardWidth, padding: CARD_PADDING }}
    >
      <div className="relative" style={{ width: metrics.coverWidth, height: metrics.coverHeight }}>
        <GridCover book={book} dim={isMissing} />
        {isMissing && (
          <span
            className="absolute top-1.5 left-1.5 rounded bg-app/95 px-1.5 py-0.5 text-caption font-medium text-red-600 shadow-sm"
            title={book.file_path}
          >
            File tidak ditemukan
          </span>
        )}
        <ReadButton
          book={book}
          isMissing={isMissing}
          visible={selected}
          variant="pill"
          onSelect={onSelect}
          onActivate={onActivate}
        />
      </div>

      {/* Room for a 2-line title and the author: the author follows a 1-line title directly. */}
      <div className="mt-2 h-[58px]">
        <p className="line-clamp-2 text-body leading-5 font-medium break-words" title={book.title}>
          {book.title}
        </p>
        {book.author && (
          <p className="truncate text-caption leading-[18px] text-muted" title={book.author}>
            {book.author}
          </p>
        )}
      </div>
      <GridProgress progress={book.progress} />
    </div>
  );
});

/** The cover, or a box in the book's spine color with its title and author. */
function GridCover({ book, dim }: { book: BookSummary; dim: boolean }) {
  const src = useCoverSrc(book.cover_file);
  const look =
    "h-full w-full rounded-sm shadow-md transition-shadow duration-150 group-hover/card:shadow-xl " +
    (dim ? "opacity-45 grayscale-[60%]" : "");
  if (src) {
    return <img data-book-thumb={book.id} src={src} alt="" loading="lazy" draggable={false} className={`object-cover ${look}`} />;
  }
  return (
    <div
      aria-hidden
      data-book-thumb={book.id}
      className={`flex flex-col items-center justify-center gap-2 overflow-hidden px-3 text-center ${look}`}
      style={{ background: book.spine_color, color: book.spine_text_color }}
    >
      <span className="line-clamp-5 text-body leading-5 font-semibold break-words">{book.title}</span>
      {book.author && <span className="line-clamp-2 text-caption leading-4 opacity-85">{book.author}</span>}
    </div>
  );
}

/** A thin bar without a number (the percentage is its tooltip); "✓ Selesai" once finished; nothing at 0%. */
function GridProgress({ progress }: { progress: number }) {
  const p = Math.min(1, Math.max(0, progress || 0));
  if (p >= 1) {
    return <p className="mt-1 h-3 text-caption leading-3 font-medium text-muted">✓ Selesai</p>;
  }
  if (p <= 0) return <div className="mt-1 h-3" aria-hidden />;
  const label = formatProgress(p);
  return (
    <div className="mt-1 flex h-3 items-center" title={`Progres ${label}`} aria-label={`Progres ${label}`} role="img">
      <div className="h-1 w-full overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-accent" style={{ width: label }} />
      </div>
    </div>
  );
}
