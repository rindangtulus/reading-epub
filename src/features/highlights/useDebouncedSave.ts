import { beforeAppClose, trackWrite } from "../../lib/closeGuard";
import { useCallback, useEffect, useRef, useState } from "react";

export type SaveStatus = "idle" | "pending" | "saving" | "saved" | "error";

/**
 * Saves `value` `delay` ms after its last change, and at once on `flush` and when the component
 * goes away or the app closes (nothing typed is lost by closing). Saves run one after another,
 * newest value last.
 */
export function useDebouncedSave<T>(value: T, save: (value: T) => Promise<void>, delay: number) {
  const [status, setStatus] = useState<SaveStatus>("idle");
  const latest = useRef(value);
  const saveRef = useRef(save);
  const saved = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const mounted = useRef(true);

  useEffect(() => {
    saveRef.current = save;
  });

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const v = latest.current;
    if (Object.is(v, saved.current)) return queue.current;
    saved.current = v;
    if (mounted.current) setStatus("saving");
    queue.current = queue.current
      .then(() => saveRef.current(v))
      .then(
        () => {
          if (mounted.current && Object.is(latest.current, v)) setStatus("saved");
        },
        (err: unknown) => {
          console.error(err);
          saved.current = undefined as T; // try again on the next change or flush
          if (mounted.current) setStatus("error");
        },
      );
    return queue.current;
  }, []);

  useEffect(() => {
    latest.current = value;
    if (Object.is(value, saved.current)) return;
    setStatus("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), delay);
  }, [value, delay, flush]);

  useEffect(() => {
    mounted.current = true;
    const unregister = beforeAppClose(flush, () => !Object.is(latest.current, saved.current));
    return () => {
      mounted.current = false;
      unregister();
      void trackWrite(flush());
    };
  }, [flush]);

  return { status, flush };
}
