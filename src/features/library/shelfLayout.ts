/** Pure layout, sizing and keyboard helpers for the Shelf view (CLAUDE.md "Library" > "Shelf"). */
import { BYTES_PER_PAGE } from "./detail/bookInfo";

/** Wood and plank colors (dark in every theme), and the ribbon of books being read. */
export const WOOD_DARK = "#2B1D14";
export const WOOD_LIGHT = "#3A281C";
export const PLANK_TOP = "#5A3D27";
export const PLANK_BOTTOM = "#47301F";
/** Bright enough to stand out on the wood and the planks (≥ 3:1, tested). */
export const RIBBON = "#FF5A5A";

/** Leather-bound look: one light cream for all lettering, straight on the spine (no label, no outline). */
export const LETTERING = "#FFF5E1";
/**
 * The selected book's outline and the drop marker while dragging: the theme accent doesn't show
 * on the dark wood (brown 2.5:1), so one light color for every theme (≥ 7:1, shelfLayout.test.ts).
 */
export const SHELF_MARK = "#F0D9B5";
/** A cover slice keeps most of its color: shown at this opacity over black. */
export const COVER_OPACITY = 0.62;

export const SPINE_MIN_WIDTH = 40;
export const SPINE_MAX_WIDTH = 90;
/** Height of a spine at 100%, px. */
export const SPINE_MAX_HEIGHT = 280;
/**
 * Each shelf is split into bays by upright posts, like a bookcase: about this wide each, as many
 * as fit the window. A post and the room on both sides of it take POST_SPACE px.
 */
export const BAY_TARGET_WIDTH = 400;
export const POST_WIDTH = 12;
export const POST_SPACE = POST_WIDTH + 8;
/** Space between spines on a shelf, px. */
export const SPINE_GAP = 2;
/** Horizontal padding of the shelves (each side), px. */
export const SHELF_PADDING_X = 32;
/** Room above the tallest spine on a shelf: the ribbon and the hover lift. */
export const SHELF_TOP_SPACE = 28;
export const PLANK_HEIGHT = 14;
/** Below the plank: its shadow and the space before the next shelf. */
export const SHELF_BOTTOM_SPACE = 18;
export const SHELF_HEIGHT = SHELF_TOP_SPACE + SPINE_MAX_HEIGHT + PLANK_HEIGHT + SHELF_BOTTOM_SPACE;

const SHORT_PAGES = 40;
const LONG_PAGES = 1200;

/**
 * Spine width from the book's length: pages estimated from `length_estimate` (else the file
 * size), on a log scale from 40px (≤ 40 pages) to 90px (≥ 1,200 pages).
 */
export function spineWidth(lengthEstimate: number | null, fileSize: number | null): number {
  const bytes = lengthEstimate && lengthEstimate > 0 ? lengthEstimate : fileSize && fileSize > 0 ? fileSize : 0;
  const pages = bytes / BYTES_PER_PAGE;
  if (pages <= SHORT_PAGES) return SPINE_MIN_WIDTH;
  if (pages >= LONG_PAGES) return SPINE_MAX_WIDTH;
  const t = Math.log(pages / SHORT_PAGES) / Math.log(LONG_PAGES / SHORT_PAGES);
  return Math.round(SPINE_MIN_WIDTH + t * (SPINE_MAX_WIDTH - SPINE_MIN_WIDTH));
}

/** A well-mixed 32-bit hash of a book id, as a fraction 0 ≤ f < 1. */
function hashFraction(id: number): number {
  let h = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 2 ** 32;
}

/** Spine height: 82–100% of the shelf, random-looking but always the same for a book. */
export function spineHeight(id: number): number {
  return Math.round(SPINE_MAX_HEIGHT * (0.82 + 0.18 * hashFraction(id)));
}

/** Raised bands above and below a spine's label: one or two at each end, always the same for a book. */
export function spineRibs(id: number): { top: number; bottom: number } {
  const f = hashFraction(id ^ 0x5bd1e995);
  return { top: f < 0.5 ? 2 : 1, bottom: f < 0.25 || f >= 0.75 ? 2 : 1 };
}

export interface ShelfLayout {
  /** Each shelf's books: indexes start (inclusive) to end (exclusive). */
  shelves: ReadonlyArray<ShelfRange>;
  /** The shelf of each book. */
  shelfOf: Int32Array;
  /** Each book's left edge on its shelf, from the shelf's padding, px (posts included). */
  x: Float64Array;
  /** Bays per shelf, and the inner width of each, px. */
  bays: number;
  bayWidth: number;
}

