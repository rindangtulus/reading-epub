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
}

/**
 * Debounced, ordered writes: only the latest value is written, writes never overlap or
 * reorder, and a failed write is logged (with `failureMessage`) without blocking the next ones.
 */
export function createDebouncedWriter<T>(
  write: (value: T) => Promise<void>,
  delayMs: number,
  failureMessage: string,
  timers: Timers = realTimers,
): DebouncedWriter<T> {
  let pending: { value: T } | null = null;
  let timer: unknown = null;
  let chain: Promise<void> = Promise.resolve();

  const cancelTimer = () => {
    if (timer != null) timers.clearTimeout(timer);
    timer = null;
  };

  const writePending = () => {
    cancelTimer();
    const next = pending;
    pending = null;
    if (next) {
      chain = chain.then(() => write(next.value)).catch((err: unknown) => {
        console.error(failureMessage, err);
      });
    }
    return chain;
  };

  return {
    push(value) {
      pending = { value };
      cancelTimer();
      timer = timers.setTimeout(() => void writePending(), delayMs);
    },
    flush: writePending,
  };
}
