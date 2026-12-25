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
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useVirtualizer } from "@tanstack/react-virtual";
import spineHead1 from "../../assets/shelf/spine-head-1.png";
import spineHead2 from "../../assets/shelf/spine-head-2.png";
import spineShading from "../../assets/shelf/spine-shading.png";
import spineTail1 from "../../assets/shelf/spine-tail-1.png";
import spineTail2 from "../../assets/shelf/spine-tail-2.png";
import { useHoverPauseWhileScrolling } from "../../lib/useHoverPauseWhileScrolling";
import type { BookListViewHandle } from "./BookListView";
import { useCoverSrc } from "./BookThumb";
import type { BookSummary } from "./booksRepo";
import { useSpineStyle, type SpineStyle } from "./librarySettings";
import { formatProgress } from "./listing";
import { displayWithGap, dropTargetAt, moveDropTarget, plainDisplay, type ShelfDisplay } from "./shelfDrag";
import {
  bayLeft,
  COVER_OPACITY,
  LETTERING,
  isShelfKey,
  moveOnShelf,
  PLANK_BOTTOM,
  PLANK_HEIGHT,
  PLANK_TOP,
  POST_SPACE,
  POST_WIDTH,
  RIBBON,
  SHELF_MARK,
  SHELF_HEIGHT,
  SHELF_PADDING_X,
  SHELF_TOP_SPACE,
  SPINE_MAX_HEIGHT,
  spineHeight,
  spineRibs,
  spineWidth,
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
  /**
   * Books can be arranged ("Urutan rak", no search): `books` is then the whole Library in shelf
   * order. Dropping book `id` before the `target`-th of the other books calls onArrange.
   */
  arrangeable?: boolean;
  onArrange?(id: number, target: number): void;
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

/**
 * A leather-bound spine (CLAUDE.md "Shelf" > Punggung buku): solid fills and borders plus a few
 * small shared images. With hundreds of spines on screen, gradients and shadows per spine made
 * scrolling stutter.
 */
const SPINE_RADIUS = "3px 3px 2px 2px / 5px 5px 2px 2px";
/** Height of the head/tail decor (gold tooling and one or two raised bands), px. */
const DECOR_HEIGHT = [0, 22, 32];
const DECOR_HEAD = ["", spineHead1, spineHead2];
const DECOR_TAIL = ["", spineTail1, spineTail2];
/**
 * The round of the spine, its tooling and its bands: shared images on one element (fewer
 * elements per spine, and no gradient), by the number of bands at the head and at the tail.
 */
const decorStyle = (head: number, tail: number): CSSProperties => ({
  backgroundImage: `url(${DECOR_HEAD[head]}), url(${DECOR_TAIL[tail]}), url(${spineShading})`,
  backgroundSize: `100% ${DECOR_HEIGHT[head]}px, 100% ${DECOR_HEIGHT[tail]}px, 100% 100%`,
  backgroundPosition: "top, bottom, 0 0",
  backgroundRepeat: "no-repeat",
});
/** Decor and lettering-area styles by bands at the head and the tail ("12": one, then two). */
const DECOR: Record<string, CSSProperties> = {};
const LETTERING_AT: Record<string, CSSProperties> = {};
for (const head of [1, 2]) {
  for (const tail of [1, 2]) {
    DECOR[`${head}${tail}`] = decorStyle(head, tail);
    LETTERING_AT[`${head}${tail}`] = { marginTop: DECOR_HEIGHT[head], marginBottom: DECOR_HEIGHT[tail] };
  }
}

const PLANK: CSSProperties = {
  height: PLANK_HEIGHT,
  backgroundImage: `linear-gradient(180deg, ${PLANK_TOP}, ${PLANK_BOTTOM})`,
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.12), 0 8px 12px -2px rgba(0,0,0,0.55)",
};

/** The dragged book leans a little (CLAUDE.md "Shelf" > Drag). */
const TILT = "rotate(4deg)";

const count = new Intl.NumberFormat("id");

