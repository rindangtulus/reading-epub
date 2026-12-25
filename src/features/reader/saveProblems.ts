/**
 * Reading positions that failed to save (CLAUDE.md "Keamanan data"): the savers report here and
 * the app-wide toast (SaveProblemToast) shows it, also after the Reader closed, since a failed
 * position keeps being retried in the background.
 */

export interface SaveProblemSnapshot {
  /** Bumped on every change. */
  version: number;
  /** Savers whose last write failed and that are waiting for a retry. */
  failing: number;
  /** Plain-language cause of the latest failure, when known ("disk penuh"). */
  reason: string | null;
  /** The latest error as it came. */
  detail: string | null;
  /** Everything failing has been saved since (show "tersimpan lagi"). */
  recovered: boolean;
}

interface Failing {
  error: unknown;
  retryNow(): void;
}

const failing = new Map<object, Failing>();
const listeners = new Set<() => void>();
let snapshot: SaveProblemSnapshot = { version: 0, failing: 0, reason: null, detail: null, recovered: false };

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Plain-language cause of a failed database write, when it is a common one. */
export function saveErrorReason(error: unknown): string | null {
  const text = errorText(error);
  if (/disk is full|SQLITE_FULL|no space left|not enough space|os error 112\b/i.test(text)) return "disk penuh";
  if (/readonly|read-only|SQLITE_READONLY|permission denied|access is denied/i.test(text)) return "database hanya-baca";
  if (/database is locked|SQLITE_BUSY|SQLITE_LOCKED|database table is locked/i.test(text)) return "database sedang dipakai";
  return null;
}

function publish(latest: unknown | undefined, recovered: boolean) {
  const last = latest === undefined ? null : latest;
  snapshot = {
    version: snapshot.version + 1,
    failing: failing.size,
    reason: last == null ? snapshot.reason : saveErrorReason(last),
    detail: last == null ? snapshot.detail : errorText(last),
    recovered,
  };
  for (const l of listeners) l();
}

/** A write of `key` failed; `retryNow` writes it again at once ("Coba sekarang"). */
export function reportSaveFailure(key: object, error: unknown, retryNow: () => void): void {
  failing.set(key, { error, retryNow });
  publish(error, false);
}

/** `key` saved after failing. */
export function reportSaveRecovered(key: object): void {
  if (!failing.delete(key)) return;
  publish(undefined, failing.size === 0);
}

/** `key` stopped without saving (its position went to a new Reader): no "saved" message. */
export function reportSaveDropped(key: object): void {
  if (!failing.delete(key)) return;
  publish(undefined, false);
}

/** "Coba sekarang": every failing saver writes again now. */
export function retryFailedSaves(): void {
  for (const f of failing.values()) f.retryNow();
}

export function subscribeSaveProblems(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSaveProblems(): SaveProblemSnapshot {
  return snapshot;
}
