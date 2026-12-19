import { fromHex, toHex, type Rgb } from "../../lib/color";
import { THEMES, type ThemeId } from "../settings/reading/themes";

/** The five highlight colors of CLAUDE.md, in the popup's order. */
export const HIGHLIGHT_COLORS = ["yellow", "green", "blue", "pink", "purple"] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export const HIGHLIGHT_COLOR_LABELS: Readonly<Record<HighlightColor, string>> = {
  yellow: "Kuning",
  green: "Hijau",
  blue: "Biru",
  pink: "Merah muda",
  purple: "Ungu",
};

export const DEFAULT_HIGHLIGHT_COLOR: HighlightColor = "yellow";

export function isHighlightColor(v: unknown): v is HighlightColor {
  return HIGHLIGHT_COLORS.includes(v as HighlightColor);
}

/**
 * How a highlight is painted over the text (the foliate-js overlayer draws over the page).
 * Light and Sepia multiply a bright color into the page, so the text stays as dark as it was.
 * Dark lays a dimmer color over the page at low opacity: still visible, and the light text stays
 * readable.
 */
export interface HighlightPaint {
  fill: string;
  opacity: number;
  blend: "multiply" | "normal";
}

const BRIGHT: Readonly<Record<HighlightColor, string>> = {
  yellow: "#ffd43b",
  green: "#8ce99a",
  blue: "#74c0fc",
  pink: "#faa2c1",
  purple: "#b197fc",
};

const DIM: Readonly<Record<HighlightColor, string>> = {
  yellow: "#c9a227",
  green: "#4f9d5d",
  blue: "#4a86c5",
  pink: "#c25f87",
  purple: "#8a6fd1",
};

const LIGHT_OPACITY = 0.55;
const DARK_OPACITY = 0.35;

export function highlightPaint(theme: ThemeId, color: HighlightColor): HighlightPaint {
  return theme === "dark"
    ? { fill: DIM[color], opacity: DARK_OPACITY, blend: "normal" }
    : { fill: BRIGHT[color], opacity: LIGHT_OPACITY, blend: "multiply" };
}

/** The color a swatch in the popup shows: what the highlight looks like on that theme's page. */
export function swatchColor(theme: ThemeId, color: HighlightColor): string {
  return toHex(paintOver(fromHex(THEMES[theme].bg), highlightPaint(theme, color)));
}

/** A page color `under` with the highlight painted over it (sRGB, as browsers composite). */
export function paintOver(under: Rgb, { fill, opacity, blend }: HighlightPaint): Rgb {
  const c = fromHex(fill);
  return under.map((u, i) => {
    const mixed = blend === "multiply" ? (u * c[i]) / 255 : c[i];
    return u * (1 - opacity) + mixed * opacity;
  }) as unknown as Rgb;
}

/** Text and background of highlighted text in a theme, as rendered (for the contrast tests). */
export function highlightedTextColors(theme: ThemeId, color: HighlightColor): { text: Rgb; background: Rgb } {
  const paint = highlightPaint(theme, color);
  const t = THEMES[theme];
  return { text: paintOver(fromHex(t.text), paint), background: paintOver(fromHex(t.bg), paint) };
}
