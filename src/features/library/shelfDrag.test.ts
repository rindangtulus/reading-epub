import { describe, expect, it } from "vitest";
import {
  applyShelfMove,
  displayWithGap,
  dropTargetAt,
  moveDropTarget,
  plainDisplay,
  planShelfMove,
  type ShelfOrdered,
} from "./shelfDrag";
import { bayLeft, POST_SPACE, SHELF_PADDING_X, SPINE_GAP } from "./shelfLayout";

// Shelves 136px wide (+ padding): three 40px books fit on one (40 + 2 + 40 + 2 + 40 = 124).
const width = 2 * SHELF_PADDING_X + 136;
const W = 40;
const step = W + SPINE_GAP;

describe("displayWithGap", () => {
  const widths = [W, W, W, W, W]; // books 0..4

  it("the plain shelves: one slot per book", () => {
    const d = plainDisplay(widths, width);
    expect([...d.slots]).toEqual([0, 1, 2, 3, 4]);
    expect(d.gapSlot).toBe(-1);
    expect(d.layout.shelves).toEqual([
      { start: 0, end: 3 },
      { start: 3, end: 5 },
    ]);
  });

  it("the dragged book leaves; a gap as wide as it stands at the target", () => {
    const d = displayWithGap([W, 60, W, W, W], 1, 3, width);
    expect([...d.slots]).toEqual([0, 2, 3, -1, 4]);
    expect([...d.slotOf]).toEqual([0, -1, 1, 2, 4]);
    expect(d.widths[3]).toBe(60);
    expect(d.gapSlot).toBe(3);
    // 40 + 2 + 40 + 2 + 40 = 124 on the first shelf; the 60px gap moves to the second.
    expect(d.layout.shelves).toEqual([
      { start: 0, end: 3 },
      { start: 3, end: 5 },
    ]);
  });

  it("at the start and after the last book", () => {
    expect([...displayWithGap(widths, 2, 0, width).slots]).toEqual([-1, 0, 1, 3, 4]);
    expect([...displayWithGap(widths, 2, 4, width).slots]).toEqual([0, 1, 3, 4, -1]);
    expect([...displayWithGap(widths, 2, 99, width).slots]).toEqual([0, 1, 3, 4, -1]);
  });
});

describe("dropTargetAt", () => {
  // Book 4 dragged, gap at target 1: slots [0, gap, 1, | 2, 3].
  const d = displayWithGap([W, W, W, W, W], 4, 1, width);

  it("before a book in its left half, after it in its right half", () => {
    expect(dropTargetAt(d, 0, 5, 1)).toBe(0);
    expect(dropTargetAt(d, 0, 30, 1)).toBe(1);
    expect(dropTargetAt(d, 0, 2 * step + 5, 1)).toBe(1); // left half of book 1 (slot 2)
    expect(dropTargetAt(d, 1, 5, 1)).toBe(2);
    expect(dropTargetAt(d, 1, step + 30, 1)).toBe(4);
  });

  it("over the gap: the current target (the gap doesn't run away)", () => {
    expect(dropTargetAt(d, 0, step + 20, 1)).toBe(1);
  });

  it("past the end of a shelf: after its last book; outside the shelves: start or end", () => {
    expect(dropTargetAt(d, 1, 130, 1)).toBe(4);
    expect(dropTargetAt(d, -1, 50, 1)).toBe(0);
    expect(dropTargetAt(d, 7, 50, 1)).toBe(4);
  });
});

describe("dropTargetAt with bays", () => {
  // Available 700px: 2 bays of 340px, 8 books of 40px each; 20 books → 16 on shelf 0, 4 on shelf 1.
  const wide = 2 * SHELF_PADDING_X + 700;
  const d = plainDisplay(Array(20).fill(W), wide);

  it("past the last book of a bay, on the post or in the next bay before its first book: between them", () => {
    const endOfBay = d.layout.x[7] + W;
    expect(dropTargetAt(d, 0, endOfBay + 5, -1)).toBe(8);
    expect(dropTargetAt(d, 0, bayLeft(1, d.layout.bayWidth) - POST_SPACE / 2, -1)).toBe(8);
    expect(dropTargetAt(d, 0, d.layout.x[8] + 5, -1)).toBe(8);
    expect(dropTargetAt(d, 0, d.layout.x[8] + W - 5, -1)).toBe(9);
  });

  it("the empty rest of the last bay: after the shelf's last book", () => {
    expect(dropTargetAt(d, 1, 600, -1)).toBe(20);
  });
});

