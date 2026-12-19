/** A rectangle in window coordinates (CSS px). */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Space kept between the popup and the window edge, and between the popup and the text. */
export const EDGE_MARGIN = 8;
export const TEXT_GAP = 8;

/**
 * The part of a selection that can be seen: the union of its line boxes inside `clip` (the
 * reading area). In paginated mode a selection can run on into columns off screen; those don't
 * count. Null when nothing of it is visible.
 */
export function visibleUnion(rects: Iterable<Box>, clip: Box): Box | null {
  let union: Box | null = null;
  for (const r of rects) {
    if (r.right - r.left <= 0 || r.bottom - r.top <= 0) continue;
    const left = Math.max(r.left, clip.left);
    const right = Math.min(r.right, clip.right);
    const top = Math.max(r.top, clip.top);
    const bottom = Math.min(r.bottom, clip.bottom);
    if (right <= left || bottom <= top) continue;
    union = union
      ? {
          left: Math.min(union.left, left),
          top: Math.min(union.top, top),
          right: Math.max(union.right, right),
          bottom: Math.max(union.bottom, bottom),
        }
      : { left, top, right, bottom };
  }
  return union;
}

/**
 * Maps a rectangle from inside a book iframe to the window: the iframe's own box plus its scale
 * (fixed-layout pages are shown scaled).
 */
export function fromFrame(r: Box, frame: Box, scaleX: number, scaleY: number): Box {
  return {
    left: frame.left + r.left * scaleX,
    right: frame.left + r.right * scaleX,
    top: frame.top + r.top * scaleY,
    bottom: frame.top + r.bottom * scaleY,
  };
}

export interface Placement {
  left: number;
  top: number;
  /** Above the text when there is room, else below it. */
  side: "above" | "below";
}

/**
 * Where the popup goes: centered above the selection, below it when there is no room above, and
 * always inside the window.
 */
export function placePopup(
  anchor: Box,
  popup: { width: number; height: number },
  viewport: { width: number; height: number },
): Placement {
  const maxLeft = viewport.width - EDGE_MARGIN - popup.width;
  const center = (anchor.left + anchor.right) / 2;
  const left = Math.max(EDGE_MARGIN, Math.min(center - popup.width / 2, maxLeft));

  const above = anchor.top - TEXT_GAP - popup.height;
  if (above >= EDGE_MARGIN) return { left, top: above, side: "above" };
  const below = anchor.bottom + TEXT_GAP;
  const maxTop = viewport.height - EDGE_MARGIN - popup.height;
  // A selection taller than the window: no room either side, so stay at the top edge.
  return { left, top: Math.max(EDGE_MARGIN, Math.min(below, maxTop)), side: "below" };
}

/** Words in a selection, for "Simpan kata" (only for up to 4 words). */
export function countWords(text: string): number {
  const words = text.trim().split(/\s+/u).filter(Boolean);
  return words.length;
}
