import { describe, expect, it } from "vitest";
import { buildReaderCSS, fontFaceCSS } from "./buildReaderCSS";
import type { ReaderFont } from "./readerFonts";
import { DEFAULT_READING_SETTINGS, type ReadingSettings } from "./readingSettings";

const BASE = "http://tauri.localhost/";

const FONTS: readonly ReaderFont[] = [
  {
    id: "literata",
    label: "Literata",
    stack: '"Literata", serif',
    faces: [
      { url: "/assets/literata-latin-wght-normal.woff2", style: "normal", weight: "200 900", unicodeRange: "U+0000-00FF" },
      { url: "/assets/literata-latin-wght-italic.woff2", style: "italic", weight: "200 900", unicodeRange: "U+0000-00FF" },
    ],
  },
  { id: "times", label: "Times", stack: '"Times New Roman", Times, "Tinos", serif', faces: [] },
];

const css = (patch: Partial<ReadingSettings>) => buildReaderCSS({ ...DEFAULT_READING_SETTINGS, ...patch }, FONTS, BASE);

describe("buildReaderCSS", () => {
  it("writes no font rule at all for 'Bawaan buku'", () => {
    const out = css({ font: "publisher" });
    expect(out).not.toMatch(/font-family/);
    expect(out).not.toMatch(/@font-face/);
  });

  it("colors the page with the theme's background and text", () => {
    expect(css({ theme: "light" })).toContain("html, body { background-color: #FFFFFF !important; color: #1A1A1A !important; }");
    expect(css({ theme: "sepia" })).toContain("background-color: #F4ECD8 !important; color: #5B4636 !important;");
    expect(css({ theme: "dark" })).toContain("background-color: #1C1C1E !important; color: #D6D6D6 !important;");
  });

  it("forces theme colors on every element only in the dark theme", () => {
    const dark = css({ theme: "dark" });
    expect(dark).toContain("body * { color: inherit !important; background-color: transparent !important; }");
    expect(dark).toContain("body a:any-link, body a:any-link * { color: #5DB8DE !important; }");
    expect(dark).toContain("color-scheme: dark");
    for (const theme of ["light", "sepia"] as const) {
      expect(css({ theme })).not.toContain("body *");
      expect(css({ theme })).toContain("color-scheme: light");
    }
  });

  it("puts the rules in a cascade layer, so they beat the book's own !important", () => {
    expect(css({ font: "literata" })).toMatch(/@layer reading-settings \{\n[^]*font-family[^]*\n\}$/);
  });

  it("uses a bundled font with absolute URLs, keeping code in monospace", () => {
    const out = css({ font: "literata" });
    expect(out).toContain('src: url("http://tauri.localhost/assets/literata-latin-wght-normal.woff2") format("woff2")');
    expect(out.match(/@font-face/g)).toHaveLength(2);
    expect(out).toContain('font-family: "Literata", serif !important;');
    expect(out).toMatch(/body \*:not\(pre, pre \*, code, code \*[^)]*\) \{ font-family/);
  });

  it("uses a system font by name, without @font-face", () => {
    const out = css({ font: "times" });
    expect(out).not.toContain("@font-face");
    expect(out).toContain('font-family: "Times New Roman", Times, "Tinos", serif !important;');
  });

  it("is pure: the same settings give the same CSS", () => {
    const settings: ReadingSettings = { theme: "sepia", font: "literata" };
    const copy = { ...settings };
    expect(buildReaderCSS(settings, FONTS, BASE)).toBe(buildReaderCSS(settings, FONTS, BASE));
    expect(settings).toEqual(copy);
  });
});

describe("fontFaceCSS", () => {
  it("writes one rule per face with style, weight and unicode-range", () => {
    const out = fontFaceCSS(FONTS[0], "http://localhost:1430/");
    expect(out.split("\n")).toHaveLength(2);
    expect(out).toContain("font-style: italic; font-weight: 200 900;");
    expect(out).toContain("unicode-range: U+0000-00FF;");
    expect(out).toContain('url("http://localhost:1430/assets/literata-latin-wght-italic.woff2")');
  });
});
