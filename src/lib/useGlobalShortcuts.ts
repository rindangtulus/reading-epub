import { useEffect, useRef } from "react";

export interface GlobalShortcutHandlers {
  /** Ctrl/Cmd + O: import (open) an EPUB file. */
  onImport(): void;
  /** Ctrl/Cmd + Shift + V: the Vocab page. */
  onOpenVocab(): void;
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
      } else if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === "v" && !isEditable(e.target)) {
        // Not while typing: Ctrl+Shift+V there is "paste as plain text".
        e.preventDefault();
        ref.current.onOpenVocab();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

/** A text field or other editable element (also inside the book's pages). */
function isEditable(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== "function") return false;
  return !!(target as Element).closest("input, textarea, select, [contenteditable=''], [contenteditable='true']");
}
