export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const realTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as number),
};

export interface DebouncedWriter<T> {
  /** Remembers the latest value; written after `delayMs` without newer values. */
  push(value: T): void;
  /** Writes the pending value now (if any) and resolves once every write has finished. */
  flush(): Promise<void>;
  /**
   * The latest value that isn't written yet: waiting for its delay, being written, or waiting
   * for a retry after a failed write. null when everything pushed is saved (or given up).
   */
  unsaved(): T | null;
  /** Stops for good: timers and retries end, and an unsaved value is dropped. */
  dispose(): void;
}

export interface WriterOptions {
  /** Logged with the error when a write fails. */
  failureMessage: string;
  timers?: Timers;
  /**
   * After a failed write, the same value is written again after these delays (the last one
   * repeats) unless a newer value came in meanwhile. Empty (default): a failed value is dropped.
   */
  retryDelaysMs?: readonly number[];
  /** Every failed write. */
  onFailure?(error: unknown): void;
  /** The first successful write after one or more failures. */
  onRecovered?(): void;
}

/**
 * Debounced, ordered writes: only the latest value is written, writes never overlap or
 * reorder, and a failed write is logged without blocking the next ones (and retried, when
 * `retryDelaysMs` is given).
 */
export function createDebouncedWriter<T>(
  write: (value: T) => Promise<void>,
  delayMs: number,
  options: WriterOptions,
): DebouncedWriter<T> {
  const timers = options.timers ?? realTimers;
  const retryDelays = options.retryDelaysMs ?? [];
  // Every pushed value gets a number: only the latest one is ever written again after a failure,
  // so an older failed write can never overwrite a newer value queued behind it.
  let seq = 0;
  /** The latest pushed value, until it is written. */
  let latest: { value: T; seq: number } | null = null;
  /** Waiting for its delay, a retry, or a flush. */
  let pending: { value: T; seq: number } | null = null;
  let timer: unknown = null;
  let chain: Promise<void> = Promise.resolve();
  let failures = 0;
  let disposed = false;

  const cancelTimer = () => {
    if (timer != null) timers.clearTimeout(timer);
    timer = null;
  };
  const schedule = (ms: number) => {
    cancelTimer();
    timer = timers.setTimeout(() => void writePending(), ms);
  };

  const writePending = (): Promise<void> => {
    cancelTimer();
    const next = pending;
    pending = null;
    if (next && !disposed) {
      chain = chain.then(async () => {
        if (disposed) return;
        try {
          await write(next.value);
          if (latest?.seq === next.seq) latest = null;
          if (failures > 0) {
            failures = 0;
            options.onRecovered?.();
          }
        } catch (err) {
          console.error(options.failureMessage, err);
          failures += 1;
          // A newer value replaces the failed one; otherwise it waits for its retry.
          if (!disposed && latest?.seq === next.seq && !pending && retryDelays.length > 0) {
            pending = next;
            schedule(retryDelays[Math.min(failures, retryDelays.length) - 1]);
          }
          options.onFailure?.(err);
        }
      });
    }
    return chain;
  };

  return {
    push(value) {
      if (disposed) return;
      seq += 1;
      latest = pending = { value, seq };
      schedule(delayMs);
    },
    flush: writePending,
    unsaved: () => latest?.value ?? null,
    dispose() {
      disposed = true;
      cancelTimer();
      pending = null;
      latest = null;
    },
  };
}
