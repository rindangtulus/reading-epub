import type { RelocateDetail } from "foliate-js/view.js";
import { createDebouncedWriter, type DebouncedWriter, type Timers } from "../../lib/debouncedWriter";

/** A reading position as stored in the books table. */
export interface ReadingPosition {
  cfi: string;
  /** 0–1. Exactly 1 when the book is finished. */
  progress: number;
  /** True on the last page, or at (nearly) 100%: the book counts as finished. */
  finished: boolean;
}

/** From this far through the book on, it counts as finished even before the very last page. */
export const FINISHED_FRACTION = 0.995;

/** Debounce for writing the position while reading (CLAUDE.md: 1 second). */
export const SAVE_DELAY_MS = 1000;

/**
 * The position to store for a relocate event. `atEnd` is the paginator's "last page of the last
 * linear section"; non-linear sections after it (notes) don't keep a book from being finished.
 */
export function positionFromRelocate(
  detail: Pick<RelocateDetail, "cfi" | "fraction">,
  atEnd: boolean | undefined,
): ReadingPosition | null {
  if (!detail.cfi) return null;
  const fraction = Number.isFinite(detail.fraction) ? Math.min(1, Math.max(0, detail.fraction)) : 0;
  const finished = atEnd === true || fraction >= FINISHED_FRACTION;
  return { cfi: detail.cfi, progress: finished ? 1 : fraction, finished };
}

export type PositionSaver = DebouncedWriter<ReadingPosition>;

/** Debounced, ordered writes of the reading position (see createDebouncedWriter). */
export function createPositionSaver(
  write: (position: ReadingPosition) => Promise<void>,
  delayMs = SAVE_DELAY_MS,
  timers?: Timers,
): PositionSaver {
  return createDebouncedWriter(write, delayMs, "Reading position not saved", timers);
}
