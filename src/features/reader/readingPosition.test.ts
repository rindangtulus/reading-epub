import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The close guard needs Tauri; here it only records which flushers are registered.
const closeFlushers = vi.hoisted(() => new Set<() => Promise<void>>());
vi.mock("../../lib/closeGuard", () => ({
  beforeAppClose: (flush: () => Promise<void>) => {
    closeFlushers.add(flush);
    return () => closeFlushers.delete(flush);
  },
}));

import {
  claimUnsavedPosition,
  createPositionSaver,
  openingPosition,
  openPositionSaver,
  positionFromRelocate,
  type ReadingPosition,
} from "./readingPosition";
import { getSaveProblems } from "./saveProblems";

const pos = (cfi: string, progress = 0.5): ReadingPosition => ({ cfi, progress, finished: false });

describe("positionFromRelocate", () => {
  it("keeps the fraction while reading", () => {
    expect(positionFromRelocate({ cfi: "epubcfi(/6/4!/4)", fraction: 0.42 }, false)).toEqual({
      cfi: "epubcfi(/6/4!/4)",
      progress: 0.42,
      finished: false,
    });
  });

  it("counts the last page or ~100% as finished, stored as exactly 1", () => {
    expect(positionFromRelocate({ cfi: "a", fraction: 0.93 }, true)).toMatchObject({ progress: 1, finished: true });
    expect(positionFromRelocate({ cfi: "a", fraction: 0.996 }, false)).toMatchObject({ progress: 1, finished: true });
    expect(positionFromRelocate({ cfi: "a", fraction: 0.99 }, undefined)).toMatchObject({ progress: 0.99, finished: false });
  });

  it("clamps odd fractions and ignores events without a CFI", () => {
    expect(positionFromRelocate({ cfi: "a", fraction: Number.NaN }, false)?.progress).toBe(0);
    expect(positionFromRelocate({ cfi: "a", fraction: -0.2 }, false)?.progress).toBe(0);
    expect(positionFromRelocate({ cfi: "", fraction: 0.5 }, false)).toBeNull();
  });
});

