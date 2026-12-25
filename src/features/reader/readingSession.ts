/**
 * Active reading time (CLAUDE.md "Statistik" > sesi membaca), pure and clock-free: callers pass
 * the time of each event. Only active time counts:
 * - after an interaction (page turn, key, click, pointer move), time counts for at most IDLE_MS;
 *   without another one the clock stops there;
 * - while the window is not focused or the app is minimized (pause … resume) nothing counts;
 * - a pause longer than SPLIT_MS ends the session; the next interaction starts a new one.
 */

/** No interaction for this long: the clock stops (the first 2 minutes still count). */
export const IDLE_MS = 2 * 60_000;
/** A pause this long ends the session. */
export const SPLIT_MS = 30 * 60_000;

/** A session so far: first and last active moments (ms since the epoch) and the active time. */
export interface SessionSnapshot {
  startedAt: number;
  endedAt: number;
  activeMs: number;
  /** Bytes of the book read by page turns in this session (readingProgress.charsRead). */
  readChars: number;
}

export class ActiveTimeTracker {
  private startedAt: number | null = null;
  /** The last interaction while counting; null while paused (or idle since a pause). */
  private last: number | null = null;
  /** Up to where time has been counted. */
  private endedAt = 0;
  private activeMs = 0;
  private readChars = 0;
  private focused = true;

  /**
   * An interaction at `t`, with `chars` read by it (a page turn). Ignored while paused (the
   * window is not focused). Returns the session that a long pause just ended, to be saved; the
   * tracker then counts a new one (which the interaction's reading belongs to).
   */
  activity(t: number, chars = 0): SessionSnapshot | null {
    if (!this.focused) return null;
    if (this.startedAt === null) {
      this.begin(t);
      this.readChars += chars;
      return null;
    }
    if (this.last !== null) {
      const counted = Math.min(t, this.last + IDLE_MS);
      this.activeMs += Math.max(0, counted - this.last);
      this.endedAt = counted;
    }
    let finished: SessionSnapshot | null = null;
    if (t - this.endedAt > SPLIT_MS) {
      finished = this.current();
      this.begin(t);
    }
    this.last = t;
    this.readChars += chars;
    return finished;
  }

  /** The window lost focus or the app was minimized at `t`: the clock stops. */
  pause(t: number): void {
    if (this.last !== null) {
      const counted = Math.min(t, this.last + IDLE_MS);
      this.activeMs += Math.max(0, counted - this.last);
      this.endedAt = counted;
      this.last = null;
    }
    this.focused = false;
  }

  /** Focus is back at `t`: counts as an interaction. */
  resume(t: number): SessionSnapshot | null {
    this.focused = true;
    return this.activity(t);
  }

  /** The session up to `t` (null before the first interaction); the tracker goes on. */
  snapshot(t: number): SessionSnapshot | null {
    if (this.startedAt === null) return null;
    const pending = this.last !== null ? Math.max(0, Math.min(t, this.last + IDLE_MS) - this.last) : 0;
    return {
      startedAt: this.startedAt,
      endedAt: this.last !== null ? this.last + pending : this.endedAt,
      activeMs: this.activeMs + pending,
      readChars: this.readChars,
    };
  }

  /** Ends the session at `t` (the Reader closes): returns it, and the tracker starts empty. */
  finish(t: number): SessionSnapshot | null {
    const s = this.snapshot(t);
    this.startedAt = null;
    this.last = null;
    this.endedAt = 0;
    this.activeMs = 0;
    this.readChars = 0;
    return s;
  }

  private current(): SessionSnapshot {
    return {
      startedAt: this.startedAt ?? this.endedAt,
      endedAt: this.endedAt,
      activeMs: this.activeMs,
      readChars: this.readChars,
    };
  }

  private begin(t: number) {
    this.startedAt = t;
    this.endedAt = t;
    this.activeMs = 0;
    this.readChars = 0;
    this.last = t;
  }
}
