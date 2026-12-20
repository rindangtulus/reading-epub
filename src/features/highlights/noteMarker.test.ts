import { describe, expect, it } from "vitest";
import { NOTE_ICON_SIZE, noteIconBox, noteIconColors, type Rect } from "./noteMarker";
import { contrastRatio, fromHex } from "../../lib/color";
import { HIGHLIGHT_COLORS } from "./highlightColors";
import { THEME_IDS } from "../settings/reading/themes";

const line = (left: number, right: number, top: number): Rect => ({ left, right, top, bottom: top + 24 });

describe("noteIconBox", () => {
  const first = line(300, 600, 100);
  const last = line(49, 200, 124);

  it("sits in the margin right of the column, level with the first line", () => {
    const b = noteIconBox(first, last, { column: { left: 49, right: 669 }, space: 49, rtl: false });
    expect(b.x).toBeGreaterThan(669);
    expect(b.x + b.size).toBeLessThanOrEqual(669 + 49);
    expect(b.y + b.size / 2).toBe(112);
  });

  it("stays close to the text in a wide margin (scrolled mode)", () => {
    const b = noteIconBox(first, last, { column: { left: 200, right: 900 }, space: 400, rtl: false });
    expect(b.x - 900).toBeLessThanOrEqual(14);
  });

  it("goes in the left margin for right-to-left text", () => {
    const b = noteIconBox(first, last, { column: { left: 49, right: 669 }, space: 49, rtl: true });
    expect(b.x + b.size).toBeLessThan(49);
    expect(b.x).toBeGreaterThanOrEqual(0);
  });

  it("sits on the end of the highlight when the margin has no room", () => {
    for (const layout of [{ column: { left: 0, right: 700 }, space: 0, rtl: false }, null]) {
      const b = noteIconBox(first, last, layout);
      expect(b.x).toBeGreaterThan(last.right - NOTE_ICON_SIZE);
      expect(b.x).toBeLessThan(last.right);
      expect(b.y).toBe(last.top - NOTE_ICON_SIZE / 2);
    }
  });
});

describe("noteIconColors", () => {
  it("draws lines that stand out on the icon (≥ 3:1, non-text) in every theme and color", () => {
    for (const theme of THEME_IDS)
      for (const color of HIGHLIGHT_COLORS) {
        const { fill, ink } = noteIconColors(theme, color);
        expect(contrastRatio(fromHex(fill), fromHex(ink)), `${theme}/${color}`).toBeGreaterThanOrEqual(3);
      }
  });
});