/** Auto-scroll while dragging: how close to the top/bottom edge it starts, and its top speed. */
const AUTO_SCROLL_EDGE = 72;
const AUTO_SCROLL_MAX_SPEED = 24;

/** A book being moved: by the pointer (it follows it) or the keyboard (it stands in the gap). */
interface Drag {
  index: number;
  target: number;
  mode: "pointer" | "keyboard";
}

/** Where the gap is, for announcements: "rak 2, posisi 5 dari 1.053". */
function placeText(display: ShelfDisplay, target: number): string {
  const { layout, gapSlot } = display;
  const shelf = layout.shelfOf[gapSlot];
  const onShelf = gapSlot - layout.shelves[shelf].start + 1;
  return `rak ${count.format(shelf + 1)}, posisi ${count.format(onShelf)} di rak itu, urutan ${count.format(target + 1)} dari ${count.format(display.slots.length)}`;
}

const KEYBOARD_HELP =
  "Urutan rak: tekan Spasi untuk mengangkat buku terpilih, panah untuk memindahnya, Spasi atau Enter untuk melepas, Esc untuk batal.";

/** One draggable for the whole shelf: spines pass their pointer-down to it (see onPointerDown). */
const DRAG_ID = "shelf-book";

interface DragSource {
  start(node: HTMLElement, event: ReactPointerEvent): void;
}

/**
 * dnd-kit's draggable, once for all spines (a hook per spine would re-render hundreds of them
 * when a drag starts and ends). A pressed spine becomes its node, so the overlay starts there.
 */
function PointerDragSource({ sourceRef }: { sourceRef: MutableRefObject<DragSource | null> }) {
  const { listeners, setNodeRef } = useDraggable({ id: DRAG_ID });
  useLayoutEffect(() => {
    sourceRef.current = {
      start(node, event) {
        setNodeRef(node);
        listeners?.onPointerDown?.(event);
      },
    };
  });
  return null;
}

/**
 * The Shelf view (CLAUDE.md "Library" > "Shelf"): book spines standing on dark wooden shelves,
 * flowing to the next shelf as the window allows; virtualized per shelf. Keyboard: a listbox
 * with aria-activedescendant like the List; left/right between books, up/down between shelves.
 * With "Urutan rak", books are arranged by dragging them (pointer) or lifting them with Space.
 */
