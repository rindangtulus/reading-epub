import type { TocItem, View } from "foliate-js/view.js";

const SHOW_TEXT = 4; // NodeFilter.SHOW_TEXT
const FOLLOWING = 4; // Node.DOCUMENT_POSITION_FOLLOWING

/**
 * Where a point lies in its section's text, 0–1: the share of the text before it. Used for the
 * progress bar's markers, where the section's own place comes from foliate-js (its size).
 * `offset` counts characters in a text node; at an element, the point is its start.
 */
export function textFractionBefore(doc: Document, node: Node, offset = 0): number {
  const root = doc.body ?? doc.documentElement;
  if (!root) return 0;
  // A point between an element's children: before child `offset`, or after the last one.
  let afterContents = false;
  if (node.nodeType !== 3 && offset > 0) {
    const child = node.childNodes[offset];
    if (child) node = child;
    else afterContents = true;
    offset = 0;
  }
  const walker = doc.createTreeWalker(root, SHOW_TEXT);
  let total = 0;
  let before: number | null = null;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const length = n.nodeValue?.length ?? 0;
    if (before === null) {
      if (n === node) before = total + Math.min(offset, length);
      // the first text at (or after) an element point
      else if (node.nodeType !== 3) {
        const inside = node.contains(n);
        if (afterContents ? !inside && node.compareDocumentPosition(n) & FOLLOWING : inside || node.compareDocumentPosition(n) & FOLLOWING) {
          before = total;
        }
      }
    }
    total += length;
  }
  return total ? Math.min(1, (before ?? total) / total) : 0;
}

/** A table-of-contents entry in the order of the book, with its depth (0 = top level). */
export interface FlatTocItem {
  label: string;
  href: string;
  depth: number;
}

export function flattenToc(items: readonly TocItem[] | null | undefined, depth = 0): FlatTocItem[] {
  return (items ?? []).flatMap((item) => [
    { label: item.label?.trim() ?? "", href: item.href, depth },
    ...flattenToc(item.subitems, depth + 1),
  ]);
}

const isRangeLike = (v: unknown): v is Range =>
  typeof v === "object" && v !== null && "startContainer" in v && "cloneRange" in v;
const isNodeLike = (v: unknown): v is Node => typeof v === "object" && v !== null && "nodeType" in v;

interface Resolved {
  index: number;
  anchor?: (doc: Document) => unknown;
}

/**
 * Places in the book as fractions 0–1, like foliate-js' progress: the section's start and
 * size from foliate-js, the place inside it from its text. Each section's document is loaded
 * once per call. Targets that can't be found are left out.
 */
export async function fractionsOf(view: View, targets: readonly string[]): Promise<Map<string, number>> {
  const sections = view.book?.sections ?? [];
  const starts = view.getSectionFractions();
  const docs = new Map<number, Promise<Document | null>>();
  const docOf = (index: number) => {
    let p = docs.get(index);
    if (!p) {
      p = sections[index]?.createDocument?.().catch(() => null) ?? Promise.resolve(null);
      docs.set(index, p);
    }
    return p;
  };
  const resolve = (view as unknown as { resolveNavigation(t: string): Resolved | undefined }).resolveNavigation.bind(view);
  const out = new Map<string, number>();
  for (const target of targets) {
    let res: Resolved | undefined;
    try {
      res = resolve(target);
    } catch {
      continue;
    }
    if (!res || typeof res.index !== "number" || starts[res.index] == null) continue;
    const start = starts[res.index];
    const end = starts[res.index + 1] ?? start;
    let inSection = 0;
    if (res.anchor) {
      const doc = await docOf(res.index);
      if (doc) {
        let a: unknown;
        try {
          a = res.anchor(doc);
        } catch {
          a = null;
        }
        if (typeof a === "number") inSection = a;
        else if (isRangeLike(a)) inSection = textFractionBefore(doc, a.startContainer, a.startOffset);
        else if (isNodeLike(a)) inSection = textFractionBefore(doc, a, 0);
      }
    }
    out.set(target, Math.min(1, Math.max(0, start + (end - start) * inSection)));
  }
  return out;
}
