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
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useHoverPauseWhileScrolling } from "../../lib/useHoverPauseWhileScrolling";
import type { BookListViewHandle } from "./BookListView";
import { useCoverSrc } from "./BookThumb";
import type { BookSummary } from "./booksRepo";
import { useSpineStyle, type SpineStyle } from "./librarySettings";
import { formatProgress } from "./listing";
import {
  isShelfKey,
  layoutShelves,
  moveOnShelf,
  PLANK_BOTTOM,
  PLANK_HEIGHT,
  PLANK_TOP,
  RIBBON,
  SHELF_HEIGHT,
  SHELF_PADDING_X,
  SHELF_TOP_SPACE,
  SPINE_MAX_HEIGHT,
  spineHeight,
  spineWidth,
  type ShelfLayout,
  WOOD_DARK,
  WOOD_LIGHT,
} from "./shelfLayout";

interface BookShelfViewProps {
  books: readonly BookSummary[];
  missing: ReadonlySet<number>;
  selectedId: number | null;
  onSelect(id: number): void;
  /** A click on a spine or Enter: Detail Buku. */
  onDetail(book: BookSummary): void;
  /** Ctrl/Cmd+Enter: straight to the Reader (there is no "Baca" button on a spine). */
  onOpen(book: BookSummary): void;
  /** Same entry point as onOpen when the file is missing ("Cari ulang"). */
  onRelocate(book: BookSummary): void;
}

const spineId = (id: number) => `library-book-${id}`;

/** Above the first shelf (room for a tooltip over its tallest spine), and below the last one, px. */
const SHELVES_PADDING_TOP = 72;
const SHELVES_PADDING_BOTTOM = 24;

/** Dark wood with a faint grain, the same in every theme. */
const WOOD: CSSProperties = {
  backgroundColor: WOOD_DARK,
  backgroundImage: [
    "repeating-linear-gradient(90deg, rgba(255,255,255,0.018) 0 2px, transparent 2px 9px, rgba(0,0,0,0.05) 9px 10px, transparent 10px 23px)",
    `linear-gradient(180deg, ${WOOD_DARK}, ${WOOD_LIGHT} 50%, ${WOOD_DARK})`,
  ].join(", "),
};

/** Light text: white bands and edge; dark text: dark ones. */
const tint = (textColor: string, alpha: number) =>
  textColor.toUpperCase() === "#FFFFFF" ? `rgba(255,255,255,${alpha})` : `rgba(26,26,26,${alpha})`;

const PLANK: CSSProperties = {
  height: PLANK_HEIGHT,
  backgroundImage: `linear-gradient(180deg, ${PLANK_TOP}, ${PLANK_BOTTOM})`,
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.12), 0 8px 12px -2px rgba(0,0,0,0.55)",
};

/**
 * The Shelf view (CLAUDE.md "Library" > "Shelf"): book spines standing on dark wooden shelves,
 * flowing to the next shelf as the window allows; virtualized per shelf. Keyboard: a listbox
 * with aria-activedescendant like the List; left/right between books, up/down between shelves.
 */