export const BookShelfView = forwardRef<BookListViewHandle, BookShelfViewProps>(function BookShelfView(
  { books, missing, selectedId, onSelect, onDetail, onOpen, onRelocate, arrangeable = false, onArrange },
  ref,
) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  useHoverPauseWhileScrolling(scrollRef, contentRef);
  const [width, setWidth] = useState(0);
  const [style] = useSpineStyle();
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const widths = useMemo(() => books.map((b) => spineWidth(b.length_estimate, b.file_size)), [books]);
  const dragIndex = drag?.index ?? -1;
  const dragTarget = drag?.target ?? -1;
  // While a book is moved, the shelves show a gap at its drop target; the others make room.
  const display = useMemo(
    () => (dragIndex >= 0 ? displayWithGap(widths, dragIndex, dragTarget, width) : plainDisplay(widths, width)),
    [widths, width, dragIndex, dragTarget],
  );
  const { layout } = display;

  const virtualizer = useVirtualizer({
    count: width ? layout.shelves.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => SHELF_HEIGHT,
    paddingStart: SHELVES_PADDING_TOP,
    paddingEnd: SHELVES_PADDING_BOTTOM,
    overscan: 2,
  });

  const selectedIndex = selectedId == null ? -1 : books.findIndex((b) => b.id === selectedId);
  /** A book's slot on the shelves; the moved one stands in the gap. */
  const slotOfBook = useCallback(
    (index: number) => (index === dragIndex ? display.gapSlot : (display.slotOf[index] ?? -1)),
    [display, dragIndex],
  );

  const revealSlot = useCallback(
    (slot: number) => {
      const shelf = layout.shelfOf[slot] ?? 0;
      if (shelf === 0) virtualizer.scrollToOffset(0);
      else virtualizer.scrollToIndex(shelf, { align: "auto" });
    },
    [virtualizer, layout],
  );
  const reveal = useCallback((index: number) => revealSlot(slotOfBook(index)), [revealSlot, slotOfBook]);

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

  // ---- Moving books -------------------------------------------------------------------------

  // Latest values for event handlers that live through a drag.
  const live = useRef({ books, widths, width, display, drag, onArrange });
  live.current = { books, widths, width, display, drag, onArrange };

  /** "rak 2, posisi 5 …" of a drop target. */
  const placeOf = (d: Drag) => {
    const { widths: w, width: shelfWidth } = live.current;
    return placeText(displayWithGap(w, d.index, d.target, shelfWidth), d.target);
  };

  // A new list (another sort, search, import …) or arranging turned off: drop the move.
  useEffect(() => {
    if (live.current.drag) setDrag(null);
  }, [books, arrangeable]);

  const finish = (d: Drag, drop: boolean) => {
    const { books: list, onArrange: arrange } = live.current;
    const book = list[d.index];
    setDrag(null);
    if (!book) return;
    if (drop) {
      setAnnouncement(`Dilepas: ${book.title}, ${placeOf(d)}.`);
      arrange?.(book.id, d.target);
    } else {
      setAnnouncement(`Dibatalkan. ${book.title} kembali ke tempat semula.`);
    }
  };

  // Keyboard: Space lifts the selected book, arrows move it, Space/Enter drops it, Esc cancels.
  const pageShelves = () =>
    Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? SHELF_HEIGHT) / SHELF_HEIGHT) - 1);

  useEffect(() => {
    if (drag?.mode === "keyboard") revealSlot(display.gapSlot);
  }, [drag, display, revealSlot]);

  // Pointer: the drop target follows the pointer, worked out from its coordinates and the pure
  // layout (not from mounted elements), so a shelf that isn't rendered yet still works. Near the
  // top or bottom edge the shelves scroll (faster closer to the edge), and the target is checked
  // again as they move under a still pointer. (Our own loop: dnd-kit's auto-scroll looks for the
  // scroll container from the pressed spine, which leaves the DOM when the drag starts.)
  const pointer = useRef({ x: 0, y: 0 });
  const pressedIndex = useRef(-1);
  const dragSource = useRef<DragSource | null>(null);

  const targetUnderPointer = useCallback((): number | null => {
    const { drag: d, display: shown } = live.current;
    const el = scrollRef.current;
    if (!d || !el) return null;
    const rect = el.getBoundingClientRect();
    const y = pointer.current.y - rect.top + el.scrollTop - SHELVES_PADDING_TOP;
    const shelf = Math.floor(y / SHELF_HEIGHT);
    const x = pointer.current.x - rect.left - SHELF_PADDING_X;
    return dropTargetAt(shown, shelf, x, d.target);
  }, []);

  const pointerDragging = drag?.mode === "pointer";
  useEffect(() => {
    if (!pointerDragging) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const target = targetUnderPointer();
      if (target != null) setDrag((d) => (d && d.target !== target ? { ...d, target } : d));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onMove = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
      schedule();
    };
    let scrollFrame = 0;
    const autoScroll = () => {
      const rect = scroller.getBoundingClientRect();
      const edge = Math.min(AUTO_SCROLL_EDGE, rect.height / 4);
      const { y } = pointer.current;
      const depth = y < rect.top + edge ? y - (rect.top + edge) : y > rect.bottom - edge ? y - (rect.bottom - edge) : 0;
      if (depth) {
        const speed = Math.min(1, Math.abs(depth) / edge) * AUTO_SCROLL_MAX_SPEED;
        scroller.scrollTop += Math.sign(depth) * Math.max(2, Math.round(speed));
      }
      scrollFrame = requestAnimationFrame(autoScroll);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    scroller.addEventListener("scroll", schedule, { passive: true });
    schedule();
    scrollFrame = requestAnimationFrame(autoScroll);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(scrollFrame);
      window.removeEventListener("pointermove", onMove);
      scroller.removeEventListener("scroll", schedule);
    };
  }, [pointerDragging, targetUnderPointer]);

  const onContentPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!arrangeable || drag) return;
    const spine = (e.target as Element).closest<HTMLElement>("[data-book-index]");
    if (!spine) return;
    pressedIndex.current = Number(spine.dataset.bookIndex);
    pointer.current = { x: e.clientX, y: e.clientY };
    dragSource.current?.start(spine, e);
  };

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const onDragStart = (_: DragStartEvent) => {
    const index = pressedIndex.current;
    const book = books[index];
    if (!book) return;
    setHoveredId(null);
    onSelect(book.id);
    setDrag({ index, target: index, mode: "pointer" });
  };
  const onDragEnd = (_: DragEndEvent) => {
    const d = live.current.drag;
    if (d?.mode !== "pointer") return;
    finish({ ...d, target: targetUnderPointer() ?? d.target }, true);
  };
  const onDragCancel = () => {
    const d = live.current.drag;
    if (d?.mode === "pointer") finish(d, false);
  };

  const announcements: Announcements = {
    onDragStart: () => {
      const book = live.current.books[pressedIndex.current];
      return book ? `Diangkat: ${book.title}. Geser untuk memindah, lepas untuk menyimpan, Esc untuk batal.` : undefined;
    },
    onDragOver: () => undefined,
    onDragEnd: () => undefined,
    onDragCancel: () => undefined,
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const mods = e.altKey || e.ctrlKey || e.metaKey;
    if (drag?.mode === "keyboard") {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        finish(drag, false);
      } else if ((e.key === " " || e.key === "Enter") && !mods) {
        e.preventDefault();
        finish(drag, true);
      } else if (!mods && isShelfKey(e.key)) {
        e.preventDefault();
        const target = moveDropTarget(display, drag.target, e.key, pageShelves());
        if (target !== drag.target) {
          const next = { ...drag, target };
          setDrag(next);
          setAnnouncement(`${books[drag.index].title}: ${placeOf(next)}.`);
        }
      }
      return;
    }
    if (drag) return;
    if (e.key === " " && arrangeable && selectedIndex >= 0 && !mods && !e.shiftKey) {
      e.preventDefault();
      setHoveredId(null);
      const d: Drag = { index: selectedIndex, target: selectedIndex, mode: "keyboard" };
      setDrag(d);
      setAnnouncement(
        `Diangkat: ${books[selectedIndex].title}, ${placeOf(d)}. Panah untuk memindah, Spasi untuk melepas, Esc untuk batal.`,
      );
      return;
    }
    if (e.key === "Enter" && selectedIndex >= 0 && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      const book = books[selectedIndex];
      if (e.ctrlKey || e.metaKey) activate(book);
      else onDetail(book);
      return;
    }
    if (mods || !isShelfKey(e.key)) return;
    e.preventDefault();
    setHoveredId(null);
    selectIndex(moveOnShelf(selectedIndex, e.key, layout, widths, pageShelves()));
  };

  // The tooltip: the book lifted with the keyboard, else the hovered spine, else the selected
  // one while the shelf has keyboard focus; none while a book follows the pointer.
  const tipIndex = pointerDragging
    ? -1
    : drag?.mode === "keyboard"
      ? drag.index
      : hoveredId != null
      ? books.findIndex((b) => b.id === hoveredId)
      : focused
        ? selectedIndex
        : -1;
  const tipSlot = tipIndex >= 0 ? slotOfBook(tipIndex) : -1;
  const keyboardBook = drag?.mode === "keyboard" ? books[drag.index] : null;
  const draggedBook = pointerDragging ? books[drag.index] : null;

  return (
    <DndContext
      sensors={sensors}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
      autoScroll={false}
      accessibility={{
        announcements,
        screenReaderInstructions: { draggable: KEYBOARD_HELP },
      }}
    >
      <PointerDragSource sourceRef={dragSource} />
      <div
        ref={scrollRef}
        role="listbox"
        aria-label="Rak buku"
        aria-orientation="horizontal"
        aria-description={arrangeable ? KEYBOARD_HELP : undefined}
        tabIndex={0}
        aria-activedescendant={selectedIndex >= 0 ? spineId(books[selectedIndex].id) : undefined}
        onKeyDown={onKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (drag?.mode === "keyboard") finish(drag, false);
        }}
        onMouseLeave={() => setHoveredId(null)}
        className="group h-full overflow-y-auto outline-none"
        style={WOOD}
      >
        {/* No hover while a book follows the pointer (the content inherits pointer-events). */}
        <div style={pointerDragging ? { pointerEvents: "none" } : undefined}>
          <div
            ref={contentRef}
            className="relative w-full"
            style={{ height: virtualizer.getTotalSize() }}
            onPointerDown={onContentPointerDown}
          >
            {virtualizer.getVirtualItems().map((row) => {
              const { start, end } = layout.shelves[row.index];
              const hasGap = display.gapSlot >= start && display.gapSlot < end;
              return (
                <ShelfRow
                  key={row.key}
                  top={row.start}
                  start={start}
                  end={end}
                  slots={display.slots}
                  x={layout.x}
                  widths={display.widths}
                  bays={layout.bays}
                  bayWidth={layout.bayWidth}
                  books={books}
                  style={style}
                  // Only the shelf holding the selection re-renders when it changes.
                  selectedId={
                    selectedIndex >= 0 && slotOfBook(selectedIndex) >= start && slotOfBook(selectedIndex) < end
                      ? selectedId
                      : null
                  }
                  gapBook={hasGap ? keyboardBook : null}
                  gapIndex={hasGap && keyboardBook ? dragIndex : -1}
                  missing={missing}
                  onSelect={onSelect}
                  onDetail={onDetail}
                  onHover={setHoveredId}
                />
              );
            })}

            {tipSlot >= 0 && virtualizer.getVirtualItems().some((r) => r.index === layout.shelfOf[tipSlot]) && (
              <SpineTooltip
                book={books[tipIndex]}
                isMissing={missing.has(books[tipIndex].id)}
                center={SHELF_PADDING_X + layout.x[tipSlot] + display.widths[tipSlot] / 2}
                top={
                  SHELVES_PADDING_TOP +
                  layout.shelfOf[tipSlot] * SHELF_HEIGHT +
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
      </div>

      {/* The dragged book follows the pointer, leaning; the only shadow on the shelves. */}
      <DragOverlay dropAnimation={null} zIndex={60}>
        {draggedBook && (
          <div
            className="relative h-full w-full rounded-[2px]"
            style={{ transform: TILT, boxShadow: "0 14px 24px -6px rgba(0,0,0,0.6)", cursor: "grabbing" }}
          >
            <Spine
              book={draggedBook}
              index={dragIndex}
              x={0}
              width={widths[dragIndex]}
              height={spineHeight(draggedBook.id)}
              style={style}
              setSize={books.length}
              selected={false}
              lifted={false}
              isMissing={missing.has(draggedBook.id)}
              overlay
            />
          </div>
        )}
      </DragOverlay>

      <div aria-live="assertive" className="sr-only">
        {announcement}
      </div>
    </DndContext>
  );
});

