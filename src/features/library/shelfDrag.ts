/**
 * Pure helpers for arranging books on the Shelf (CLAUDE.md "Library" > "Shelf" > Drag): the
 * shelves with a gap where the dragged book would land, the drop target under a point, keyboard
 * moves of that target, and the `shelf_order` changes of a move.
 */
import { layoutShelves, type ShelfKey, type ShelfLayout } from "./shelfLayout";

/**
 * What the shelves show: slots of books, and while a book is dragged, a gap (its width) in
 * place of it at the drop target. Book indexes are those of the shown list.
 */
export interface ShelfDisplay {
  /** Width of each slot. */
  widths: readonly number[];
  /** The book of each slot; -1 for the gap. */
  slots: Int32Array;
  /** The slot of each book; -1 for the dragged book (shown in the gap or under the pointer). */
  slotOf: Int32Array;
  layout: ShelfLayout;
  /** The gap's slot, or -1. */
  gapSlot: number;
}

/** The shelves as they are: one slot per book. */
export function plainDisplay(widths: readonly number[], width: number): ShelfDisplay {
  const slots = Int32Array.from(widths, (_, i) => i);
  return { widths, slots, slotOf: slots, layout: layoutShelves(widths, width), gapSlot: -1 };
}

/**
 * The shelves while book `dragged` is moved: the other books in order, with a gap as wide as
 * it before the `target`-th of them (0 … count - 1; count - 1 = after the last).
 */
export function displayWithGap(widths: readonly number[], dragged: number, target: number, width: number): ShelfDisplay {
  const n = widths.length;
  const others = n - 1;
  const t = Math.max(0, Math.min(others, target));
  const slots = new Int32Array(n);
  const slotOf = new Int32Array(n).fill(-1);
  const slotWidths = new Array<number>(n);
  let slot = 0;
  let o = 0;
  for (let i = 0; i <= n; i++) {
    if (o === t && slot === t) {
      slots[slot] = -1;
      slotWidths[slot] = widths[dragged];
      slot++;
    }
    if (i === n) break;
    if (i === dragged) continue;
    slots[slot] = i;
    slotOf[i] = slot;
    slotWidths[slot] = widths[i];
    slot++;
    o++;
  }
  return { widths: slotWidths, slots, slotOf, layout: layoutShelves(slotWidths, width), gapSlot: t };
}

/** The position among the other books (not dragged) of the book in `slot`. */
const othersIndex = (display: ShelfDisplay, slot: number) =>
  display.gapSlot >= 0 && display.gapSlot < slot ? slot - 1 : slot;

/**
 * The drop target (position among the other books) for a point on `shelf`, `x` px from the
 * shelves' left padding. Over the gap: the current target (`current`), so the gap doesn't run
 * away from the pointer; over a book: before it (left half) or after it (right half); past the
 * last book of a shelf: after it. Above the first shelf: the start; below the last: the end.
 */
export function dropTargetAt(display: ShelfDisplay, shelf: number, x: number, current: number): number {
  const { shelves, x: left } = display.layout;
  const others = display.gapSlot >= 0 ? display.slots.length - 1 : display.slots.length;
  if (!shelves.length || shelf < 0) return 0;
  if (shelf >= shelves.length) return others;
  const { start, end } = shelves[shelf];
  for (let s = start; s < end; s++) {
    const w = display.widths[s];
    if (display.slots[s] === -1) {
      if (x >= left[s] && x < left[s] + w) return current;
      continue;
    }
    if (x < left[s] + w / 2) return othersIndex(display, s);
  }
  const last = end - 1;
  return display.slots[last] === -1 ? current : othersIndex(display, last) + 1;
}

/**
 * Keyboard moves of the drop target: left/right one place, up/down (and pages of
 * `pageShelves`) to the place on that shelf closest to the gap horizontally, Home/End.
 */
export function moveDropTarget(display: ShelfDisplay, current: number, key: ShelfKey, pageShelves: number): number {
  const others = display.slots.length - 1;
  const { layout } = display;
  const gap = display.gapSlot;
  if (gap < 0) return current;
  const toShelf = (shelf: number) => {
    const s = Math.max(0, Math.min(layout.shelves.length - 1, shelf));
    const here = layout.shelfOf[gap];
    if (s === here) return current;
    const center = layout.x[gap] + display.widths[gap] / 2;
    const { start, end } = layout.shelves[s];
    // Places on that shelf: before each book, and after its last one.
    let best = current;
    let bestDistance = Infinity;
    for (let slot = start; slot <= end; slot++) {
      const atEnd = slot === end;
      const edge = atEnd ? layout.x[end - 1] + display.widths[end - 1] : layout.x[slot];
      const place = atEnd ? othersIndex(display, end - 1) + 1 : othersIndex(display, slot);
      const d = Math.abs(edge - center);
      if (d < bestDistance) {
        best = place;
        bestDistance = d;
      }
    }
    return Math.max(0, Math.min(others, best));
  };
  const page = Math.max(1, pageShelves);
  switch (key) {
    case "ArrowLeft":
      return Math.max(0, current - 1);
    case "ArrowRight":
      return Math.min(others, current + 1);
    case "ArrowUp":
      return toShelf(layout.shelfOf[gap] - 1);
    case "ArrowDown":
      return toShelf(layout.shelfOf[gap] + 1);
    case "PageUp":
      return toShelf(layout.shelfOf[gap] - page);
    case "PageDown":
      return toShelf(layout.shelfOf[gap] + page);
    case "Home":
      return 0;
    case "End":
      return others;
  }
}

export interface ShelfOrdered {
  id: number;
  shelf_order: number;
}

/**
 * A book's move on the shelves as `shelf_order` changes: the book takes `to`, the books with an
 * order from `lo` to `hi` (the ones it passes) shift by `delta`; no others change.
 */
export interface ShelfMove {
  id: number;
  to: number;
  lo: number;
  hi: number;
  delta: 1 | -1;
}

/**
 * Moving book `id` before the `target`-th of the other books (`ordered` is in shelf order;
 * target = count of others: after the last). Null when it stays where it is.
 */
export function planShelfMove(ordered: readonly ShelfOrdered[], id: number, target: number): ShelfMove | null {
  const from = ordered.findIndex((b) => b.id === id);
  if (from < 0) return null;
  const others = ordered.length - 1;
  const t = Math.max(0, Math.min(others, target));
  if (t === from) return null;
  const a = ordered[from].shelf_order;
  if (t < others) {
    // Before the book now at t among the others.
    const b = ordered[t < from ? t : t + 1].shelf_order;
    return a > b ? { id, to: b, lo: b, hi: a - 1, delta: 1 } : { id, to: b - 1, lo: a + 1, hi: b - 1, delta: -1 };
  }
  const last = ordered[others === from ? others - 1 : others].shelf_order;
  return a > last ? null : { id, to: last, lo: a + 1, hi: last, delta: -1 };
}

/** The books with a move applied (unchanged objects are kept). */
export function applyShelfMove<T extends ShelfOrdered>(books: readonly T[], move: ShelfMove): T[] {
  return books.map((b) =>
    b.id === move.id
      ? { ...b, shelf_order: move.to }
      : b.shelf_order >= move.lo && b.shelf_order <= move.hi
        ? { ...b, shelf_order: b.shelf_order + move.delta }
        : b,
  );
}
