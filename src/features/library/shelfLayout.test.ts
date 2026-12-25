import { describe, expect, it } from "vitest";
import { contrastRatio, fromHex } from "../../lib/color";
import { BYTES_PER_PAGE } from "./detail/bookInfo";
import {
  layoutShelves,
  moveOnShelf,
  PLANK_BOTTOM,
  PLANK_TOP,
  RIBBON,
  SHELF_MARK,
  SHELF_PADDING_X,
  SPINE_GAP,
  BAY_TARGET_WIDTH,
  bayLeft,
  POST_SPACE,
  shelfBays,
  SPINE_MAX_HEIGHT,
  SPINE_MAX_WIDTH,
  SPINE_MIN_WIDTH,
  spineHeight,
  spineRibs,
  spineWidth,
  WOOD_DARK,
  WOOD_LIGHT,
} from "./shelfLayout";

const pages = (n: number) => n * BYTES_PER_PAGE;

describe("spineWidth", () => {
  it("40px for short books, 90px for long ones, growing in between", () => {
    expect([SPINE_MIN_WIDTH, SPINE_MAX_WIDTH]).toEqual([40, 90]);
    expect(spineWidth(pages(10), null)).toBe(40);
    expect(spineWidth(pages(40), null)).toBe(40);
    expect(spineWidth(pages(1200), null)).toBe(90);
    expect(spineWidth(pages(5000), null)).toBe(90);
    const mid = [60, 150, 300, 600, 1000].map((n) => spineWidth(pages(n), null));
    for (let i = 1; i < mid.length; i++) expect(mid[i]).toBeGreaterThan(mid[i - 1]);
    expect(mid[0]).toBeGreaterThan(40);
    expect(mid[4]).toBeLessThan(90);
  });

  it("falls back to the file size; nothing known: the narrowest", () => {
    expect(spineWidth(0, pages(1200))).toBe(90);
    expect(spineWidth(null, pages(300))).toBe(spineWidth(pages(300), null));
    expect(spineWidth(0, 0)).toBe(40);
    expect(spineWidth(null, null)).toBe(40);
  });
});

describe("spineHeight", () => {
  it("82–100% of the shelf, always the same for a book, varied across books", () => {
    const heights = Array.from({ length: 500 }, (_, i) => spineHeight(i + 1));
    for (const h of heights) {
      expect(h).toBeGreaterThanOrEqual(Math.round(SPINE_MAX_HEIGHT * 0.82));
      expect(h).toBeLessThanOrEqual(SPINE_MAX_HEIGHT);
    }
    expect(spineHeight(42)).toBe(spineHeight(42));
    expect(new Set(heights).size).toBeGreaterThan(25);
    // Neighbouring ids don't make a staircase.
    const steps = heights.slice(1).filter((h, i) => h > heights[i]).length;
    expect(steps).toBeGreaterThan(150);
    expect(steps).toBeLessThan(350);
  });
});

describe("layoutShelves", () => {
  // Available width: 200 - 2 × 32 = 136 px.
  const width = 2 * SHELF_PADDING_X + 136;

  it("fills a shelf, then moves on to the next", () => {
    const widths = [40, 40, 40, 40, 30, 60];
    const l = layoutShelves(widths, width);
    // 40 + 2 + 40 + 2 + 40 = 124; one more 40 doesn't fit.
    expect(l.shelves).toEqual([
      { start: 0, end: 3 },
      { start: 3, end: 6 },
    ]);
    expect([...l.shelfOf]).toEqual([0, 0, 0, 1, 1, 1]);
    expect([...l.x]).toEqual([0, 42, 84, 0, 40 + SPINE_GAP, 40 + 30 + 2 * SPINE_GAP]);
  });

  it("a spine wider than the shelf still gets one; no books, no shelves", () => {
    expect(layoutShelves([64, 64], 2 * SHELF_PADDING_X + 50).shelves).toEqual([
      { start: 0, end: 1 },
      { start: 1, end: 2 },
    ]);
    expect(layoutShelves([], 800).shelves).toEqual([]);
  });

  it("a shelf has bays of about 400px, as many as fit (at least one)", () => {
    expect(shelfBays(136)).toEqual({ bays: 1, bayWidth: 136 });
    expect(shelfBays(300).bays).toBe(1);
    expect(shelfBays(700).bays).toBe(2);
    const wide = shelfBays(1316);
    expect(wide.bays).toBe(3);
    expect(wide.bayWidth * 3 + 2 * POST_SPACE).toBeCloseTo(1316);
    expect(wide.bayWidth).toBeCloseTo(BAY_TARGET_WIDTH, -2);
  });

  it("books fill a bay, then the next one (past a post), then the next shelf", () => {
    // Available 700px: 2 bays of (700 - 20) / 2 = 340px; 40px books, 2px gaps: 8 per bay.
    const l = layoutShelves(Array(20).fill(40), 2 * SHELF_PADDING_X + 700);
    expect([l.bays, l.bayWidth]).toEqual([2, 340]);
    expect(l.shelves).toEqual([
      { start: 0, end: 16 },
      { start: 16, end: 20 },
    ]);
    expect(l.x[7]).toBe(7 * 42);
    expect(l.x[8]).toBe(bayLeft(1, 340));
    expect(bayLeft(1, 340)).toBe(340 + POST_SPACE);
    expect(l.x[9]).toBe(bayLeft(1, 340) + 42);
    expect(l.x[16]).toBe(0);
    expect([...l.shelfOf.slice(14, 18)]).toEqual([0, 0, 1, 1]);
  });

  it("a book wider than a bay still gets one", () => {
    const l = layoutShelves([90, 90, 90], 2 * SHELF_PADDING_X + 60);
    expect(l.shelves.length).toBe(3);
  });
});