interface ShelfRowProps {
  top: number;
  /** Slots of this shelf. */
  start: number;
  end: number;
  slots: Int32Array;
  x: Float64Array;
  widths: readonly number[];
  /** Bays of every shelf (the posts between them are drawn on each shelf). */
  bays: number;
  bayWidth: number;
  books: readonly BookSummary[];
  style: SpineStyle;
  selectedId: number | null;
  /** The book lifted with the keyboard, shown leaning in the gap (on its shelf only). */
  gapBook: BookSummary | null;
  gapIndex: number;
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
  slots,
  x,
  widths,
  bays,
  bayWidth,
  books,
  style,
  selectedId,
  gapBook,
  gapIndex,
  missing,
  onSelect,
  onDetail,
  onHover,
}: ShelfRowProps) {
  const spines = [];
  for (let s = start; s < end; s++) {
    const index = slots[s];
    if (index < 0) {
      spines.push(
        gapBook ? (
          <Spine
            key={gapBook.id}
            book={gapBook}
            index={gapIndex}
            x={x[s]}
            width={widths[s]}
            height={spineHeight(gapBook.id)}
            style={style}
            setSize={books.length}
            selected
            lifted
            isMissing={missing.has(gapBook.id)}
            onSelect={onSelect}
            onDetail={onDetail}
            onHover={onHover}
          />
        ) : (
          <DropGap key="gap" x={x[s]} width={widths[s]} />
        ),
      );
      continue;
    }
    const book = books[index];
    spines.push(
      <Spine
        key={book.id}
        book={book}
        index={index}
        x={x[s]}
        width={widths[s]}
        height={spineHeight(book.id)}
        style={style}
        setSize={books.length}
        selected={book.id === selectedId}
        lifted={false}
        isMissing={missing.has(book.id)}
        onSelect={onSelect}
        onDetail={onDetail}
        onHover={onHover}
      />,
    );
  }
  return (
    <div
      className="absolute inset-x-0"
      style={{ top: 0, height: SHELF_HEIGHT, transform: `translateY(${top}px)`, contain: "layout paint" }}
    >
      {/* Upright posts, at both ends and between the bays: the whole row's height, so they run on through the shelves. */}
      <Posts bays={bays} bayWidth={bayWidth} />
      {/* Spines stand on the plank, so they are aligned to the bottom of their area. */}
      <div
        className="absolute"
        style={{ left: SHELF_PADDING_X, right: SHELF_PADDING_X, top: SHELF_TOP_SPACE, height: SPINE_MAX_HEIGHT }}
      >
        {spines}
      </div>
      <div
        className="absolute"
        style={{ ...PLANK, left: SHELF_PADDING_X / 2, right: SHELF_PADDING_X / 2, top: SHELF_TOP_SPACE + SPINE_MAX_HEIGHT }}
      />
    </div>
  );
});

