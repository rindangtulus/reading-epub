import { LookupError } from "./types";

/** Requests to one dictionary are at least this far apart (CLAUDE.md: at most 1 per second). */
export const MIN_GAP_MS = 1000;

/** Waits `ms`, or rejects with "aborted" as soon as `signal` is. */
export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new LookupError("aborted"));
    const onAbort = () => {
      clearTimeout(timer);
      reject(new LookupError("aborted"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, Math.max(0, ms));
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * One request at a time per dictionary, started at least `gapMs` after the one before. A request
 * aborted while it waits gives its turn to the next one at once.
 */
export function createRateLimiter(gapMs = MIN_GAP_MS, now: () => number = Date.now) {
  let lastStart = -Infinity;
  let queue: Promise<unknown> = Promise.resolve();
  return function run<T>(signal: AbortSignal, request: () => Promise<T>): Promise<T> {
    const turn = queue.then(async () => {
      if (signal.aborted) throw new LookupError("aborted");
      await wait(lastStart + gapMs - now(), signal);
      lastStart = now();
      return request();
    });
    queue = turn.catch(() => undefined);
    return turn;
  };
}
