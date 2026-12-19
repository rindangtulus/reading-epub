/** A boundary point of a Range. */
interface Point {
  node: Node;
  offset: number;
}

const startOf = (r: Range): Point => ({ node: r.startContainer, offset: r.startOffset });
const endOf = (r: Range): Point => ({ node: r.endContainer, offset: r.endOffset });

/** -1 when `a` comes before `b` in the document, 0 when they are the same point, 1 after. */
function comparePoints(a: Point, b: Point): number {
  const at = b.node.ownerDocument?.createRange() ?? new Range();
  at.setStart(b.node, b.offset);
  return at.comparePoint(a.node, a.offset);
}

/** The two ranges share text (ranges that only touch don't). */
export function rangesOverlap(a: Range, b: Range): boolean {
  return comparePoints(startOf(a), endOf(b)) < 0 && comparePoints(startOf(b), endOf(a)) < 0;
}

/**
 * The ones of `others` that overlap `range`, and the range that covers them all with `range`.
 * Highlighting over existing highlights then gives one highlight instead of layers of color.
 */
export function mergeOverlapping<T extends { range: Range }>(
  range: Range,
  others: readonly T[],
): { merged: T[]; union: Range } {
  const merged = others.filter((o) => rangesOverlap(range, o.range));
  const union = range.cloneRange();
  for (const { range: r } of merged) {
    if (comparePoints(startOf(r), startOf(union)) < 0) union.setStart(r.startContainer, r.startOffset);
    if (comparePoints(endOf(r), endOf(union)) > 0) union.setEnd(r.endContainer, r.endOffset);
  }
  return { merged, union };
}

/** Notes of highlights that are merged into one: kept, one after the other. */
export function mergeNotes(notes: ReadonlyArray<string | null>): string | null {
  const kept = notes.map((n) => n?.trim()).filter((n): n is string => !!n);
  return kept.length ? kept.join("\n\n") : null;
}
