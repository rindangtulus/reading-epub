import { useEffect, useRef } from "react";

export interface ReaderKeyHandlers {
  onLeft(): void;
  onRight(): void;
  onOpen(): void;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === "input" || tag === "textarea" || tag === "select" || (target as HTMLElement).isContentEditable
  );
}

/**
 * Global reader shortcuts. Key presses inside the book's iframes are forwarded to `window` by
 * useFoliateView, so one listener covers both.
 * - ArrowLeft / ArrowRight: page left / right (direction-aware in foliate-js)
 * - Ctrl/Cmd + O: open a file
 */
export function useReaderKeys(handlers: ReaderKeyHandlers) {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTypingTarget(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;

      if (mod && !e.altKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        ref.current.onOpen();
        return;
      }
      if (mod || e.altKey) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        ref.current.onLeft();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        ref.current.onRight();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
