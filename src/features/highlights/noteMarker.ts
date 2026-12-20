import { Overlayer } from "foliate-js/overlayer.js";
import { THEMES, type ThemeId } from "../settings/reading/themes";
import { highlightPaint, type HighlightColor } from "./highlightColors";

/** Side of the note icon, in CSS px of the book page. */
export const NOTE_ICON_SIZE = 16;
/** Distance from the text column to the icon, at most (it stays close to the text it marks). */
const MAX_OFFSET = 14;

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface IconBox {
  x: number;
  y: number;
  size: number;
}

/** The text column a highlight starts in, and the free space beside it on the line's end side. */
export interface ColumnSpace {
  column: Pick<Rect, "left" | "right">;
  /** Width of the margin beside the column (right for left-to-right text, left otherwise). */
  space: number;
  rtl: boolean;
}

/**
 * Where the note icon of a highlight goes: in the page margin beside its text column, level with
 * its first line. Without room in the margin (a 0% margin, vertical text), it sits on the end of
 * the highlight instead, raised half its height.
 */
export function noteIconBox(first: Rect, last: Rect, layout: ColumnSpace | null, size = NOTE_ICON_SIZE): IconBox {
  const y = Math.max(0, (first.top + first.bottom) / 2 - size / 2);
  if (layout && layout.space >= size + 4) {
    const offset = Math.min(layout.space / 2, MAX_OFFSET + size / 2);
    const center = layout.rtl ? layout.column.left - offset : layout.column.right + offset;
    return { x: center - size / 2, y, size };
  }
  const rtl = layout?.rtl ?? false;
  return {
    x: Math.max(0, rtl ? last.left - size * 0.75 : last.right - size * 0.25),
    y: Math.max(0, last.top - size / 2),
    size,
  };
}

/** The column (body fragment) holding `rect` and the margin beside it, or null (vertical text). */
export function columnSpaceOf(doc: Document, rect: Rect): ColumnSpace | null {
  const html = doc.documentElement;
  const style = doc.defaultView?.getComputedStyle(html);
  if (!style || !doc.body || style.writingMode.startsWith("vertical")) return null;
  const rtl = doc.defaultView?.getComputedStyle(doc.body).direction === "rtl";
  const fragments = Array.from(doc.body.getClientRects());
  const mid = (rect.left + rect.right) / 2;
  const column =
    fragments.find((f) => mid >= f.left && mid <= f.right) ??
    fragments.find((f) => rect.left >= f.left - 1 && rect.left <= f.right + 1);
  if (!column) return null;
  // Columns (paginated): each page keeps half the column gap on either side of its text.
  // Scrolled: the body is centered; the margin is what lies beside it.
  const paginated = style.columnWidth !== "auto";
  const space = paginated
    ? (parseFloat(style.columnGap) || 0) / 2
    : rtl
      ? column.left
      : html.clientWidth - column.right;
  return { column: { left: column.left, right: column.right }, space, rtl };
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** Colors of the note icon: the highlight's color, lines that stand out on it. */
export function noteIconColors(theme: ThemeId, color: HighlightColor): { fill: string; ink: string } {
  return { fill: highlightPaint(theme, color).fill, ink: theme === "dark" ? THEMES.dark.bg : THEMES[theme].text };
}

function iconElement({ x, y, size }: IconBox, colors: { fill: string; ink: string }): SVGGElement {
  const g = document.createElementNS(SVG_NS, "g");
  g.setAttribute("data-note-icon", "");
  const box = document.createElementNS(SVG_NS, "rect");
  Object.entries({ x, y, width: size, height: size, rx: 3, fill: colors.fill, stroke: colors.ink, "stroke-opacity": 0.55 })
    .forEach(([k, v]) => box.setAttribute(k, String(v)));
  g.append(box);
  // Three text lines: "a note".
  for (const [i, w] of [0.56, 0.56, 0.36].entries()) {
    const line = document.createElementNS(SVG_NS, "line");
    const ly = y + size * (0.32 + i * 0.19);
    Object.entries({ x1: x + size * 0.22, x2: x + size * (0.22 + w), y1: ly, y2: ly, stroke: colors.ink, "stroke-width": 1.3, "stroke-linecap": "round" })
      .forEach(([k, v]) => line.setAttribute(k, String(v)));
    g.append(line);
  }
  return g;
}

/** Note icons on screen, per page document: what a click there opens. */
const iconsByDoc = new WeakMap<Document, Map<string, IconBox>>();

/** The highlight (its CFI) whose note icon is at (x, y) in `doc`, if any. */
export function noteIconAt(doc: Document, x: number, y: number): string | null {
  for (const [cfi, b] of iconsByDoc.get(doc) ?? []) {
    // A little larger than drawn: it is small.
    if (x >= b.x - 3 && x <= b.x + b.size + 3 && y >= b.y - 3 && y <= b.y + b.size + 3) return cfi;
  }
  return null;
}

export interface HighlightDrawOptions {
  [key: string]: unknown;
  fill: string;
  /** The page document and the highlight's CFI: where a click on its note icon is looked up. */
  doc: Document;
  cfi: string;
  /** Colors of the note icon; null for a highlight without a note (no icon). */
  iconColors: { fill: string; ink: string } | null;
}

/**
 * Draws a highlight for the foliate-js overlayer, with a note icon in the margin when it has a
 * note. The overlayer calls it again on every layout change, so the icon follows its text.
 * Callers of noteIconAt check that the highlight still exists: a deleted one leaves its entry.
 */
export function drawHighlight(rects: DOMRectList, options?: Record<string, unknown>): SVGElement {
  const { fill, doc, cfi, iconColors } = options as HighlightDrawOptions;
  const g = document.createElementNS(SVG_NS, "g");
  g.append(Overlayer.highlight(rects, { color: fill }));
  const icons = iconsByDoc.get(doc) ?? new Map<string, IconBox>();
  iconsByDoc.set(doc, icons);
  icons.delete(cfi);
  const list = Array.from(rects).filter((r) => r.width > 0 && r.height > 0);
  if (iconColors && list.length) {
    const first = list[0];
    const box = noteIconBox(first, list[list.length - 1], columnSpaceOf(doc, first));
    icons.set(cfi, box);
    g.append(iconElement(box, iconColors));
  }
  return g;
}
