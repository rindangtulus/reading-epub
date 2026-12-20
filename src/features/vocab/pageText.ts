import { blockOf } from "../reader/bookSearch";
import { collapseWhitespace } from "../highlights/useTextSelection";
import { sentenceAround } from "./words";

/** The text of one block (a paragraph, a heading…): its text nodes, joined. */
export interface TextBlock {
  nodes: Text[];
  /** Where each node starts in `text`. */
  starts: number[];
  text: string;
}

const SHOW_TEXT = 4; // NodeFilter.SHOW_TEXT
const SKIPPED = new Set(["script", "style"]);

const skipped = (node: Node) => {
  const parent = node.parentNode;
  return parent?.nodeType === 1 && SKIPPED.has((parent as Element).localName.toLowerCase());
};

function addNode(block: TextBlock, node: Text) {
  block.starts.push(block.text.length);
  block.nodes.push(node);
  block.text += node.nodeValue ?? "";
}

/** The page's text, block by block: a word never runs from one block into the next. */
export function textBlocks(doc: Document): TextBlock[] {
  const root = doc.body ?? doc.documentElement;
  if (!root) return [];
  const walker = doc.createTreeWalker(root, SHOW_TEXT);
  const blocks: TextBlock[] = [];
  let current: TextBlock | null = null;
  let lastBlock: Node | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (skipped(node)) continue;
    const block = blockOf(node, root);
    if (!current || block !== lastBlock) {
      current = { nodes: [], starts: [], text: "" };
      blocks.push(current);
      lastBlock = block;
    }
    addNode(current, node as Text);
  }
  return blocks;
}

/**
 * The node and offset of character `offset` of a block. At the boundary of two nodes a start
 * goes into the next node, an end stays in the one before.
 */
export function positionAt(block: Pick<TextBlock, "starts" | "nodes">, offset: number, side: "start" | "end") {
  let lo = 0;
  let hi = block.starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const s = block.starts[mid];
    if (s < offset || (s === offset && side === "start")) lo = mid;
    else hi = mid - 1;
  }
  return { node: block.nodes[lo], offset: offset - block.starts[lo] };
}

/** A DOM range over characters `[start, end)` of a block. */
export function rangeOf(doc: Document, block: TextBlock, start: number, end: number): Range {
  const a = positionAt(block, start, "start");
  const b = positionAt(block, end, "end");
  const range = doc.createRange();
  range.setStart(a.node, a.offset);
  range.setEnd(b.node, b.offset);
  return range;
}

/** The block of text around a text node. */
function blockAround(node: Node): TextBlock | null {
  const doc = node.ownerDocument;
  const root = doc?.body ?? doc?.documentElement;
  if (!doc || !root) return null;
  const walker = doc.createTreeWalker(blockOf(node, root), SHOW_TEXT);
  const block: TextBlock = { nodes: [], starts: [], text: "" };
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!skipped(n)) addNode(block, n as Text);
  return block;
}

/** The sentence a selected word stands in (CLAUDE.md "Vocab": its context), in the book's language. */
export function sentenceOfRange(range: Range, lang: string): string {
  const fallback = collapseWhitespace(range.toString().replace(/\u00ad/gu, ""));
  const { startContainer, endContainer } = range;
  if (startContainer.nodeType !== 3) return fallback;
  const block = blockAround(startContainer);
  const i = block?.nodes.indexOf(startContainer as Text) ?? -1;
  if (!block || i < 0) return fallback;
  const start = block.starts[i] + range.startOffset;
  const j = endContainer.nodeType === 3 ? block.nodes.indexOf(endContainer as Text) : -1;
  const end = j < 0 ? block.text.length : block.starts[j] + range.endOffset;
  return sentenceAround(block.text, start, Math.max(start, end), lang) || fallback;
}
