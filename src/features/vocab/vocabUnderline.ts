import { THEMES, type ThemeId } from "../settings/reading/themes";
import { mergeLineRects } from "../reader/useBookSearch";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Keys of Vocab marks in a page's overlayer, apart from annotations (keyed by their CFI). */
export const VOCAB_MARK_PREFIX = "vocab:";

/** Thickness and dash pattern of the line (CSS px of the book page). */
export const UNDERLINE_WIDTH = 1;
export const UNDERLINE_DASH = "3 2";

/** The underline's color: the theme's muted text color (a line, so it needs 3:1 on the page). */
export const underlineColor = (theme: ThemeId) => THEMES[theme].muted;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface UnderlineOptions {
  [key: string]: unknown;
  color: string;
  /** Vertical writing: the line goes beside the text, on its right. */
  vertical: boolean;
  /** Where a click looks the word up: the page document, the mark's key, the word, its text. */
  doc: Document;
  key: string;
  vocabId: number;
  range: Range;
}

/** A word marked on a page: what a click there opens. */
export interface MarkedWord {
  vocabId: number;
  range: Range;
}

/** Marks on screen per page document, with their boxes as last drawn. */
const marksByDoc = new WeakMap<Document, Map<string, MarkedWord & { boxes: Box[] }>>();

/** The lines of one mark: one per line of text, a word split over two text nodes as one. */
export function underlineSegments(rects: readonly Box[], vertical: boolean) {
  return mergeLineRects(rects).map((r) =>
    vertical
      ? { x1: r.right - UNDERLINE_WIDTH / 2, y1: r.top, x2: r.right - UNDERLINE_WIDTH / 2, y2: r.bottom }
      : { x1: r.left, y1: r.bottom - UNDERLINE_WIDTH / 2, x2: r.right, y2: r.bottom - UNDERLINE_WIDTH / 2 },
  );
}

/**
 * Draws a saved word's thin dashed underline for the foliate-js overlayer (the book's DOM is not
 * touched). Called again on every layout change, so the line and the click area follow the text.
 */
export function drawVocabUnderline(rects: DOMRectList, options?: Record<string, unknown>): SVGElement {
  const { color, vertical, doc, key, vocabId, range } = options as UnderlineOptions;
  const boxes = Array.from(rects, (r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }));
  const g = document.createElementNS(SVG_NS, "g");
  g.setAttribute("data-vocab-mark", "");
  for (const s of underlineSegments(boxes, vertical)) {
    const line = document.createElementNS(SVG_NS, "line");
    Object.entries({ ...s, stroke: color, "stroke-width": UNDERLINE_WIDTH, "stroke-dasharray": UNDERLINE_DASH })
      .forEach(([k, v]) => line.setAttribute(k, String(v)));
    g.append(line);
  }
  const marks = marksByDoc.get(doc) ?? new Map();
  marksByDoc.set(doc, marks);
  marks.set(key, { vocabId, range, boxes });
  return g;
}

/** Forgets the click areas of marks taken off a page. */
export function forgetMarks(doc: Document, keys: Iterable<string>): void {
  const marks = marksByDoc.get(doc);
  if (marks) for (const k of keys) marks.delete(k);
}

/** The marked word at (x, y) of a page, in the page's coordinates (a little below the line too). */
export function markedWordAt(doc: Document, x: number, y: number): MarkedWord | null {
  for (const m of marksByDoc.get(doc)?.values() ?? []) {
    for (const b of m.boxes) {
      if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom + 2) return { vocabId: m.vocabId, range: m.range };
    }
  }
  return null;
}
