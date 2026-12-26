import { useCallback, useEffect, useRef } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { beforeAppClose, trackWrite } from "../../lib/closeGuard";
import { ActiveTimeTracker, type SessionSnapshot } from "./readingSession";
import { insertSession, updateSession } from "./readingSessionsRepo";

/** How often a running session is written (so a crash loses at most this much). */
const SAVE_EVERY_MS = 60_000;
/** Pointer moves count as presence, but at most this often. */
const MOVE_THROTTLE_MS = 5_000;

/**
 * Records reading sessions of a book (CLAUDE.md "Statistik" > sesi membaca), active time only:
 * see ActiveTimeTracker. While `counting` (the book is open and being read, not peeked into)
 * page turns (call the returned function, with the bytes the turn read: readingProgress.charsRead),
 * keys, clicks, wheel and pointer moves are activity;
 * focus comes from the window itself (Tauri), since clicking into the book's iframe blurs the
 * page's own window object. The row is written once it has a second of active time, then every
 * minute, and finally when the Reader closes or the app closes.
 */
export function useReadingSession(bookId: number, counting: boolean): (chars?: number) => void {
  const tracker = useRef<ActiveTimeTracker | null>(null);
  const countingRef = useRef(counting);
  countingRef.current = counting;

  const activity = useRef<(chars?: number) => void>(() => {});

  useEffect(() => {
    const t = new ActiveTimeTracker();
    tracker.current = t;
    // Writes go one after another: the insert must finish before the next update knows the id.
    let rowId: number | null = null;
    let chain: Promise<void> = Promise.resolve();
    const write = (s: SessionSnapshot | null, last: boolean) => {
      chain = chain
        .then(async () => {
          if (s && s.activeMs >= 1000) {
            if (rowId === null) rowId = await insertSession(bookId, s);
            else await updateSession(rowId, s);
          }
          if (last) rowId = null;
        })
        .catch((err: unknown) => {
          console.error("Reading session not saved", err);
          if (last) rowId = null;
        });
      return chain;
    };

    const note = (chars = 0) => {
      if (!countingRef.current) return;
      const finished = t.activity(Date.now(), chars);
      if (finished) void write(finished, true);
    };
    activity.current = note;

    let lastMove = 0;
    const onMove = () => {
      const now = Date.now();
      if (now - lastMove < MOVE_THROTTLE_MS) return;
      lastMove = now;
      note();
    };
    const events = ["keydown", "pointerdown", "wheel"] as const;
    const onInput = () => note();
    for (const e of events) window.addEventListener(e, onInput, { passive: true, capture: true });
    window.addEventListener("mousemove", onMove, { passive: true, capture: true });

    const pause = () => t.pause(Date.now());
    const resume = () => {
      const finished = t.resume(Date.now());
      if (finished) void write(finished, true);
    };
    // Minimized (or hidden): the page is hidden. Focus: the OS window's own.
    const onVisibility = () => (document.hidden ? pause() : document.hasFocus() && resume());
    document.addEventListener("visibilitychange", onVisibility);
    let unlistenFocus: (() => void) | null = null;
    let disposed = false;
    const appWindow = getCurrentWindow();
    void appWindow
      .onFocusChanged(({ payload: focused }) => (focused ? resume() : pause()))
      .then((un) => (disposed ? un() : (unlistenFocus = un)));
    // Opened while another window is in front (e.g. a test driver): wait for focus.
    void appWindow.isFocused().then((focused) => !focused && !disposed && pause(), () => {});

    const timer = window.setInterval(() => void write(t.snapshot(Date.now()), false), SAVE_EVERY_MS);
    const flush = () => write(t.snapshot(Date.now()), false);
    const unregister = beforeAppClose(flush);

    return () => {
      disposed = true;
      unregister();
      window.clearInterval(timer);
      for (const e of events) window.removeEventListener(e, onInput, { capture: true });
      window.removeEventListener("mousemove", onMove, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
      unlistenFocus?.();
      activity.current = () => {};
      tracker.current = null;
      void trackWrite(write(t.finish(Date.now()), true));
    };
  }, [bookId]);

  // Reading starts (the book is ready, or a peek turned into reading): that is activity too.
  useEffect(() => {
    if (counting) activity.current();
  }, [counting]);

  return useCallback((chars?: number) => activity.current(chars), []);
}
