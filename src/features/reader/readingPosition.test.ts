import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPositionSaver, positionFromRelocate, type ReadingPosition } from "./readingPosition";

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
    const saver = createPositionSaver(write, 1000);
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
    const saver = createPositionSaver(write, 1000);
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
    const saver = createPositionSaver(write, 1000);
    saver.push(pos("bad"));
    void saver.flush();
    saver.push(pos("4"));
    await saver.flush();
    expect(order).toEqual(["4"]);
    expect(errors).toHaveBeenCalledOnce();
    errors.mockRestore();
  });
});
