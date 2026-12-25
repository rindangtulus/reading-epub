import { describe, expect, it } from "vitest";
import { contrastRatio, fromHex, type Rgb } from "../../../lib/color";
import { THEME_IDS, THEMES, type ThemePalette } from "./themes";

/**
 * WCAG AA for every color pair the UI draws (CLAUDE.md "Palet tema"): text ≥ 4.5:1, indicators
 * that aren't text (focus rings, toggles, progress bars, chart bars, tab underlines) ≥ 3:1.
 */
const TEXT = 4.5;
const NON_TEXT = 3;

/** `fg` at `alpha` over `under`, as a browser composites a Tailwind color/opacity class. */
const over = (fg: string, alpha: number, under: string): Rgb =>
  fromHex(fg).map((c, i) => c * alpha + fromHex(under)[i] * (1 - alpha)) as unknown as Rgb;

const ratio = (a: string | Rgb, b: string | Rgb) =>
  contrastRatio(typeof a === "string" ? fromHex(a) : a, typeof b === "string" ? fromHex(b) : b);

const surfaces = (t: ThemePalette) => ({ bg: t.bg, panel: t.panel, selected: t.selected });

describe.each(THEME_IDS)("theme %s", (id) => {
  const t = THEMES[id];

  it("text, muted text, accent text and error text are readable on every surface (≥ 4.5:1)", () => {
    for (const fg of ["text", "muted", "accent", "error"] as const) {
      for (const [name, surface] of Object.entries(surfaces(t))) {
        expect(ratio(t[fg], surface), `${fg} on ${name}`).toBeGreaterThanOrEqual(TEXT);
      }
    }
  });

  it("text on the accent, and on the delete buttons (theme background on the error color)", () => {
    expect(ratio(t.onAccent, t.accent), "onAccent on accent").toBeGreaterThanOrEqual(TEXT);
    expect(ratio(t.bg, t.error), "bg on error").toBeGreaterThanOrEqual(TEXT);
    // hover: bg-error/90
    expect(ratio(t.bg, over(t.error, 0.9, t.bg)), "bg on error/90").toBeGreaterThanOrEqual(TEXT);
    // "Cari ulang" hover: text-error on bg-error/10
    expect(ratio(t.error, over(t.error, 0.1, t.bg)), "error on error/10").toBeGreaterThanOrEqual(TEXT);
  });

  it("selected text stays readable on the selection color (≥ 4.5:1)", () => {
    expect(ratio(t.text, t.selection)).toBeGreaterThanOrEqual(TEXT);
  });

  it("accent indicators stand out from every surface and from the border (≥ 3:1)", () => {
    for (const [name, surface] of Object.entries({ ...surfaces(t), border: t.border })) {
      expect(ratio(t.accent, surface), `accent vs ${name}`).toBeGreaterThanOrEqual(NON_TEXT);
    }
  });

  it("the toggle's knob stands out, on and off (≥ 3:1)", () => {
    expect(ratio(t.onAccent, t.accent), "on: knob on accent").toBeGreaterThanOrEqual(NON_TEXT);
    expect(ratio(t.muted, t.panel), "off: muted knob on panel").toBeGreaterThanOrEqual(NON_TEXT);
  });
});