describe("moveDropTarget", () => {
  // Book 6 dragged among 7: others 0..5; gap at 1 → slots [0, gap, 1 | 2, 3, 4 | 5].
  const d = displayWithGap([W, W, W, W, W, W, W], 6, 1, width);

  it("left/right one place, within the ends", () => {
    expect(moveDropTarget(d, 1, "ArrowLeft", 1)).toBe(0);
    expect(moveDropTarget(d, 1, "ArrowRight", 1)).toBe(2);
    expect(moveDropTarget(displayWithGap([W, W, W], 2, 0, width), 0, "ArrowLeft", 1)).toBe(0);
    expect(moveDropTarget(displayWithGap([W, W, W], 0, 2, width), 2, "ArrowRight", 1)).toBe(2);
  });

  it("up/down: the closest place on the next shelf; Home/End", () => {
    // Gap center 42 + 20 = 62: on shelf 1 the closest edge is 42 (before its 2nd book, 3).
    expect(moveDropTarget(d, 1, "ArrowDown", 1)).toBe(3);
    expect(moveDropTarget(d, 1, "ArrowUp", 1)).toBe(1);
    expect(moveDropTarget(d, 1, "Home", 1)).toBe(0);
    expect(moveDropTarget(d, 1, "End", 1)).toBe(6);
  });
});

describe("planShelfMove / applyShelfMove", () => {
  const books: ShelfOrdered[] = [10, 20, 30, 40, 50].map((id, i) => ({ id, shelf_order: i + 1 }));
  const order = (list: ShelfOrdered[]) => list.slice().sort((a, b) => a.shelf_order - b.shelf_order).map((b) => b.id);

  it("moving earlier: it takes the place, the books it passes shift down by one", () => {
    const move = planShelfMove(books, 40, 1)!;
    expect(move).toEqual({ id: 40, to: 2, lo: 2, hi: 3, delta: 1 });
    expect(order(applyShelfMove(books, move))).toEqual([10, 40, 20, 30, 50]);
  });

  it("moving later and to the end", () => {
    expect(order(applyShelfMove(books, planShelfMove(books, 20, 3)!))).toEqual([10, 30, 40, 20, 50]);
    const end = planShelfMove(books, 20, 4)!;
    expect(end).toEqual({ id: 20, to: 5, lo: 3, hi: 5, delta: -1 });
    expect(order(applyShelfMove(books, end))).toEqual([10, 30, 40, 50, 20]);
    expect(order(applyShelfMove(books, planShelfMove(books, 50, 0)!))).toEqual([50, 10, 20, 30, 40]);
  });

  it("staying in place, or an unknown book: no move", () => {
    expect(planShelfMove(books, 30, 2)).toBeNull();
    expect(planShelfMove(books, 50, 4)).toBeNull();
    expect(planShelfMove(books, 99, 0)).toBeNull();
  });

  it("only the books passed change; gaps in the numbering are fine", () => {
    const gappy: ShelfOrdered[] = [
      { id: 1, shelf_order: 3 },
      { id: 2, shelf_order: 7 },
      { id: 3, shelf_order: 8 },
      { id: 4, shelf_order: 20 },
    ];
    const moved = applyShelfMove(gappy, planShelfMove(gappy, 1, 2)!);
    expect(order(moved)).toEqual([2, 3, 1, 4]);
    expect(new Set(moved.map((b) => b.shelf_order)).size).toBe(4);
    expect(moved.find((b) => b.id === 4)!.shelf_order).toBe(20);
    const sorted = moved.slice().sort((a, b) => a.shelf_order - b.shelf_order);
    const back = applyShelfMove(moved, planShelfMove(sorted, 4, 0)!);
    expect(order(back)).toEqual([4, 2, 3, 1]);
    expect(new Set(back.map((b) => b.shelf_order)).size).toBe(4);
  });
});
