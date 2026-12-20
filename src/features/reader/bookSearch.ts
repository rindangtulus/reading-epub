import type { View } from "foliate-js/view.js";
import { searchMatcher, type SearchTarget } from "foliate-js/search.js";
import { textWalker } from "foliate-js/text-walker.js";
import { collapseWhitespace } from "../highlights/useTextSelection";

/** One place in the book where the query was found. */
export interface SearchHit {
  /** Range CFI of the matched text. */
  cfi: string;
  /** Title of the chapter (table-of-contents entry) it is in; "" when none. */
  chapter: string;
  /** Text before the match, the match, and text after it (up to 50 characters each side). */
  pre: string;
  match: string;
  post: string;
}

export interface SearchCallbacks {
  /** New hits, in reading order (after those reported before). */
  onHits(hits: SearchHit[]): void;
  /** How far the search is, 0–1 (by the size of the sections searched). */
  onProgress(fraction: number): void;
}

/** Text searched in one go (characters): a chunk ends at the first block boundary past it. */
const CHUNK_CHARS = 10_000;
/** Longest stretch of work before the page gets to paint and handle keys (ms). */
const SLICE_MS = 12;

const BLOCKS = new Set([
  "address", "article", "aside", "blockquote", "dd", "div", "dl", "dt", "figcaption", "figure",
  "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "li", "main", "nav", "ol", "p", "pre",
  "section", "table", "td", "th", "tr", "ul",
]);
const SHOW_TEXT = 4; // NodeFilter.SHOW_TEXT
const SKIPPED = new Set(["script", "style"]);

/** The nearest block element around `node` (or `root`). */
export function blockOf(node: Node, root: Node): Node {
  for (let n = node.parentNode; n && n !== root; n = n.parentNode) {
    if (n.nodeType === 1 && BLOCKS.has((n as Element).localName.toLowerCase())) return n;
  }
  return root;
}

/**
 * The text nodes of a section in groups of about `maxChars` characters, each ending at a block
 * boundary (a paragraph, a heading…), so a search can pause between them. A match that would
 * run from one block into the next is not found; within a block nothing is lost.
 */
export function textNodeChunks(doc: Document, maxChars = CHUNK_CHARS): Node[][] {
  const root = doc.body ?? doc.documentElement;
  if (!root) return [];
  const walker = doc.createTreeWalker(root, SHOW_TEXT);
  const chunks: Node[][] = [];
  let current: Node[] = [];
  let lastBlock: Node | null = null;
  let size = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentNode;
    if (parent?.nodeType === 1 && SKIPPED.has((parent as Element).localName.toLowerCase())) continue;
    const block = blockOf(node, root);
    if (size >= maxChars && block !== lastBlock) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(node);
    lastBlock = block;
    size += node.nodeValue?.length ?? 0;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

/** The chunks of `textNodeChunks` as ranges, for the matcher. */
function textChunks(doc: Document): Range[] {
  return textNodeChunks(doc).map((nodes) => {
    const r = doc.createRange();
    r.setStartBefore(nodes[0]);
    r.setEndAfter(nodes[nodes.length - 1]);
    return r;
  });
}

/** Characters of context on each side of a match. */
const CONTEXT = 50;

const tidy = (t: string) => t.replace(/\u00ad/gu, "").replace(/\s+/gu, " ");

/**
 * The text before (or after) a match inside its paragraph, at most CONTEXT characters, with "…"
 * where it was cut. foliate-js' excerpt only looks inside the match's first and last text node,
 * so a match that starts in <em>…</em> got no text before it.
 */
export function contextOf(range: Range, side: "before" | "after", max = CONTEXT): string {
  const node = side === "before" ? range.startContainer : range.endContainer;
  const doc = node.ownerDocument;
  if (!doc || node.nodeType !== 3) return "";
  const root = doc.body ?? doc.documentElement;
  const offset = side === "before" ? range.startOffset : range.endOffset;
  const own = node.nodeValue ?? "";
  let text = side === "before" ? own.slice(0, offset) : own.slice(offset);
  const walker = doc.createTreeWalker(root ? blockOf(node, root) : node, SHOW_TEXT);
  walker.currentNode = node;
  // Gather text up to the paragraph's edge, or until there is more than enough.
  while (tidy(text).trim().length <= max) {
    const next = side === "before" ? walker.previousNode() : walker.nextNode();
    if (!next) break;
    text = side === "before" ? (next.nodeValue ?? "") + text : text + (next.nodeValue ?? "");
  }
  if (side === "before") {
    const t = tidy(text).trimStart();
    return t.length > max ? `…${t.slice(-max)}` : t;
  }
  const t = tidy(text).trimEnd();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

/** Lets the page paint and handle input, then goes on (without setTimeout's 4 ms minimum). */
const nextTask = () =>
  new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });

/**
 * Searches the whole book for `query` with the matcher of foliate-js (case and accents
 * ignored: "kafe" finds "Kafé"), section by section and chunk by chunk, reporting hits as they
 * are found. It pauses every few milliseconds so typing stays smooth, and stops as soon as
 * `signal` is aborted (a new query). Resolves when done or stopped.
 */
export async function searchBook(
  view: View,
  query: string,
  signal: AbortSignal,
  { onHits, onProgress }: SearchCallbacks,
): Promise<void> {
  const sections = view.book?.sections ?? [];
  const sizes = sections.map((s) => Math.max(s.size ?? 0, 1));
  const total = sizes.reduce((a, b) => a + b, 0) || 1;
  const fallbackLang = view.language?.canonical || "en";
  const match = searchMatcher(textWalker, { defaultLocale: fallbackLang });

  let sliceStart = performance.now();
  /** Lets the page breathe when this slice is used up; false when the search was stopped. */
  const breathe = async () => {
    if (performance.now() - sliceStart >= SLICE_MS) {
      await nextTask();
      sliceStart = performance.now();
    }
    return !signal.aborted;
  };

  let done = 0;
  for (const [index, section] of sections.entries()) {
    if (signal.aborted) return;
    if (section.createDocument) {
      const doc = await section.createDocument();
      if (signal.aborted) return;
      const root = doc.documentElement;
      const lang = root?.getAttribute("lang") || root?.getAttribute("xml:lang") || fallbackLang;
      const chunks = textChunks(doc);
      for (const [i, chunk] of chunks.entries()) {
        const target: SearchTarget = Object.assign(chunk, { body: { lang }, documentElement: { lang } });
        const hits: SearchHit[] = [];
        for (const { range, excerpt } of match(target, query)) {
          hits.push({
            cfi: view.getCFI(index, range),
            chapter: collapseWhitespace(view.getProgressOf(index, range)?.tocItem?.label ?? ""),
            pre: contextOf(range, "before") || excerpt.pre,
            // The text itself: foliate-js' excerpt loses the middle of a match over 3+ text nodes.
            match: collapseWhitespace(range.toString().replace(/\u00ad/gu, "")) || excerpt.match,
            post: contextOf(range, "after") || excerpt.post,
          });
        }
        if (hits.length) onHits(hits);
        onProgress((done + (sizes[index] * (i + 1)) / chunks.length) / total);
        if (!(await breathe())) return;
      }
    }
    done += sizes[index];
    onProgress(done / total);
  }
}

/** The query as searched: white space collapsed (the matcher sees the book's that way too). */
export const normalizeQuery = (q: string) => collapseWhitespace(q);
