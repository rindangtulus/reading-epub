/** Pure color helpers for book spines and cover placeholders. */

export type Rgb = readonly [number, number, number];

/** Text colors used on spines: white, or the light theme's text color. */
export const LIGHT_TEXT = "#FFFFFF";
export const DARK_TEXT = "#1A1A1A";

export function toHex([r, g, b]: Rgb): string {
  const h = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function fromHex(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`Invalid hex color: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** WCAG 2.x relative luminance, 0 (black) .. 1 (white). */
export function relativeLuminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colors, 1 .. 21. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The spine text color (white or dark) with the higher contrast on `background`. */
export function readableTextColor(background: string): string {
  const bg = fromHex(background);
  return contrastRatio(bg, fromHex(LIGHT_TEXT)) >= contrastRatio(bg, fromHex(DARK_TEXT))
    ? LIGHT_TEXT
    : DARK_TEXT;
}

/**
 * Dominant color of an RGBA pixel buffer (e.g. a small canvas sample of a cover).
 * Colors are bucketed at 4 bits per channel; each pixel's vote is weighted by its saturation,
 * so a colorful cover isn't reduced to its white page margin. Returns the average color of the
 * winning bucket, or null when there are no opaque pixels.
 */
export function dominantColor(pixels: ArrayLike<number>): string | null {
  const buckets = new Map<number, { weight: number; r: number; g: number; b: number; n: number }>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    if (pixels[i + 3] < 128) continue; // transparent
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const saturation = max === 0 ? 0 : (max - min) / max;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key) ?? { weight: 0, r: 0, g: 0, b: 0, n: 0 };
    bucket.weight += 0.2 + saturation; // grey still counts, color counts more
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    bucket.n += 1;
    buckets.set(key, bucket);
  }
  let best: { weight: number; r: number; g: number; b: number; n: number } | undefined;
  for (const bucket of buckets.values()) if (!best || bucket.weight > best.weight) best = bucket;
  return best ? toHex([best.r / best.n, best.g / best.n, best.b / best.n]) : null;
}

/** 32-bit FNV-1a hash; stable across runs, used to derive colors and sizes from ids/titles. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** A muted, book-like color derived from text (for books without a cover). */
export function colorFromText(text: string): string {
  const h = hashString(text);
  const hue = h % 360;
  const saturation = 0.35 + ((h >>> 9) % 20) / 100; // 0.35 .. 0.54
  let lightness = 0.24 + ((h >>> 17) % 12) / 100; // 0.24 .. 0.35
  let color = toHex(hslToRgb(hue, saturation, lightness));
  // Bright hues (yellow, green) need to be darker before white text reads well on them.
  while (readableTextColor(color) !== LIGHT_TEXT && lightness > 0.1) {
    lightness -= 0.02;
    color = toHex(hslToRgb(hue, saturation, lightness));
  }
  return color;
}