export const BookShelfView = forwardRef<BookListViewHandle, BookShelfViewProps>(function BookShelfView(
  { books, missing, selectedId, onSelect, onDetail, onOpen, onRelocate },
  ref,
) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  useHoverPauseWhileScrolling(scrollRef, contentRef);
  const [width, setWidth] = useState(0);
  const [style] = useSpineStyle();
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const widths = useMemo(() => books.map((b) => spineWidth(b.length_estimate, b.file_size)), [books]);
  const layout = useMemo(() => layoutShelves(widths, width), [widths, width]);

  const virtualizer = useVirtualizer({
    count: width ? layout.shelves.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => SHELF_HEIGHT,
    paddingStart: SHELVES_PADDING_TOP,
    paddingEnd: SHELVES_PADDING_BOTTOM,
    overscan: 2,
  });

  const selectedIndex = selectedId == null ? -1 : books.findIndex((b) => b.id === selectedId);

  const reveal = useCallback(
    (index: number) => {
      const shelf = layout.shelfOf[index] ?? 0;
      if (shelf === 0) virtualizer.scrollToOffset(0);
      else virtualizer.scrollToIndex(shelf, { align: "auto" });
    },
    [virtualizer, layout],
  );

  // The first layout (e.g. coming from another view), and a new width, which moves books to
  // other shelves: keep the selected one in view.
  const shownWidth = useRef<number | null>(null);
  useEffect(() => {
    if (!width || shownWidth.current === width) return;
    shownWidth.current = width;
    if (selectedIndex >= 0) reveal(selectedIndex);
  }, [width, selectedIndex, reveal]);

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
    if (e.altKey || e.ctrlKey || e.metaKey || !isShelfKey(e.key)) return;
    e.preventDefault();
    setHoveredId(null);
    const pageShelves = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? SHELF_HEIGHT) / SHELF_HEIGHT) - 1);
    selectIndex(moveOnShelf(selectedIndex, e.key, layout, widths, pageShelves));
  };

  // The tooltip: the hovered spine, else the selected one while the shelf has keyboard focus.
  const tipIndex =
    hoveredId != null ? books.findIndex((b) => b.id === hoveredId) : focused ? selectedIndex : -1;

  return (
    <div
      ref={scrollRef}
      role="listbox"
      aria-label="Rak buku"
      aria-orientation="horizontal"
      tabIndex={0}
      aria-activedescendant={selectedIndex >= 0 ? spineId(books[selectedIndex].id) : undefined}
      onKeyDown={onKeyDown}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onMouseLeave={() => setHoveredId(null)}
      className="group h-full overflow-y-auto outline-none"
      style={WOOD}
    >
      <div ref={contentRef} className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((row) => {
          const { start, end } = layout.shelves[row.index];
          return (
            <ShelfRow
              key={row.key}
              top={row.start}
              start={start}
              end={end}
              books={books}
              layout={layout}
              widths={widths}
              style={style}
              // Only the shelf holding the selection re-renders when it changes.
              selectedId={selectedIndex >= start && selectedIndex < end ? selectedId : null}
              missing={missing}
              onSelect={onSelect}
              onDetail={onDetail}
              onHover={setHoveredId}
            />
          );
        })}

        {tipIndex >= 0 && virtualizer.getVirtualItems().some((r) => r.index === layout.shelfOf[tipIndex]) && (
          <SpineTooltip
            book={books[tipIndex]}
            isMissing={missing.has(books[tipIndex].id)}
            center={SHELF_PADDING_X + layout.x[tipIndex] + widths[tipIndex] / 2}
            top={
              SHELVES_PADDING_TOP +
              layout.shelfOf[tipIndex] * SHELF_HEIGHT +
              SHELF_TOP_SPACE +
              SPINE_MAX_HEIGHT -
              spineHeight(books[tipIndex].id) -
              8
            }
            width={width}
          />
        )}
      </div>
    </div>
  );
});

interface ShelfRowProps {
  top: number;
  start: number;
  end: number;
  books: readonly BookSummary[];
  layout: ShelfLayout;
  widths: readonly number[];
  style: SpineStyle;
  selectedId: number | null;
  missing: ReadonlySet<number>;
  onSelect(id: number): void;
  onDetail(book: BookSummary): void;
  onHover(id: number | null): void;
}

/** One shelf: its spines and the plank. Memoized, so scrolling only renders shelves coming in. */
const ShelfRow = memo(function ShelfRow({
  top,
  start,
  end,
  books,
  layout,
  widths,
  style,
  selectedId,
  missing,
  onSelect,
  onDetail,
  onHover,
}: ShelfRowProps) {
  return (
    <div
      className="absolute inset-x-0"
      style={{ top: 0, height: SHELF_HEIGHT, transform: `translateY(${top}px)`, contain: "layout paint" }}
    >
      {/* Spines stand on the plank, so they are aligned to the bottom of their area. */}
      <div
        className="absolute"
        style={{ left: SHELF_PADDING_X, right: SHELF_PADDING_X, top: SHELF_TOP_SPACE, height: SPINE_MAX_HEIGHT }}
      >
        {books.slice(start, end).map((book, i) => (
          <Spine
            key={book.id}
            book={book}
            x={layout.x[start + i]}
            width={widths[start + i]}
            height={spineHeight(book.id)}
            style={style}
            setSize={books.length}
            position={start + i + 1}
            selected={book.id === selectedId}
            isMissing={missing.has(book.id)}
            onSelect={onSelect}
            onDetail={onDetail}
            onHover={onHover}
          />
        ))}
      </div>
      <div
        className="absolute"
        style={{ ...PLANK, left: SHELF_PADDING_X / 2, right: SHELF_PADDING_X / 2, top: SHELF_TOP_SPACE + SPINE_MAX_HEIGHT }}
      />
    </div>
  );
});

interface SpineProps {
  book: BookSummary;
  x: number;
  width: number;
  height: number;
  style: SpineStyle;
  setSize: number;
  position: number;
  selected: boolean;
  isMissing: boolean;
  onSelect(id: number): void;
  onDetail(book: BookSummary): void;
  onHover(id: number | null): void;
}

