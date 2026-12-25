import { describe, expect, it } from "vitest";
import {
  charsLeft,
  charsRead,
  MAX_STEP_CHARS,
  REREAD_BELOW,
  REREAD_MIN_SHARE,
  stepFinish,
  type FinishState,
  type FinishStep,
} from "./readingProgress";

describe("charsRead", () => {
  it("counts page turns and scrolling forward", () => {
    expect(charsRead(1000, 3500, "page")).toBe(2500);
    expect(charsRead(1000, 1800, "scroll")).toBe(800);
    expect(charsRead(1000, 1800, "snap")).toBe(800);
  });

  it("ignores jumps, moves back, and the first place", () => {
    expect(charsRead(1000, 9000, "navigation")).toBe(0);
    expect(charsRead(1000, 9000, undefined)).toBe(0);
    expect(charsRead(5000, 3000, "page")).toBe(0);
    expect(charsRead(5000, 5000, "page")).toBe(0);
    expect(charsRead(null, 3000, "page")).toBe(0);
  });

  it("ignores a single step too large to be one page", () => {
    expect(charsRead(0, MAX_STEP_CHARS, "page")).toBe(MAX_STEP_CHARS);
    expect(charsRead(0, MAX_STEP_CHARS + 1, "page")).toBe(0);
  });
});

const BOOK = 1_000_000;
const step = (progress: number, readChars = 0, finished = progress >= 1): FinishStep => ({
  progress,
  finished,
  readChars,
  bookChars: BOOK,
});

/** Runs moves from a state; returns the end state and how many finishes were recorded. */
function run(state: FinishState, steps: FinishStep[]) {
  let finishes = 0;
  for (const s of steps) {
    const next = stepFinish(state, s);
    state = next.state;
    if (next.finishedNow) finishes++;
  }
  return { state, finishes };
}

const NEW: FinishState = { finishedBefore: false, rereadChars: null };
const FINISHED: FinishState = { finishedBefore: true, rereadChars: null };

describe("stepFinish", () => {
  it("records the first finish when the end is reached", () => {
    const r = run(NEW, [step(0.2, 3000), step(0.9, 3000), step(1, 3000)]);
    expect(r.finishes).toBe(1);
    expect(r.state).toEqual(FINISHED);
  });

  it("doesn't record again for opening the last page or paging back and forth at the end", () => {
    const r = run(FINISHED, [step(1), step(0.98), step(0.97), step(0.99, 2000), step(1, 2000), step(0.96), step(1)]);
    expect(r.finishes).toBe(0);
    expect(r.state.rereadChars).toBeNull();
  });

  it("doesn't begin a re-read in the second half of the book", () => {
    const r = run(FINISHED, [step(REREAD_BELOW), step(0.7, 3000), step(1, 3000)]);
    expect(r.finishes).toBe(0);
    expect(r.state.rereadChars).toBeNull();
  });

  it("records a re-read from the start to the end", () => {
    const pages = Array.from({ length: 400 }, (_, i) => step((i + 1) / 400, BOOK / 400));
    const r = run(FINISHED, [step(0), ...pages]);
    expect(r.finishes).toBe(1);
    expect(r.state).toEqual(FINISHED);
  });

  it("records a re-read of the second half (from just under half the book)", () => {
    const pages = Array.from({ length: 60 }, (_, i) => step(0.4 + (i + 1) * 0.01, BOOK * 0.01));
    const r = run(FINISHED, [step(0.4), ...pages]);
    expect(r.finishes).toBe(1);
  });

  it("doesn't count jumping back and straight to the end; the re-read stays open", () => {
    const r = run(FINISHED, [step(0.1), step(1)]);
    expect(r.finishes).toBe(0);
    expect(r.state).toEqual({ finishedBefore: true, rereadChars: 0 });
  });

  it("needs REREAD_MIN_SHARE of the book read again", () => {
    const short = run(FINISHED, [step(0.1), step(0.3, BOOK * REREAD_MIN_SHARE - 1), step(1)]);
    expect(short.finishes).toBe(0);
    const enough = run(FINISHED, [step(0.1), step(0.4, BOOK * REREAD_MIN_SHARE), step(1)]);
    expect(enough.finishes).toBe(1);
  });

  it("keeps counting a re-read across Reader sessions (state saved in between)", () => {
    const first = run(FINISHED, [step(0), step(0.2, BOOK * 0.2)]);
    expect(first.state.rereadChars).toBe(BOOK * 0.2);
    const second = run(first.state, [step(0.5, BOOK * 0.3), step(1, BOOK * 0.5)]);
    expect(second.finishes).toBe(1);
  });

  it("records a third finish after another full re-read", () => {
    const reread = [step(0), ...Array.from({ length: 10 }, (_, i) => step((i + 1) / 10, BOOK / 10))];
    const r = run(NEW, [step(1), ...reread, step(0.99), step(1), ...reread]);
    expect(r.finishes).toBe(3);
  });
});

describe("charsLeft", () => {
  const BOOK_CHARS = 100_000;
  it("to the end of the book", () => {
    expect(charsLeft("book", 0.25, BOOK_CHARS, [0.5])).toBe(75_000);
    expect(charsLeft("book", 1.2, BOOK_CHARS, [])).toBe(0);
  });

  it("to the next chapter start, in any order", () => {
    expect(charsLeft("chapter", 0.25, BOOK_CHARS, [0.6, 0, 0.3, 0.25])).toBeCloseTo(5_000);
    expect(charsLeft("chapter", 0.7, BOOK_CHARS, [0, 0.3, 0.6])).toBeCloseTo(30_000);
  });

  it("without contents: to the end of the section, else of the book", () => {
    expect(charsLeft("chapter", 0.5, BOOK_CHARS, [], 2)).toBe(3200);
    expect(charsLeft("chapter", 0.5, BOOK_CHARS, [])).toBe(50_000);
  });
});
