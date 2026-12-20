import { collapse, compare, isCFI } from "foliate-js/epubcfi.js";
import { collapseWhitespace } from "../highlights/useTextSelection";

/** Words of the page in a bookmark's label, at most. */
const SNIPPET_MAX = 60;

/** The first words of `text`, cut at a word and marked with "…" when longer. */
export function snippetOf(text: string, max = SNIPPET_MAX): string {
  const t = collapseWhitespace(text);
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : t.slice(0, max)).replace(/[\s,.;:–—-]+$/u, "")}…`;
}

/** A bookmark's label (CLAUDE.md, Fase 4c): the chapter's title and the first words of the page. */
export function bookmarkLabel(chapter: string | null | undefined, pageText: string): string {
  const title = collapseWhitespace(chapter ?? "");
  let text = collapseWhitespace(pageText);
  // A page that starts with the chapter's heading: the label has the title already.
  if (title && text.toLocaleLowerCase().startsWith(title.toLocaleLowerCase())) {
    text = text.slice(title.length).replace(/^[\s.:–—-]+/u, "");
  }
  const snippet = snippetOf(text);
  if (title && snippet) return `${title} — ${snippet}`;
  return title || snippet || "Halaman tanpa teks";
}

/** What Ctrl/Cmd+B or the ribbon did: marked the page, or took one mark away from it. */
export type BookmarkToggle = { kind: "added" } | { kind: "removed"; remaining: number };

/** The short notice after a toggle; it names the marks still on the page. */
export function bookmarkNotice(result: BookmarkToggle): string {
  if (result.kind === "added") return "Halaman ditandai";
  return result.remaining > 0 ? `Tanda halaman dihapus · ${result.remaining} lagi di halaman ini` : "Tanda halaman dihapus";
}

/** Start and end of the page on screen, from the range CFI foliate-js reports for it. */
export function pageBounds(rangeCfi: string): { start: string; end: string } {
  return { start: collapse(rangeCfi), end: collapse(rangeCfi, true) };
}

/**
 * The bookmarks on the page now: their position lies in the text on screen (from its start, up
 * to but not at its end, where the next page begins). After a change of font or margin, a
 * bookmark is still found on the page that holds its place.
 */
export function bookmarksOnPage<T extends { cfi: string }>(bookmarks: readonly T[], rangeCfi: string): T[] {
  if (!isCFI.test(rangeCfi)) return [];
  let bounds: { start: string; end: string };
  try {
    bounds = pageBounds(rangeCfi);
  } catch {
    return [];
  }
  return bookmarks.filter((b) => {
    if (!isCFI.test(b.cfi)) return false;
    try {
      return compare(bounds.start, b.cfi) <= 0 && (compare(b.cfi, bounds.end) < 0 || compare(bounds.start, bounds.end) === 0);
    } catch {
      return false;
    }
  });
}

/** Items in reading order of their CFIs (one that can't be read goes last). */
export function byPosition<T>(items: readonly T[], cfiOf: (item: T) => string): T[] {
  return [...items].sort((a, b) => {
    try {
      return compare(cfiOf(a), cfiOf(b));
    } catch {
      return 0;
    }
  });
}

const TEXT_NODES = 4; // NodeFilter.SHOW_TEXT (the page lives in another window)

/**
 * The first letter (not white space) of the text on the page, as a range of one character.
 * A bookmark points at it: the page's range can start with the space at the end of the page
 * before, and going to that point would show the page before.
 */
export function firstCharRange(page: Range): Range | null {
  const doc = page.startContainer.ownerDocument;
  if (!doc) return null;
  const root = page.commonAncestorContainer;
  const walker = doc.createTreeWalker(root.nodeType === TEXT_NODES - 1 ? (root.parentNode ?? root) : root, TEXT_NODES);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!page.intersectsNode(node)) continue;
    const text = node.textContent ?? "";
    const from = node === page.startContainer ? page.startOffset : 0;
    const to = node === page.endContainer ? page.endOffset : text.length;
    for (let i = from; i < to; i++) {
      if (!/\s/u.test(text[i])) {
        const r = doc.createRange();
        r.setStart(node, i);
        r.setEnd(node, i + 1);
        return r;
      }
    }
  }
  return null;
}