const Spine = memo(function Spine({
  book,
  x,
  width,
  height,
  style,
  setSize,
  position,
  selected,
  isMissing,
  onSelect,
  onDetail,
  onHover,
}: SpineProps) {
  const cover = useCoverSrc(style === "cover" ? book.cover_file : null);
  const reading = book.progress > 0 && book.progress < 1;
  // On a cover slice the text is white over a dark gradient; on a plain color it's the color
  // chosen for contrast when the book was imported.
  const textColor = cover ? "#FFFFFF" : book.spine_text_color;
  return (
    <div
      id={spineId(book.id)}
      role="option"
      aria-selected={selected}
      aria-setsize={setSize}
      aria-posinset={position}
      aria-label={book.author ? `${book.title}, ${book.author}` : book.title}
      onMouseDown={() => onSelect(book.id)}
      onClick={() => onDetail(book)}
      onMouseEnter={() => onHover(book.id)}
      className={
        "group/spine absolute bottom-0 cursor-pointer select-none " +
        "transition-transform duration-150 ease-out hover:-translate-y-2 motion-reduce:transition-none motion-reduce:hover:translate-y-0 " +
        (selected ? "-translate-y-2 motion-reduce:translate-y-0" : "")
      }
      style={{ left: x, width, height }}
    >
      {reading && (
        <span
          aria-hidden
          className="absolute -top-3 h-5 w-2"
          style={{
            right: Math.max(4, Math.round(width / 5)),
            background: RIBBON,
            clipPath: "polygon(0 0, 50% 28%, 100% 0, 100% 100%, 0 100%)",
            boxShadow: "0 0 0 1px rgba(0,0,0,0.25)",
          }}
        />
      )}
      <div
        data-book-thumb={book.id}
        className={
          "relative flex h-full w-full flex-col items-center overflow-hidden rounded-[2px] " +
          (selected ? "outline-2 outline-offset-1 outline-accent " : "") +
          (isMissing ? "opacity-40" : "")
        }
        style={{
          background: cover ? "#000" : book.spine_color,
          color: textColor,
          // Rounded spine: a light left edge and a dark right one. Solid borders and fills only:
          // with hundreds of spines on screen, gradients and shadows made scrolling stutter.
          borderLeft: "1px solid rgba(255,255,255,0.16)",
          borderRight: "3px solid rgba(0,0,0,0.32)",
        }}
      >
        {/* A cover slice, darkened (over the black spine) so the white text reads. */}
        {cover && (
          <img
            src={cover}
            alt=""
            loading="lazy"
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover opacity-45"
          />
        )}
        {/* Hardcover bands: two thin lines at the top and the bottom (double borders, one element). */}
        <span
          aria-hidden
          className="absolute inset-x-0 top-2 bottom-2"
          style={{ borderTop: `4px double ${tint(textColor, 0.4)}`, borderBottom: `4px double ${tint(textColor, 0.4)}` }}
        />

        <span
          className="relative mt-4 min-h-0 flex-1 overflow-hidden font-semibold text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]"
          style={{ fontSize: width >= 44 ? 14 : 12, lineHeight: 1.15 }}
        >
          {book.title}
        </span>
        {book.author && (
          <span
            className="relative mt-2 mb-4 max-h-[38%] shrink-0 overflow-hidden text-ellipsis whitespace-nowrap opacity-85 [writing-mode:vertical-rl]"
            style={{ fontSize: 10, lineHeight: 1.15 }}
          >
            {book.author}
          </span>
        )}
        {!book.author && <span className="mb-4" />}
      </div>
    </div>
  );
});

const TOOLTIP_WIDTH = 240;

/** Title, author and progress above a spine (spines cut their text short). */
function SpineTooltip({
  book,
  isMissing,
  center,
  top,
  width,
}: {
  book: BookSummary;
  isMissing: boolean;
  center: number;
  top: number;
  width: number;
}) {
  const p = Math.min(1, Math.max(0, book.progress || 0));
  const status = isMissing ? "File tidak ditemukan" : p >= 1 ? "✓ Selesai" : p > 0 ? `Progres ${formatProgress(p)}` : null;
  const left = Math.max(8, Math.min(width - TOOLTIP_WIDTH - 8, center - TOOLTIP_WIDTH / 2));
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute z-10 flex justify-center"
      style={{ left, top, width: TOOLTIP_WIDTH, transform: "translateY(-100%)" }}
    >
      <div className="max-w-full rounded-md border border-line bg-app px-3 py-2 text-center shadow-lg">
        <p className="line-clamp-2 text-body leading-5 font-medium break-words">{book.title}</p>
        {book.author && <p className="truncate text-caption text-muted">{book.author}</p>}
        {status && <p className={`text-caption ${isMissing ? "text-red-600" : "text-muted"}`}>{status}</p>}
      </div>
    </div>
  );
}