describe("moveOnShelf", () => {
  // Shelf 0: [0..3) at x 0, 42, 84 (40px each). Shelf 1: [3..6): 28px at 0, 64px at 30, 28px at 96.
  // Shelf 2: [6..7): 40px at 0.
  const widths = [40, 40, 40, 28, 64, 28, 40];
  const width = 2 * SHELF_PADDING_X + 136;
  const l = layoutShelves(widths, width);
  const move = (i: number, key: Parameters<typeof moveOnShelf>[1], page = 1) => moveOnShelf(i, key, l, widths, page);

  it("the layout under test", () => {
    expect(l.shelves).toEqual([
      { start: 0, end: 3 },
      { start: 3, end: 6 },
      { start: 6, end: 7 },
    ]);
  });

  it("left/right: the next book, across shelves, stopping at the ends", () => {
    expect(move(1, "ArrowRight")).toBe(2);
    expect(move(2, "ArrowRight")).toBe(3);
    expect(move(3, "ArrowLeft")).toBe(2);
    expect(move(0, "ArrowLeft")).toBe(0);
    expect(move(6, "ArrowRight")).toBe(6);
  });

  it("up/down: the book closest horizontally on the next shelf", () => {
    // Book 1's middle is at 62: on shelf 1, the 64px book (30..94, middle 62).
    expect(move(1, "ArrowDown")).toBe(4);
    // Book 2's middle is 104: shelf 1's last book (96..124, middle 110).
    expect(move(2, "ArrowDown")).toBe(5);
    expect(move(3, "ArrowUp")).toBe(0);
    expect(move(5, "ArrowDown")).toBe(6);
    expect(move(0, "ArrowUp")).toBe(0);
    expect(move(6, "ArrowDown")).toBe(6);
  });

  it("Home/End and pages", () => {
    expect(move(4, "Home")).toBe(0);
    expect(move(1, "End")).toBe(6);
    expect(move(1, "PageDown", 5)).toBe(6);
    expect(move(5, "PageUp", 5)).toBe(2);
  });

  it("nothing selected yet: the first book (End: the last); no books: none", () => {
    expect(move(-1, "ArrowRight")).toBe(0);
    expect(move(-1, "End")).toBe(6);
    expect(moveOnShelf(0, "ArrowRight", layoutShelves([], 800), [], 1)).toBe(-1);
  });
});

describe("shelf colors", () => {
  it("the ribbon stands out on the wood and the planks (≥ 3:1, WCAG non-text contrast)", () => {
    for (const bg of [WOOD_DARK, WOOD_LIGHT, PLANK_TOP, PLANK_BOTTOM]) {
      expect(contrastRatio(fromHex(RIBBON), fromHex(bg)), bg).toBeGreaterThanOrEqual(3);
    }
  });

  it("the selected book's outline and the drop marker stand out on the wood and the planks (≥ 3:1)", () => {
    for (const bg of [WOOD_DARK, WOOD_LIGHT, PLANK_TOP, PLANK_BOTTOM]) {
      expect(contrastRatio(fromHex(SHELF_MARK), fromHex(bg)), bg).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("spineRibs", () => {
  it("one or two bands at each end, the same every time, and varied across books", () => {
    const seen = new Set<string>();
    for (let id = 1; id <= 200; id++) {
      const ribs = spineRibs(id);
      expect(spineRibs(id)).toEqual(ribs);
      expect([1, 2]).toContain(ribs.top);
      expect([1, 2]).toContain(ribs.bottom);
      seen.add(`${ribs.top}-${ribs.bottom}`);
    }
    expect(seen.size).toBe(4);
  });
});