/** A bookcase's upright: solid fill and borders (no gradient), a few per shelf. */
const POST: CSSProperties = {
  top: 0,
  width: POST_WIDTH,
  height: SHELF_HEIGHT,
  backgroundColor: PLANK_BOTTOM,
  borderLeft: "1px solid rgba(255,255,255,0.1)",
  borderRight: "2px solid rgba(0,0,0,0.35)",
};

function Posts({ bays, bayWidth }: { bays: number; bayWidth: number }) {
  const margin = (POST_SPACE - POST_WIDTH) / 2;
  const lefts = [SHELF_PADDING_X - margin - POST_WIDTH];
  for (let bay = 1; bay < bays; bay++) lefts.push(SHELF_PADDING_X + bayLeft(bay, bayWidth) - POST_SPACE + margin);
  return (
    <>
      {lefts.map((left) => (
        <div key={left} aria-hidden className="absolute" style={{ ...POST, left }} />
      ))}
      <div aria-hidden className="absolute" style={{ ...POST, right: SHELF_PADDING_X - margin - POST_WIDTH }} />
    </>
  );
}

/** Where the dragged book would land: a gap as wide as it, with a light line in the middle. */
function DropGap({ x, width }: { x: number; width: number }) {
  return (
    <div aria-hidden className="absolute bottom-0 h-full" style={{ left: x, width }}>
      <span
        className="absolute inset-x-0 bottom-0 rounded-[2px]"
        style={{ height: "82%", border: "1px dashed rgba(255,255,255,0.28)" }}
      />
      <span
        className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 rounded-full"
        style={{ background: SHELF_MARK }}
      />
    </div>
  );
}

