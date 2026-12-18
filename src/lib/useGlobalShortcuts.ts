import { useEffect, useRef } from "react";

export interface GlobalShortcutHandlers {
  /** Ctrl/Cmd + O: import (open) an EPUB file. */
  onImport(): void;
}

/**
 * App-wide shortcuts. Key presses inside the book's iframes are forwarded to `window` by the
 * reader, so these also work while reading.
 */
export function useGlobalShortcuts(handlers: GlobalShortcutHandlers) {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        ref.current.onImport();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
