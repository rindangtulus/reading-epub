import { describe, expect, it } from "vitest";
import { countWords, EDGE_MARGIN, fromFrame, placePopup, TEXT_GAP, visibleUnion } from "./popupPlacement";

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
const viewport = { width: 1200, height: 800 };
const popup = { width: 300, height: 44 };

describe("visibleUnion", () => {
  const clip = box(0, 48, 1200, 768);

  it("joins the visible lines of a selection", () => {
    expect(visibleUnion([box(100, 200, 500, 220), box(80, 220, 300, 240)], clip)).toEqual(box(80, 200, 500, 240));
  });

  it("leaves out lines in columns off screen and empty boxes", () => {
    const lines = [box(900, 700, 1100, 720), box(1300, 60, 1600, 80), box(400, 300, 400, 320)];
    expect(visibleUnion(lines, clip)).toEqual(box(900, 700, 1100, 720));
  });

  it("cuts lines at the edge of the reading area", () => {
    expect(visibleUnion([box(1100, 300, 1400, 320)], clip)).toEqual(box(1100, 300, 1200, 320));
  });

  it("is null when nothing is visible", () => {
    expect(visibleUnion([box(1300, 60, 1600, 80)], clip)).toBeNull();
    expect(visibleUnion([], clip)).toBeNull();
  });
});

describe("fromFrame", () => {
  it("moves and scales a box from inside an iframe to the window", () => {
    expect(fromFrame(box(10, 20, 30, 40), box(100, 50, 600, 850), 1, 1)).toEqual(box(110, 70, 130, 90));
    expect(fromFrame(box(10, 20, 30, 40), box(100, 50, 600, 850), 0.5, 0.5)).toEqual(box(105, 60, 115, 70));
  });
});

describe("placePopup", () => {
  it("centers the popup above the selection", () => {
    expect(placePopup(box(500, 300, 700, 320), popup, viewport)).toEqual({
      left: 450,
      top: 300 - TEXT_GAP - 44,
      side: "above",
    });
  });

  it("goes below when there is no room above", () => {
    const p = placePopup(box(500, 30, 700, 50), popup, viewport);
    expect(p).toEqual({ left: 450, top: 50 + TEXT_GAP, side: "below" });
  });

  it("never leaves the window", () => {
    expect(placePopup(box(0, 300, 40, 320), popup, viewport).left).toBe(EDGE_MARGIN);
    expect(placePopup(box(1180, 300, 1200, 320), popup, viewport).left).toBe(1200 - EDGE_MARGIN - 300);
    // taller than the window: pinned inside it
    const tall = placePopup(box(100, 20, 600, 790), popup, viewport);
    expect(tall.top).toBe(800 - EDGE_MARGIN - 44);
    const tiny = placePopup(box(100, 20, 600, 790), popup, { width: 1200, height: 40 });
    expect(tiny.top).toBe(EDGE_MARGIN);
  });
});

describe("countWords", () => {
  it("counts words separated by any white space", () => {
    expect(countWords("  hujan  ")).toBe(1);
    expect(countWords("angin berhembus\ndari arah")).toBe(4);
    expect(countWords("")).toBe(0);
  });
});
