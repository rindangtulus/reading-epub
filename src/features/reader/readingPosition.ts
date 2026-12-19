import type { RelocateDetail } from "foliate-js/view.js";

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

interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface PositionSaver {
  /** Remembers the latest position; written after `delayMs` without newer positions. */
  push(position: ReadingPosition): void;
  /** Writes the pending position now (if any) and resolves once every write has finished. */
  flush(): Promise<void>;
}

/**
 * Debounced, ordered writes: only the latest position is written, writes never overlap or
 * reorder, and a failed write is logged without blocking the next ones.
 */
export function createPositionSaver(
  write: (position: ReadingPosition) => Promise<void>,
  delayMs = SAVE_DELAY_MS,
  timers: Timers = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (h) => clearTimeout(h as number) },
): PositionSaver {
  let pending: ReadingPosition | null = null;
  let timer: unknown = null;
  let chain: Promise<void> = Promise.resolve();

  const cancelTimer = () => {
    if (timer != null) timers.clearTimeout(timer);
    timer = null;
  };

  const writePending = () => {
    cancelTimer();
    const position = pending;
    pending = null;
    if (position) {
      chain = chain.then(() => write(position)).catch((err: unknown) => {
        console.error("Reading position not saved", err);
      });
    }
    return chain;
  };

  return {
    push(position) {
      pending = position;
      cancelTimer();
      timer = timers.setTimeout(() => void writePending(), delayMs);
    },
    flush: writePending,
  };
}
