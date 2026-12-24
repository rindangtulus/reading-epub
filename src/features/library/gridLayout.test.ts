import { describe, expect, it } from "vitest";
import { GRID_GAP_X, GRID_PADDING_X, gridMetrics, moveInGrid } from "./gridLayout";

describe("gridMetrics", () => {
  it("fits as many ~150px cards as the width allows, filling the row", () => {
    for (const width of [500, 760, 900, 976, 1200, 1500, 1920]) {
      const m = gridMetrics(width);
      expect(m.cardWidth, `${width}`).toBeGreaterThanOrEqual(140);
      expect(m.cardWidth, `${width}`).toBeLessThanOrEqual(176);
      const used = m.columns * m.cardWidth + (m.columns - 1) * GRID_GAP_X + 2 * GRID_PADDING_X;
      expect(used, `${width}`).toBeLessThanOrEqual(width);
      // No room left for one more card: the row is full.
      expect(width - used, `${width}`).toBeLessThan(m.columns + 140 + GRID_GAP_X);
    }
  });

  it("covers are 2:3 and a row holds a whole card", () => {
    const m = gridMetrics(1000);
    expect(m.coverHeight).toBe(Math.round(m.coverWidth * 1.5));
    expect(m.rowHeight).toBeGreaterThan(m.coverHeight + 60);
  });

  it("more columns on a wider window, always at least one", () => {
    expect(gridMetrics(1600).columns).toBeGreaterThan(gridMetrics(900).columns);
    expect(gridMetrics(0).columns).toBe(1);
    expect(gridMetrics(100).columns).toBe(1);
  });
});

describe("moveInGrid", () => {
  // 10 books in 4 columns:  0 1 2 3 / 4 5 6 7 / 8 9
  const move = (i: number, key: Parameters<typeof moveInGrid>[1], pageRows = 2) => moveInGrid(i, key, 4, 10, pageRows);

  it("left/right by one book, across rows, stopping at the ends", () => {
    expect(move(5, "ArrowRight")).toBe(6);
    expect(move(3, "ArrowRight")).toBe(4);
    expect(move(9, "ArrowRight")).toBe(9);
    expect(move(4, "ArrowLeft")).toBe(3);
    expect(move(0, "ArrowLeft")).toBe(0);
  });

  it("up/down by one row in the same column", () => {
    expect(move(1, "ArrowDown")).toBe(5);
    expect(move(5, "ArrowDown")).toBe(9);
    expect(move(5, "ArrowUp")).toBe(1);
    expect(move(2, "ArrowUp")).toBe(2);
  });

  it("down above an incomplete last row lands on the last book; on the last row it stays", () => {
    expect(move(6, "ArrowDown")).toBe(9);
    expect(move(7, "ArrowDown")).toBe(9);
    expect(move(9, "ArrowDown")).toBe(9);
    expect(move(8, "ArrowDown")).toBe(8);
  });

  it("Home/End and pages", () => {
    expect(move(6, "Home")).toBe(0);
    expect(move(1, "End")).toBe(9);
    expect(move(1, "PageDown")).toBe(9);
    expect(move(1, "PageDown", 1)).toBe(5);
    expect(move(9, "PageUp")).toBe(1);
    expect(move(6, "PageUp")).toBe(2);
  });

  it("nothing selected yet: the first book (End: the last); an empty grid: none", () => {
    expect(move(-1, "ArrowDown")).toBe(0);
    expect(move(-1, "End")).toBe(9);
    expect(moveInGrid(0, "ArrowRight", 4, 0, 2)).toBe(-1);
  });

  it("one column behaves like a list", () => {
    expect(moveInGrid(2, "ArrowDown", 1, 5, 3)).toBe(3);
    expect(moveInGrid(2, "PageDown", 1, 5, 3)).toBe(4);
  });
});
