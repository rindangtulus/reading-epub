/**
 * Fonts of the "Aa" panel (CLAUDE.md "Daftar font"). The OFL fonts are bundled in
 * src/assets/fonts/<id>/ (latin + latin-ext subsets from Fontsource, with each OFL.txt); Times
 * and Verdana are not free fonts, so they come from the system with free look-alike fallbacks.
 */
export type ReaderFontId =
  | "pt-serif"
  | "pt-sans"
  | "noto-serif"
  | "noto-sans"
  | "montserrat"
  | "literata"
  | "times"
  | "verdana";

/** "Bawaan buku": the book's own fonts; no font rule is written. */
export const PUBLISHER_FONT = "publisher";
export type FontChoice = typeof PUBLISHER_FONT | ReaderFontId;

export interface FontFace {
  /** URL as served by the app (relative to it; made absolute for the book's iframes). */
  url: string;
  style: "normal" | "italic";
  /** "400", "700", or a variable font's range such as "100 900". */
  weight: string;
  unicodeRange: string;
}

export interface ReaderFont {
  id: ReaderFontId;
  label: string;
  /** font-family value: the font, then fallbacks. */
  stack: string;
  /** Bundled faces; empty for system fonts. */
  faces: readonly FontFace[];
}

/** Unicode ranges of Fontsource's subsets (identical for all six fonts). */
const SUBSET_RANGES: Readonly<Record<string, string>> = {
  latin:
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329," +
    "U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
  "latin-ext":
    "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329," +
    "U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
};

/** Weight range of each variable font's wght axis. */
const VARIABLE_WEIGHTS: Readonly<Partial<Record<ReaderFontId, string>>> = {
  "noto-serif": "100 900",
  "noto-sans": "100 900",
  montserrat: "100 900",
  literata: "200 900",
};

const FILES = import.meta.glob<string>("../../../assets/fonts/*/*.woff2", {
  eager: true,
  query: "?url",
  import: "default",
});

/** Faces of a bundled font, from its files: <id>-<subset>-<400|700|wght>-<normal|italic>.woff2. */
function bundledFaces(id: ReaderFontId): FontFace[] {
  const faces: FontFace[] = [];
  const pattern = new RegExp(`/${id}/${id}-(latin|latin-ext)-(400|700|wght)-(normal|italic)\\.woff2$`);
  for (const [path, url] of Object.entries(FILES)) {
    const m = pattern.exec(path);
    if (!m) continue;
    const [, subset, weight, style] = m;
    faces.push({
      url,
      style: style as FontFace["style"],
      weight: weight === "wght" ? (VARIABLE_WEIGHTS[id] ?? "100 900") : weight,
      unicodeRange: SUBSET_RANGES[subset],
    });
  }
  return faces;
}

const bundled = (id: ReaderFontId, label: string, generic: "serif" | "sans-serif"): ReaderFont => ({
  id,
  label,
  stack: `"${label}", ${generic}`,
  faces: bundledFaces(id),
});

/** In the panel's order. */
export const READER_FONTS: readonly ReaderFont[] = [
  bundled("pt-serif", "PT Serif", "serif"),
  bundled("pt-sans", "PT Sans", "sans-serif"),
  bundled("noto-serif", "Noto Serif", "serif"),
  bundled("noto-sans", "Noto Sans", "sans-serif"),
  bundled("montserrat", "Montserrat", "sans-serif"),
  bundled("literata", "Literata", "serif"),
  { id: "times", label: "Times", stack: '"Times New Roman", Times, "Tinos", serif', faces: [] },
  { id: "verdana", label: "Verdana", stack: 'Verdana, "DejaVu Sans", sans-serif', faces: [] },
];

export const isFontChoice = (v: unknown): v is FontChoice =>
  v === PUBLISHER_FONT || READER_FONTS.some((f) => f.id === v);
