/** Pure layout and keyboard helpers for the Grid view (CLAUDE.md "Library" > "Grid"). */

/** Horizontal padding of the grid (each side), px. */
export const GRID_PADDING_X = 24;
/** Space between cards in a row, px. */
export const GRID_GAP_X = 16;
/** Space between rows, px. */
export const GRID_GAP_Y = 12;
/** Padding inside a card around the cover and text (the selection background shows there), px. */
export const CARD_PADDING = 8;
/** Under the cover: gap, title (2 lines kept free), author (1 line), progress line. */
export const CARD_INFO_HEIGHT = 8 + 40 + 18 + 16;

/** Cards are ~150px: as many columns as fit at the narrowest width, then they widen to fill the row. */
const MIN_CARD = 140;
const MAX_CARD = 176;

export interface GridMetrics {
  columns: number;
  /** Outer width of a card, padding included. */
  cardWidth: number;
  coverWidth: number;
  coverHeight: number;
  /** A card row plus the gap under it. */
  rowHeight: number;
}

/** Columns and card size for a scroll area `width` px wide (scrollbar excluded). */
export function gridMetrics(width: number): GridMetrics {
  const available = Math.max(0, width - 2 * GRID_PADDING_X);
  const columns = Math.max(1, Math.floor((available + GRID_GAP_X) / (MIN_CARD + GRID_GAP_X)));
  const fill = Math.floor((available - (columns - 1) * GRID_GAP_X) / columns);
  const cardWidth = Math.max(MIN_CARD, Math.min(MAX_CARD, fill));
  const coverWidth = cardWidth - 2 * CARD_PADDING;
  const coverHeight = Math.round(coverWidth * 1.5);
  return {
    columns,
    cardWidth,
    coverWidth,
    coverHeight,
    rowHeight: coverHeight + CARD_INFO_HEIGHT + 2 * CARD_PADDING + GRID_GAP_Y,
  };
}

export type GridKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown" | "Home" | "End" | "PageUp" | "PageDown";

export const isGridKey = (key: string): key is GridKey =>
  ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(key);

/**
 * The book selected after `key`, from `index` (-1: none yet) in a grid of `count` books in
 * `columns` columns; `pageRows` rows fit on screen. Up/down keep the column; down from the row
 * above an incomplete last row lands on the last book.
 */
export function moveInGrid(index: number, key: GridKey, columns: number, count: number, pageRows: number): number {
  if (count <= 0) return -1;
  const last = count - 1;
  if (index < 0 || index > last) return key === "End" ? last : 0;
  const lastRow = Math.floor(last / columns);
  const down = (rows: number) => {
    const target = index + rows * columns;
    if (target <= last) return target;
    // Beyond the end: the last book, unless the selection is already on the last row.
    return Math.floor(index / columns) < lastRow ? last : index;
  };
  const up = (rows: number) => {
    const target = index - rows * columns;
    return target >= 0 ? target : index % columns;
  };
  switch (key) {
    case "ArrowLeft":
      return Math.max(0, index - 1);
    case "ArrowRight":
      return Math.min(last, index + 1);
    case "ArrowDown":
      return down(1);
    case "ArrowUp":
      return index - columns >= 0 ? index - columns : index;
    case "PageDown":
      return down(Math.max(1, pageRows));
    case "PageUp":
      return up(Math.max(1, pageRows));
    case "Home":
      return 0;
    case "End":
      return last;
  }
}
