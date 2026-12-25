import { describe, expect, it } from "vitest";
import { ActiveTimeTracker, IDLE_MS, SPLIT_MS } from "./readingSession";

const S = 1000;
const M = 60 * S;
const T0 = Date.UTC(2026, 11, 24, 8, 0, 0);

describe("ActiveTimeTracker", () => {
  it("nothing before the first interaction", () => {
    const t = new ActiveTimeTracker();
    expect(t.snapshot(T0)).toBeNull();
    expect(t.finish(T0)).toBeNull();
  });

  it("counts the time between interactions", () => {
    const t = new ActiveTimeTracker();
    t.activity(T0);
    t.activity(T0 + 30 * S);
    t.activity(T0 + 90 * S);
    expect(t.snapshot(T0 + 90 * S)).toMatchObject({ startedAt: T0, endedAt: T0 + 90 * S, activeMs: 90 * S });
  });

  it("without interaction the clock runs 2 minutes, then stops", () => {
    const t = new ActiveTimeTracker();
    t.activity(T0);
    expect(t.snapshot(T0 + 1 * M)?.activeMs).toBe(1 * M);
    expect(t.snapshot(T0 + 10 * M)).toMatchObject({ startedAt: T0, endedAt: T0 + IDLE_MS, activeMs: IDLE_MS });
    // Back after 10 minutes: the idle 8 minutes don't count; same session (≤ 30 min).
    expect(t.activity(T0 + 10 * M)).toBeNull();
    t.activity(T0 + 11 * M);
    expect(t.snapshot(T0 + 11 * M)).toMatchObject({ startedAt: T0, endedAt: T0 + 11 * M, activeMs: IDLE_MS + 1 * M });
  });

  it("nothing counts while the window is not focused or the app is minimized", () => {
    const t = new ActiveTimeTracker();
    t.activity(T0);
    t.pause(T0 + 1 * M);
    // Interactions while paused are ignored (e.g. a relocate from a resize).
    expect(t.activity(T0 + 3 * M)).toBeNull();
    expect(t.snapshot(T0 + 5 * M)).toMatchObject({ startedAt: T0, endedAt: T0 + 1 * M, activeMs: 1 * M });
    t.resume(T0 + 5 * M);
    t.activity(T0 + 6 * M);
    expect(t.snapshot(T0 + 6 * M)?.activeMs).toBe(2 * M);
  });

  it("a pause shortly after an interaction counts only up to the pause", () => {
    const t = new ActiveTimeTracker();
    t.activity(T0);
    t.pause(T0 + 20 * S);
    expect(t.snapshot(T0 + 10 * M)?.activeMs).toBe(20 * S);
  });

  it("a pause longer than 30 minutes ends the session; the next interaction starts a new one", () => {
    const t = new ActiveTimeTracker();
    t.activity(T0);
    t.activity(T0 + 5 * M); // 2 min idle cap: 0..2 counted, 2..5 not
    const lastActive = T0 + 5 * M;
    t.pause(lastActive + 30 * S);
    const back = lastActive + 30 * S + SPLIT_MS + 1;
    const finished = t.resume(back);
    expect(finished).toMatchObject({ startedAt: T0, endedAt: lastActive + 30 * S, activeMs: IDLE_MS + 30 * S });
    t.activity(back + 1 * M);
    expect(t.snapshot(back + 1 * M)).toMatchObject({ startedAt: back, endedAt: back + 1 * M, activeMs: 1 * M });
  });

  it("idle (no pause) longer than 30 minutes also splits", () => {
    const t = new ActiveTimeTracker();
    t.activity(T0);
    const finished = t.activity(T0 + IDLE_MS + SPLIT_MS + 1);
    expect(finished).toMatchObject({ startedAt: T0, endedAt: T0 + IDLE_MS, activeMs: IDLE_MS });
    expect(t.snapshot(T0 + IDLE_MS + SPLIT_MS + 1)?.activeMs).toBe(0);
  });

  it("finish returns the session and starts over", () => {
    const t = new ActiveTimeTracker();
    t.activity(T0);
    expect(t.finish(T0 + 40 * S)).toMatchObject({ startedAt: T0, endedAt: T0 + 40 * S, activeMs: 40 * S });
    expect(t.snapshot(T0 + 50 * S)).toBeNull();
    t.activity(T0 + 60 * S);
    expect(t.snapshot(T0 + 70 * S)).toMatchObject({ startedAt: T0 + 60 * S, endedAt: T0 + 70 * S, activeMs: 10 * S });
  });

  it("adds up what page turns read, per session", () => {
    const t = new ActiveTimeTracker();
    t.activity(T0, 1500);
    t.activity(T0 + 30 * S, 2000);
    t.pause(T0 + 40 * S);
    t.activity(T0 + 50 * S, 999); // not focused: ignored
    t.resume(T0 + 60 * S);
    expect(t.snapshot(T0 + 60 * S)?.readChars).toBe(3500);
    // A long pause: the page turn that ends it belongs to the new session.
    const finished = t.activity(T0 + 60 * S + IDLE_MS + SPLIT_MS + 1, 1000);
    expect(finished?.readChars).toBe(3500);
    expect(t.finish(T0 + 60 * S + IDLE_MS + SPLIT_MS + 2)?.readChars).toBe(1000);
    t.activity(T0 + 100 * M);
    expect(t.snapshot(T0 + 100 * M)?.readChars).toBe(0);
  });
});
