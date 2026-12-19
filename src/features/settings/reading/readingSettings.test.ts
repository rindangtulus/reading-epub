import { describe, expect, it } from "vitest";
import globalCss from "../../../styles/global.css?raw";
import { READER_FONTS } from "./readerFonts";
import { DEFAULT_READING_SETTINGS, parseReadingSettings } from "./readingSettings";
import { THEME_IDS, THEMES } from "./themes";

const LICENSES = import.meta.glob<string>("../../../assets/fonts/*/OFL.txt", {
  eager: true,
  query: "?raw",
  import: "default",
});

describe("parseReadingSettings", () => {
  it("keeps valid values", () => {
    expect(parseReadingSettings({ theme: "dark", font: "literata" })).toEqual({ theme: "dark", font: "literata" });
  });

  it("falls back per field for missing or invalid values", () => {
    expect(parseReadingSettings(undefined)).toEqual(DEFAULT_READING_SETTINGS);
    expect(parseReadingSettings("dark")).toEqual(DEFAULT_READING_SETTINGS);
    expect(parseReadingSettings({ theme: "neon", font: "verdana", fontSize: 18 })).toEqual({
      theme: "light",
      font: "verdana",
    });
    expect(parseReadingSettings({ theme: "sepia", font: "Comic Sans" })).toEqual({ theme: "sepia", font: "publisher" });
  });

  it("defaults to the light theme and the book's own fonts (CLAUDE.md)", () => {
    expect(DEFAULT_READING_SETTINGS).toEqual({ theme: "light", font: "publisher" });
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
      });
    }
  });
});
