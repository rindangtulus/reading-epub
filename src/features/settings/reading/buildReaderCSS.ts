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
    // Selected text: the theme's selection color behind it; the text keeps its own color.
    `::selection { background-color: ${t.selection} !important; }`,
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
 * Paragraphs the book clearly lays out on purpose (centered titles, dedications, poems, right-
 * aligned signatures): alignment and indent settings leave them alone.
 */
const PLACED = '[class*="center" i], [class*="centre" i], [class*="right" i], [align], [style*="text-align" i]';
const TEXT_BLOCKS = "p, li, blockquote, dd, dt";

/** Decimal for CSS: at most 2 decimals, no trailing zeros (1.5, 0.25, 2). */
const num = (n: number) => String(Number(n.toFixed(2)));

function textCSS(s: ReadingSettings): string {
  const rules = [
    // Font size on the root: em/rem/% sizes of the book scale with it; body follows it.
    `html { font-size: ${num(s.fontSize)}px !important; }`,
    "body { font-size: 1rem !important; }",
    `body, body :not(rt, rp, svg *, math *) { line-height: ${num(s.lineHeight)} !important; }`,
  ];
  if (s.paragraphSpacing > 0) {
    rules.push(`body p { margin-block: 0 ${num(s.paragraphSpacing)}em !important; }`);
  }
  if (s.indent !== null) {
    rules.push(`body p:not(${PLACED}) { text-indent: ${num(s.indent)}em !important; }`);
  }
  if (s.textAlign !== "publisher") {
    rules.push(`body :is(${TEXT_BLOCKS}):not(${PLACED}) { text-align: ${s.textAlign} !important; }`);
  }
  // Hyphenation follows the document's lang (set from the book's language when it has none).
  const hyphens = s.hyphenation ? "auto" : "manual";
  rules.push(
    `body, body :is(${TEXT_BLOCKS}, div) { -webkit-hyphens: ${hyphens} !important; hyphens: ${hyphens} !important; }`,
  );
  return rules.join("\n");
}

/**
 * The CSS injected into book pages (renderer.setStyles) for the reading settings: theme, font
 * and text (size, spacing, alignment, hyphenation). Page layout (margin, columns, scrolling) is
 * set on the paginator instead, see paginatorLayout. Pure: the same settings give the same CSS.
 * A setting at "Bawaan buku" writes no rule at all.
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
  const rules = [themeCSS(settings), font ? fontCSS(font) : "", textCSS(settings)].filter(Boolean).join("\n");
  return [faces, `@layer ${LAYER} {\n${rules}\n}`].filter(Boolean).join("\n");
}