interface SpineProps {
  book: BookSummary;
  /** Its index in the shown list. */
  index: number;
  x: number;
  width: number;
  height: number;
  style: SpineStyle;
  setSize: number;
  selected: boolean;
  /** Lifted with the keyboard: it leans in the gap. */
  lifted: boolean;
  isMissing: boolean;
  /** The copy following the pointer: not an option of the listbox, no events. */
  overlay?: boolean;
  onSelect?(id: number): void;
  onDetail?(book: BookSummary): void;
  onHover?(id: number | null): void;
}

const Spine = memo(function Spine({
  book,
  index,
  x,
  width,
  height,
  style,
  setSize,
  selected,
  lifted,
  isMissing,
  overlay = false,
  onSelect,
  onDetail,
  onHover,
}: SpineProps) {
  const cover = useCoverSrc(style === "cover" ? book.cover_file : null);
  const reading = book.progress > 0 && book.progress < 1;
  const { top, bottom } = spineRibs(book.id);
  const bands = `${top}${bottom}`;
  return (
    <div
      id={overlay ? undefined : spineId(book.id)}
      role={overlay ? undefined : "option"}
      aria-hidden={overlay || undefined}
      aria-selected={overlay ? undefined : selected}
      aria-setsize={overlay ? undefined : setSize}
      aria-posinset={overlay ? undefined : index + 1}
      aria-label={book.author ? `${book.title}, ${book.author}` : book.title}
      data-book-index={overlay ? undefined : index}
      onMouseDown={onSelect && (() => onSelect(book.id))}
      onClick={onDetail && (() => onDetail(book))}
      onMouseEnter={onHover && (() => onHover(book.id))}
      className={
        "group/spine absolute bottom-0 select-none " +
        (overlay
          ? ""
          : "cursor-pointer transition-transform duration-150 ease-out hover:-translate-y-2 motion-reduce:transition-none motion-reduce:hover:translate-y-0 ") +
        (selected && !lifted ? "-translate-y-2 motion-reduce:translate-y-0" : "")
      }
      style={{ left: x, width, height, transform: lifted ? `translateY(-8px) ${TILT}` : undefined }}
    >
      {reading && (
        <span
          aria-hidden
          className="absolute -top-3 h-5 w-2"
          style={{
            right: Math.max(4, Math.round(width / 5)),
            background: RIBBON,
            clipPath: "polygon(0 0, 50% 28%, 100% 0, 100% 100%, 0 100%)",
          }}
        />
      )}
      <div
        data-book-thumb={book.id}
        className={
          "relative flex h-full w-full flex-col overflow-hidden " +
          (selected ? "outline-2 outline-offset-1 " : "") +
          (isMissing ? "opacity-40" : "")
        }
        style={{
          background: cover ? "#000" : book.spine_color,
          color: LETTERING,
          borderRadius: SPINE_RADIUS,
          outlineColor: selected ? SHELF_MARK : undefined,
        }}
      >
        {cover && (
          <img
            src={cover}
            alt=""
            loading="lazy"
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover"
            style={{ opacity: COVER_OPACITY }}
          />
        )}
        <span aria-hidden className="absolute inset-0" style={DECOR[bands]} />
        <div
          className="relative mx-[3px] flex min-h-0 flex-1 flex-col items-center overflow-hidden py-[6px]"
          style={LETTERING_AT[bands]}
        >
          <span
            className="min-h-0 flex-1 overflow-hidden font-semibold text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]"
            style={{ fontSize: width >= 60 ? 16 : 14, lineHeight: 1.15 }}
          >
            {book.title}
          </span>
          {book.author && (
            <span
              className="mt-2 max-h-[38%] shrink-0 overflow-hidden text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]"
              style={{ fontSize: 11, lineHeight: 1.15 }}
            >
              {book.author}
            </span>
          )}
        </div>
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
        {status && <p className={`text-caption ${isMissing ? "text-error" : "text-muted"}`}>{status}</p>}
      </div>
    </div>
  );
}
