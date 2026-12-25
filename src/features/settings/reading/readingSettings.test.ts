import { describe, expect, it } from "vitest";
import globalCss from "../../../styles/global.css?raw";
import { READER_FONTS } from "./readerFonts";
import { DEFAULT_READING_SETTINGS, parseReadingSettings } from "./readingSettings";
import { THEME_IDS, THEMES } from "./themes";
import { contrastRatio, fromHex } from "../../../lib/color";

const LICENSES = import.meta.glob<string>("../../../assets/fonts/*/OFL.txt", {
  eager: true,
  query: "?raw",
  import: "default",
});

describe("parseReadingSettings", () => {
  it("keeps valid values", () => {
    const stored = {
      theme: "dark", font: "literata", fontSize: 22, lineHeight: 1.8, margin: 10, paragraphSpacing: 0.5,
      indent: 1.5, textAlign: "left", hyphenation: false, pageLayout: "spread", flow: "scrolled",
      cornerProgress: false, chapterMarkers: false, highlightMarkers: false, timeLeft: true, timeLeftScope: "book",
    };
    expect(parseReadingSettings(stored)).toEqual(stored);
  });

  it("falls back per field for missing or invalid values", () => {
    expect(parseReadingSettings(undefined)).toEqual(DEFAULT_READING_SETTINGS);
    expect(parseReadingSettings("dark")).toEqual(DEFAULT_READING_SETTINGS);
    // A value saved by Fase 3b (theme and font only) keeps both and gets defaults for the rest.
    expect(parseReadingSettings({ theme: "sepia", font: "verdana" })).toEqual({
      ...DEFAULT_READING_SETTINGS, theme: "sepia", font: "verdana",
    });
    expect(parseReadingSettings({
      theme: "neon", font: "Comic Sans", fontSize: "18", lineHeight: Number.NaN, textAlign: "center",
      hyphenation: "yes", pageLayout: "triple", flow: "auto", indent: "1em",
      cornerProgress: 1, chapterMarkers: "on", highlightMarkers: null, timeLeft: "on", timeLeftScope: "page",
    })).toEqual(DEFAULT_READING_SETTINGS);
  });

  it("clamps numbers to their range and step", () => {
    const s = parseReadingSettings({ fontSize: 99, lineHeight: 1.53, margin: -4, paragraphSpacing: 0.6, indent: 2.8 });
    expect(s).toMatchObject({ fontSize: 36, lineHeight: 1.5, margin: 0, paragraphSpacing: 0.5, indent: 3 });
  });

  it("keeps an indent of 0 apart from the book's own indent (null)", () => {
    expect(parseReadingSettings({ indent: 0 }).indent).toBe(0);
    expect(parseReadingSettings({ indent: null }).indent).toBeNull();
    expect(parseReadingSettings({}).indent).toBeNull();
  });

  it("has the defaults of CLAUDE.md", () => {
    expect(DEFAULT_READING_SETTINGS).toEqual({
      theme: "light", font: "publisher", fontSize: 18, lineHeight: 1.5, margin: 6, paragraphSpacing: 0,
      indent: null, textAlign: "justify", hyphenation: true, pageLayout: "single", flow: "paginated",
      cornerProgress: true, chapterMarkers: true, highlightMarkers: true, timeLeft: false, timeLeftScope: "chapter",
    });
  });
});

describe("READER_FONTS", () => {
  it("lists the fonts of CLAUDE.md in the panel's order", () => {
    expect(READER_FONTS.map((f) => f.label)).toEqual([
      "PT Serif", "PT Sans", "Noto Serif", "Noto Sans", "Montserrat", "Literata", "Times", "Verdana",
    ]);
  });

  it("bundles regular, italic and bold for the OFL fonts, with their license", () => {
    for (const font of READER_FONTS.filter((f) => f.id !== "times" && f.id !== "verdana")) {
      const styles = new Set(font.faces.map((f) => f.style));
      expect(styles, font.id).toEqual(new Set(["normal", "italic"]));
      const weights = font.faces.map((f) => f.weight);
      expect(weights.some((w) => w === "700" || w.includes(" ")), font.id).toBe(true);
      expect(font.faces.length, font.id).toBeGreaterThanOrEqual(4); // latin + latin-ext
      expect(LICENSES[`../../../assets/fonts/${font.id}/OFL.txt`], font.id).toContain("SIL Open Font License");
    }
  });

  it("doesn't bundle Times or Verdana, and falls back to Tinos / DejaVu Sans", () => {
    const times = READER_FONTS.find((f) => f.id === "times");
    const verdana = READER_FONTS.find((f) => f.id === "verdana");
    expect(times?.faces).toEqual([]);
    expect(verdana?.faces).toEqual([]);
    expect(times?.stack).toMatch(/"Tinos", serif$/);
    expect(verdana?.stack).toMatch(/"DejaVu Sans", sans-serif$/);
  });
});

describe("THEMES", () => {
  it("match the CSS variables of the app UI in global.css", () => {
    const css = globalCss;
    for (const id of THEME_IDS) {
      const block = new RegExp(`\\[data-theme="${id}"\\]\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
      const vars = Object.fromEntries([...block.matchAll(/--theme-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim().toUpperCase()]));
      const t = THEMES[id];
      expect(vars, id).toEqual({
        bg: t.bg, text: t.text, panel: t.panel, border: t.border, muted: t.muted, accent: t.accent, "on-accent": t.onAccent,
        chart: t.chart,
      });
    }
  });

  it("chart bars stand out from the background (≥ 3:1, WCAG non-text contrast)", () => {
    for (const id of THEME_IDS) {
      const t = THEMES[id];
      expect(contrastRatio(fromHex(t.chart), fromHex(t.bg)), id).toBeGreaterThanOrEqual(3);
    }
  });
});