describe("createPositionSaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("writes only the latest position, once, after the delay", async () => {
    const write = vi.fn(async () => {});
    const saver = createPositionSaver(write, { delayMs: 1000 });
    saver.push(pos("1"));
    await vi.advanceTimersByTimeAsync(600);
    saver.push(pos("2"));
    await vi.advanceTimersByTimeAsync(600);
    expect(write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(pos("2"));
  });

  it("flush writes at once and waits for the write; nothing is written twice", async () => {
    let done = false;
    const write = vi.fn(() => new Promise<void>((r) => setTimeout(() => ((done = true), r()), 50)));
    const saver = createPositionSaver(write, { delayMs: 1000 });
    saver.push(pos("3"));
    const flushed = saver.flush();
    await vi.advanceTimersByTimeAsync(50);
    await flushed;
    expect(done).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(write).toHaveBeenCalledTimes(1);
    await saver.flush(); // nothing pending: resolves without writing
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("keeps writes in order and survives a failed write", async () => {
    const order: string[] = [];
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const write = vi.fn(async (p: ReadingPosition) => {
      if (p.cfi === "bad") throw new Error("db locked");
      order.push(p.cfi);
    });
    const saver = createPositionSaver(write, { delayMs: 1000 });
    saver.push(pos("bad"));
    void saver.flush();
    saver.push(pos("4"));
    await saver.flush();
    expect(order).toEqual(["4"]);
    expect(errors).toHaveBeenCalledOnce();
    // The failed older position is not retried over the newer one.
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(write).toHaveBeenCalledTimes(2);
    expect(saver.unsaved()).toBeNull();
    errors.mockRestore();
  });

  it("retries a failed position after 5 s, 15 s, 30 s, then every 60 s, until it is saved", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    let failing = 4;
    const write = vi.fn(async () => {
      if (failing-- > 0) throw new Error("database or disk is full");
    });
    const onFailure = vi.fn();
    const onRecovered = vi.fn();
    const saver = createPositionSaver(write, { delayMs: 1000, onFailure, onRecovered });
    saver.push(pos("5"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(write).toHaveBeenCalledTimes(1);
    expect(saver.unsaved()).toEqual(pos("5"));
    for (const [wait, calls] of [[5_000, 2], [15_000, 3], [30_000, 4], [60_000, 5]] as const) {
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(write).toHaveBeenCalledTimes(calls - 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(write).toHaveBeenCalledTimes(calls);
    }
    expect(onFailure).toHaveBeenCalledTimes(4);
    expect(onRecovered).toHaveBeenCalledOnce();
    expect(saver.unsaved()).toBeNull();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(write).toHaveBeenCalledTimes(5);
    errors.mockRestore();
  });

  it("a newer position replaces one waiting for its retry; dispose stops everything", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const written: string[] = [];
    const write = vi.fn(async (p: ReadingPosition) => {
      if (p.cfi === "old") throw new Error("database is locked");
      written.push(p.cfi);
    });
    const saver = createPositionSaver(write, { delayMs: 1000 });
    saver.push(pos("old"));
    await vi.advanceTimersByTimeAsync(1000);
    saver.push(pos("new"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(written).toEqual(["new"]);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(write).toHaveBeenCalledTimes(2);

    write.mockImplementation(async () => {
      throw new Error("database is locked");
    });
    saver.push(pos("x"));
    await vi.advanceTimersByTimeAsync(1000);
    saver.dispose();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(write).toHaveBeenCalledTimes(3);
    expect(saver.unsaved()).toBeNull();
    errors.mockRestore();
  });
});

describe("unsaved position when the same book opens again", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** A Reader of book `id` that read up to `cfi` and closed while the database refused writes. */
  async function closedWhileFailing(id: number, cfi: string) {
    let fail = true;
    const write = vi.fn(async () => {
      if (fail) throw new Error("database or disk is full");
    });
    const reader = openPositionSaver(id, write);
    reader.saver.push(pos(cfi, 0.4));
    await vi.advanceTimersByTimeAsync(1000);
    await reader.close();
    return { write, heal: () => (fail = false), reader };
  }

  it("keeps retrying after the Reader closed, and stays flushed on app close", async () => {
    const { write, heal } = await closedWhileFailing(1, "c1");
    expect(closeFlushers.size).toBe(1);
    expect(getSaveProblems().failing).toBe(1);
    heal();
    // Failed twice (while reading, and the flush on close): the next try comes after 15 s.
    await vi.advanceTimersByTimeAsync(14_999);
    expect(closeFlushers.size).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(write).toHaveBeenLastCalledWith(pos("c1", 0.4));
    expect(closeFlushers.size).toBe(0);
    expect(getSaveProblems()).toMatchObject({ failing: 0, recovered: true });
    expect(await claimUnsavedPosition(1)).toBeNull(); // saved meanwhile: nothing left
  });

  it("saves it when the book opens again and the database works again", async () => {
    const { write, heal } = await closedWhileFailing(2, "c2");
    heal();
    expect(await claimUnsavedPosition(2)).toBeNull();
    expect(write).toHaveBeenLastCalledWith(pos("c2", 0.4));
    expect(closeFlushers.size).toBe(0);
  });

  it("opens at the unsaved position, not the older saved one, when it still fails", async () => {
    const { write } = await closedWhileFailing(3, "c3");
    const calls = write.mock.calls.length;
    const left = await claimUnsavedPosition(3);
    expect(left).toEqual(pos("c3", 0.4));
    expect(write.mock.calls.length).toBe(calls + 1); // tried once more first
    // The old saver stopped: the new Reader saves it from now on.
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(write.mock.calls.length).toBe(calls + 1);
    expect(closeFlushers.size).toBe(0);
    expect(getSaveProblems().failing).toBe(0);
    expect(await claimUnsavedPosition(3)).toBeNull();

    const opening = openingPosition({ fromStart: false, saved: { cfi: "older", progress: 0.1 }, unsaved: left });
    expect(opening).toEqual({ startCfi: "c3", readingAt: { cfi: "c3", progress: 0.4 }, resave: pos("c3", 0.4) });
  });

  it("another book's unsaved position stays with that book", async () => {
    await closedWhileFailing(4, "c4");
    expect(await claimUnsavedPosition(5)).toBeNull();
    expect(await claimUnsavedPosition(4)).toEqual(pos("c4", 0.4));
  });
});

describe("openingPosition", () => {
  const saved = { cfi: "saved", progress: 0.2 };
  const unsaved = pos("unsaved", 0.6);

  it("opens at the saved position when nothing is pending", () => {
    expect(openingPosition({ fromStart: false, saved, unsaved: null })).toEqual({
      startCfi: "saved",
      readingAt: saved,
      resave: null,
    });
  });

  it("a context shows that place, but the reading position (to go back to) is the unsaved one", () => {
    expect(openingPosition({ at: "ctx", fromStart: false, saved, unsaved })).toEqual({
      startCfi: "ctx",
      readingAt: { cfi: "unsaved", progress: 0.6 },
      resave: unsaved,
    });
  });

  it("from the start drops the unsaved position", () => {
    expect(openingPosition({ fromStart: true, saved, unsaved })).toEqual({
      startCfi: null,
      readingAt: saved,
      resave: null,
    });
  });
});