/** A shelf's books: indexes start (inclusive) to end (exclusive). */
type ShelfRange = { start: number; end: number };

/**
 * How many bays a shelf has for `available` px: about BAY_TARGET_WIDTH each (more on a wide
 * window, at least one), and their inner width.
 */
export function shelfBays(available: number): { bays: number; bayWidth: number } {
  const bays = Math.max(1, Math.round((available + POST_SPACE) / (BAY_TARGET_WIDTH + POST_SPACE)));
  return { bays, bayWidth: Math.max(0, (available - (bays - 1) * POST_SPACE) / bays) };
}

/** Left edge of bay `bay`, from the shelf's padding, px. */
export const bayLeft = (bay: number, bayWidth: number) => bay * (bayWidth + POST_SPACE);

/**
 * Books flow left to right through the bays of a shelf (separated by posts), then on to the
 * next shelf: a book that doesn't fit in what's left of a bay goes to the next one. A bay
 * always takes at least one book. `width` includes the padding.
 */
export function layoutShelves(widths: readonly number[], width: number): ShelfLayout {
  const available = Math.max(0, width - 2 * SHELF_PADDING_X);
  const { bays, bayWidth } = shelfBays(available);
  const shelves: ShelfRange[] = [];
  const shelfOf = new Int32Array(widths.length);
  const x = new Float64Array(widths.length);
  let start = 0;
  let bay = 0;
  let bayStart = 0;
  let used = 0;
  for (let i = 0; i < widths.length; i++) {
    const w = widths[i];
    if (i > bayStart && used + SPINE_GAP + w > bayWidth) {
      bay++;
      bayStart = i;
      used = 0;
      if (bay === bays) {
        shelves.push({ start, end: i });
        start = i;
        bay = 0;
      }
    }
    const inBay = i === bayStart ? 0 : used + SPINE_GAP;
    used = inBay + w;
    x[i] = bayLeft(bay, bayWidth) + inBay;
    shelfOf[i] = shelves.length;
  }
  if (widths.length) shelves.push({ start, end: widths.length });
  return { shelves, shelfOf, x, bays, bayWidth };
}

export type ShelfKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown" | "Home" | "End" | "PageUp" | "PageDown";

export const isShelfKey = (key: string): key is ShelfKey =>
  ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(key);

/** The book on `shelf` whose middle is closest to `center` (px from the shelf's padding). */
function closestOn(layout: ShelfLayout, widths: readonly number[], shelf: number, center: number): number {
  const { start, end } = layout.shelves[shelf];
  let best = start;
  let bestDistance = Infinity;
  for (let i = start; i < end; i++) {
    const d = Math.abs(layout.x[i] + widths[i] / 2 - center);
    if (d < bestDistance) {
      best = i;
      bestDistance = d;
    }
  }
  return best;
}

/**
 * The book selected after `key`, from `index` (-1: none yet). Left/right: the book next to it,
 * across shelves at their ends; up/down (and pages of `pageShelves`): the book on that shelf
 * closest to it horizontally (spines differ in width, so there are no columns).
 */
export function moveOnShelf(
  index: number,
  key: ShelfKey,
  layout: ShelfLayout,
  widths: readonly number[],
  pageShelves: number,
): number {
  const count = widths.length;
  if (count === 0) return -1;
  const last = count - 1;
  if (index < 0 || index > last) return key === "End" ? last : 0;
  const shelf = layout.shelfOf[index];
  const toShelf = (target: number) => {
    const s = Math.max(0, Math.min(layout.shelves.length - 1, target));
    return s === shelf ? index : closestOn(layout, widths, s, layout.x[index] + widths[index] / 2);
  };
  const page = Math.max(1, pageShelves);
  switch (key) {
    case "ArrowLeft":
      return Math.max(0, index - 1);
    case "ArrowRight":
      return Math.min(last, index + 1);
    case "ArrowUp":
      return toShelf(shelf - 1);
    case "ArrowDown":
      return toShelf(shelf + 1);
    case "PageUp":
      return toShelf(shelf - page);
    case "PageDown":
      return toShelf(shelf + page);
    case "Home":
      return 0;
    case "End":
      return last;
  }
}
