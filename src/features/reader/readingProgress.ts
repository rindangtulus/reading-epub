/**
 * How much of a book is read, and when a finished book counts as finished again (CLAUDE.md
 * "Statistik membaca"). Pure: the Reader feeds it relocate events.
 *
 * Unit: bytes of the book's linear XHTML (markup included), the unit of books.length_estimate
 * and of foliate-js section sizes; called "chars" here.
 */

/** foliate-js view.js: SectionProgress(sections, 1500, 1600): bytes per "location" and per "time unit". */
export const FOLIATE_LOC_CHARS = 1500;
export const FOLIATE_TIME_UNIT_CHARS = 1600;

/** Moves that are reading: turning a page or scrolling. Jumps (contents, bar, search) are not. */
export function isReadingMove(reason: string | undefined): boolean {
  return reason === "page" || reason === "scroll" || reason === "snap";
}

/**
 * A single move forward larger than this isn't one page read (a page of a spread in markup-heavy
 * XHTML is a few thousand bytes): it doesn't count.
 */
export const MAX_STEP_CHARS = 20_000;

/** Bytes read by moving from `fromChars` to `toChars` (0 for jumps, moves back or the same place). */
export function charsRead(fromChars: number | null, toChars: number, reason: string | undefined): number {
  if (fromChars === null || !isReadingMove(reason)) return 0;
  const step = toChars - fromChars;
  return step > 0 && step <= MAX_STEP_CHARS ? Math.round(step) : 0;
}

/** A finished book whose position goes back under this share of the book starts a re-read. */
export const REREAD_BELOW = 0.5;
/** A re-read counts as finished only after reading (page turns) at least this share again. */
export const REREAD_MIN_SHARE = 0.3;

export interface FinishState {
  /** The book has been finished before (books.finished_at is set). */
  finishedBefore: boolean;
  /** Bytes read since a re-read began (books.reread_chars); null: no re-read in progress. */
  rereadChars: number | null;
}

export interface FinishStep {
  /** Position, 0–1. */
  progress: number;
  /** The position counts as the end of the book (last page, or ≥ 99.5%). */
  finished: boolean;
  /** Bytes read by the move to this position (charsRead). */
  readChars: number;
  /** Length of the book in the same unit. */
  bookChars: number;
}

/**
 * The next state after a move, and whether it finishes the book (a new book_finishes row):
 * - never finished: reaching the end is the first finish;
 * - finished before: going back under REREAD_BELOW begins a re-read (reading from the start,
 *   "Baca lagi", or going back to an early chapter); from then on page turns are counted, and
 *   reaching the end is a new finish once at least REREAD_MIN_SHARE of the book was read again.
 * Opening the last page again, or paging back and forth near the end, never begins a re-read;
 * jumping back and then straight to the end reads nothing, so it doesn't count either (the
 * re-read stays open until enough is read).
 */
export function stepFinish(state: FinishState, step: FinishStep): { state: FinishState; finishedNow: boolean } {
  if (!state.finishedBefore) {
    if (step.finished) return { state: { finishedBefore: true, rereadChars: null }, finishedNow: true };
    return { state, finishedNow: false };
  }
  let reread = state.rereadChars;
  if (reread === null) {
    if (step.finished || step.progress >= REREAD_BELOW) return { state, finishedNow: false };
    reread = 0;
  } else {
    reread += step.readChars;
  }
  if (step.finished && reread >= Math.max(1, REREAD_MIN_SHARE * step.bookChars)) {
    return { state: { finishedBefore: true, rereadChars: null }, finishedNow: true };
  }
  return { state: { finishedBefore: true, rereadChars: reread }, finishedNow: false };
}

/**
 * Bytes left to read from `fraction` (0–1) to the end of the book, or of the chapter: up to the
 * next chapter start (`chapterStarts`, fractions of the contents' entries), else the end of the
 * book. Without contents, the end of the current section (foliate-js `time.section`).
 */
export function charsLeft(
  scope: "chapter" | "book",
  fraction: number,
  bookChars: number,
  chapterStarts: readonly number[],
  sectionTimeUnits?: number,
): number {
  const f = Math.min(1, Math.max(0, fraction));
  if (scope === "book") return (1 - f) * bookChars;
  if (chapterStarts.length === 0) {
    return sectionTimeUnits != null ? sectionTimeUnits * FOLIATE_TIME_UNIT_CHARS : (1 - f) * bookChars;
  }
  let next = 1;
  for (const start of chapterStarts) if (start > f + 1e-9 && start < next) next = start;
  return (next - f) * bookChars;
}
