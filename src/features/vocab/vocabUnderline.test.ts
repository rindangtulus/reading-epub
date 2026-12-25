// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { contrastRatio, fromHex } from "../../lib/color";
import { THEME_IDS, THEMES } from "../settings/reading/themes";
import { HIGHLIGHT_COLORS, highlightPaint, paintOver } from "../highlights/highlightColors";
import { positionAt } from "./pageText";
import { underlineColor, underlineSegments, UNDERLINE_WIDTH } from "./vocabUnderline";

describe("underlineColor", () => {
  it("stands out from the page in every theme (3:1, a line rather than text)", () => {
    for (const theme of THEME_IDS) {
      expect(contrastRatio(fromHex(underlineColor(theme)), fromHex(THEMES[theme].bg))).toBeGreaterThanOrEqual(3);
    }
  });

  it("still stands out inside each of the five highlights, drawn under or over the highlight (3:1)", () => {
    for (const theme of THEME_IDS) {
      const line = fromHex(underlineColor(theme));
      const page = fromHex(THEMES[theme].bg);
      for (const color of HIGHLIGHT_COLORS) {
        const paint = highlightPaint(theme, color);
        const highlighted = paintOver(page, paint);
        expect(contrastRatio(paintOver(line, paint), highlighted), `${theme}/${color} under`).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(line, highlighted), `${theme}/${color} over`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe("underlineSegments", () => {
  const half = UNDERLINE_WIDTH / 2;

  it("one line under each line of text, a word split over two text nodes as one", () => {
    const rects = [
      { left: 10, top: 0, right: 20, bottom: 18 },
      { left: 20, top: 0, right: 34, bottom: 18 },
      { left: 0, top: 30, right: 12, bottom: 48 },
    ];
    expect(underlineSegments(rects, false)).toEqual([
      { x1: 10, y1: 18 - half, x2: 34, y2: 18 - half },
      { x1: 0, y1: 48 - half, x2: 12, y2: 48 - half },
    ]);
  });

  it("vertical text: beside the word, on its right", () => {
    expect(underlineSegments([{ left: 0, top: 5, right: 20, bottom: 40 }], true)).toEqual([
      { x1: 20 - half, y1: 5, x2: 20 - half, y2: 40 },
    ]);
  });
});

describe("positionAt", () => {
  const nodes = ["a", "b", "c"].map((n) => ({ n }) as unknown as Text);
  const block = { nodes, starts: [0, 5, 9] };

  it("finds the text node and the offset in it", () => {
    expect(positionAt(block, 3, "start")).toEqual({ node: nodes[0], offset: 3 });
    expect(positionAt(block, 7, "end")).toEqual({ node: nodes[1], offset: 2 });
    expect(positionAt(block, 12, "end")).toEqual({ node: nodes[2], offset: 3 });
  });

  it("at a boundary a start goes into the next node, an end stays in the one before", () => {
    expect(positionAt(block, 5, "start")).toEqual({ node: nodes[1], offset: 0 });
    expect(positionAt(block, 5, "end")).toEqual({ node: nodes[0], offset: 5 });
    expect(positionAt(block, 0, "end")).toEqual({ node: nodes[0], offset: 0 });
  });
});
