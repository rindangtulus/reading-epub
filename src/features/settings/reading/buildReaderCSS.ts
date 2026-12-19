import { PUBLISHER_FONT, type ReaderFont } from "./readerFonts";
import type { ReadingSettings } from "./readingSettings";
import { THEMES } from "./themes";

/**
 * Rules sit in a cascade layer: an `!important` declaration in a layer beats every unlayered
 * `!important` of the book's own CSS, whatever its selector, so a setting always applies.
 */
const LAYER = "reading-settings";

/** Code keeps its monospace font; SVG and MathML keep theirs. */
const KEEP_FONT = "pre, pre *, code, code *, kbd, kbd *, samp, samp *, tt, tt *, svg, svg *, math, math *";

const quote = (s: string) => `"${s.replace(/["\\]/g, "\\$&")}"`;

/** @font-face rules of a bundled font, with URLs made absolute against `baseUrl`. */
export function fontFaceCSS(font: ReaderFont, baseUrl: string): string {
  const family = quote(font.label);
  return font.faces
    .map(
      (face) =>
        `@font-face { font-family: ${family}; font-style: ${face.style}; font-weight: ${face.weight}; ` +
        `font-display: swap; src: url(${quote(new URL(face.url, baseUrl).href)}) format("woff2"); ` +
        `unicode-range: ${face.unicodeRange}; }`,
    )
    .join("\n");
}

function themeCSS(settings: ReadingSettings): string {
  const t = THEMES[settings.theme];
  const rules = [
    `html { color-scheme: ${t.colorScheme}; }`,
    `html, body { background-color: ${t.bg} !important; color: ${t.text} !important; }`,
  ];
  if (t.colorScheme === "dark") {
    // Publishers often color text black, unreadable on a dark page: use the theme's colors
    // throughout (images are left alone).
    rules.push(
      "body * { color: inherit !important; background-color: transparent !important; }",
      `body a:any-link, body a:any-link * { color: ${t.accent} !important; }`,
    );
  }
  return rules.join("\n");
}

function fontCSS(font: ReaderFont): string {
  return `html, body, body *:not(${KEEP_FONT}) { font-family: ${font.stack} !important; }`;
}

/**
 * The CSS injected into book pages (renderer.setStyles) for the reading settings. Pure: the
 * same settings give the same CSS. A setting at "Bawaan buku" writes no rule at all.
 *
 * @param fonts the font catalog (READER_FONTS)
 * @param baseUrl the app's URL, for absolute font URLs: book pages are blob: documents
 */
export function buildReaderCSS(
  settings: ReadingSettings,
  fonts: readonly ReaderFont[],
  baseUrl: string,
): string {
  const font = settings.font === PUBLISHER_FONT ? undefined : fonts.find((f) => f.id === settings.font);
  const faces = font ? fontFaceCSS(font, baseUrl) : "";
  const rules = [themeCSS(settings), font ? fontCSS(font) : ""].filter(Boolean).join("\n");
  return [faces, `@layer ${LAYER} {\n${rules}\n}`].filter(Boolean).join("\n");
}
