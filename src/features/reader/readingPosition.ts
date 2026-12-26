import type { RelocateDetail } from "foliate-js/view.js";
import { beforeAppClose } from "../../lib/closeGuard";
import { createDebouncedWriter, type DebouncedWriter, type Timers, type WriterOptions } from "../../lib/debouncedWriter";
import { reportSaveDropped, reportSaveFailure, reportSaveRecovered } from "./saveProblems";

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

/** After a failed write the position is written again after these delays (the last repeats). */
export const RETRY_DELAYS_MS: readonly number[] = [5_000, 15_000, 30_000, 60_000];

export type PositionSaver = DebouncedWriter<ReadingPosition>;

export interface SaverOptions {
  delayMs?: number;
  timers?: Timers;
  retryDelaysMs?: readonly number[];
}

/** Debounced, ordered writes of the reading position, retried after a failure (see createDebouncedWriter). */
export function createPositionSaver(
  write: (position: ReadingPosition) => Promise<void>,
  options: SaverOptions & Pick<WriterOptions, "onFailure" | "onRecovered"> = {},
): PositionSaver {
  return createDebouncedWriter(write, options.delayMs ?? SAVE_DELAY_MS, {
    failureMessage: "Reading position not saved",
    timers: options.timers,
    retryDelaysMs: options.retryDelaysMs ?? RETRY_DELAYS_MS,
    onFailure: options.onFailure,
    onRecovered: options.onRecovered,
  });
}

/** The saver of one open book (see openPositionSaver). */
export interface BookPositionSaver {
  saver: PositionSaver;
  /**
   * The Reader closes: writes now. A position that still can't be saved stays with the saver,
   * which keeps retrying (and is flushed when the app closes) until it is saved or the same book
   * opens again (claimUnsavedPosition).
   */
  close(): Promise<void>;
}

/** Savers of closed Readers still holding an unsaved position, per book. */
const leftOver = new Map<number, { saver: PositionSaver; drop(): void }>();

/**
 * A position saver for an open book: failures show in the app-wide toast (saveProblems) and are
 * retried; it is flushed before the app closes, also after its Reader closed while it still
 * holds an unsaved position.
 */
export function openPositionSaver(
  bookId: number,
  write: (position: ReadingPosition) => Promise<void>,
  options: SaverOptions = {},
): BookPositionSaver {
  const key = {};
  let closed = false;
  let released = false;
  let unregister = () => {};
  const release = () => {
    if (released) return;
    released = true;
    unregister();
    if (leftOver.get(bookId)?.saver === saver) leftOver.delete(bookId);
  };
  const saver: PositionSaver = createPositionSaver(write, {
    ...options,
    onFailure: (err) => reportSaveFailure(key, err, () => void saver.flush()),
    onRecovered: () => {
      reportSaveRecovered(key);
      if (closed && saver.unsaved() === null) release();
    },
  });
  unregister = beforeAppClose(saver.flush, () => saver.unsaved() !== null);
  return {
    saver,
    async close() {
      closed = true;
      await saver.flush();
      if (saver.unsaved() === null) release();
      else if (!released) {
        leftOver.set(bookId, {
          saver,
          drop: () => {
            reportSaveDropped(key);
            release();
          },
        });
      }
    },
  };
}

/**
 * The same book opens again while its last position isn't saved: try once more now. Still
 * failing, that position comes back (the new Reader opens there and keeps saving it) instead of
 * the older one in the database. null when nothing was left unsaved.
 */
export async function claimUnsavedPosition(bookId: number): Promise<ReadingPosition | null> {
  const held = leftOver.get(bookId);
  if (!held) return null;
  leftOver.delete(bookId);
  await held.saver.flush();
  const left = held.saver.unsaved();
  held.saver.dispose();
  held.drop();
  return left;
}

/** Where a Reader opens, and what it saves first. */
export interface OpeningPosition {
  /** CFI to open at; null: the start of the book. */
  startCfi: string | null;
  /** The reading position, for "Kembali ke posisi bacaan" while looking at a context. */
  readingAt: { cfi: string | null; progress: number };
  /** A position left unsaved by the previous Reader, for the new saver to save. */
  resave: ReadingPosition | null;
}

/**
 * `at`: a context to look at (the reading position stays); `fromStart`: from the beginning;
 * otherwise the reading position, which is the unsaved one when its save failed.
 */
export function openingPosition(input: {
  at?: string | null;
  fromStart: boolean;
  saved: { cfi: string | null; progress: number };
  unsaved: ReadingPosition | null;
}): OpeningPosition {
  const { at, fromStart, saved } = input;
  const unsaved = fromStart ? null : input.unsaved;
  const reading = unsaved ? { cfi: unsaved.cfi, progress: unsaved.progress } : saved;
  return {
    startCfi: at ?? (fromStart ? null : reading.cfi),
    readingAt: reading,
    resave: unsaved,
  };
}
