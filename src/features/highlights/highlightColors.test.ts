import { describe, expect, it } from "vitest";
import { contrastRatio, fromHex, relativeLuminance } from "../../lib/color";
import { THEME_IDS, THEMES } from "../settings/reading/themes";
import {
  HIGHLIGHT_COLORS,
  highlightedTextColors,
  highlightPaint,
  isHighlightColor,
  paintOver,
  swatchColor,
} from "./highlightColors";

describe("highlight colors", () => {
  it("are the five colors of CLAUDE.md", () => {
    expect(HIGHLIGHT_COLORS).toEqual(["yellow", "green", "blue", "pink", "purple"]);
    expect(isHighlightColor("pink")).toBe(true);
    expect(isHighlightColor("red")).toBe(false);
  });

  it("keep highlighted text readable in every theme (WCAG AA, 4.5:1)", () => {
    for (const theme of THEME_IDS) {
      for (const color of HIGHLIGHT_COLORS) {
        const { text, background } = highlightedTextColors(theme, color);
        expect(contrastRatio(text, background), `${theme} / ${color}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("are visible on the page in every theme", () => {
    for (const theme of THEME_IDS) {
      const page = fromHex(THEMES[theme].bg);
      for (const color of HIGHLIGHT_COLORS) {
        const { background } = highlightedTextColors(theme, color);
        expect(contrastRatio(background, page), `${theme} / ${color}`).toBeGreaterThanOrEqual(1.15);
      }
    }
  });

  it("are dimmer on the dark theme than on the light one", () => {
    for (const color of HIGHLIGHT_COLORS) {
      const dark = relativeLuminance(fromHex(highlightPaint("dark", color).fill));
      const light = relativeLuminance(fromHex(highlightPaint("light", color).fill));
      expect(dark, color).toBeLessThan(light);
    }
  });

  it("multiplies into light pages and lays over dark ones", () => {
    expect(highlightPaint("light", "yellow").blend).toBe("multiply");
    expect(highlightPaint("sepia", "yellow").blend).toBe("multiply");
    expect(highlightPaint("dark", "yellow").blend).toBe("normal");
    // multiply leaves black as it is; normal blending lightens it
    expect(paintOver([0, 0, 0], highlightPaint("light", "yellow"))).toEqual([0, 0, 0]);
    expect(paintOver([0, 0, 0], highlightPaint("dark", "yellow"))[0]).toBeGreaterThan(0);
  });

  it("shows swatches as the highlight looks on the page", () => {
    expect(swatchColor("light", "yellow")).toMatch(/^#[0-9a-f]{6}$/);
    expect(swatchColor("dark", "blue")).not.toBe(swatchColor("light", "blue"));
  });
});
