import { useEffect, useRef } from "react";

/**
 * Marks an open dialog that keeps the keyboard to itself, like the Reader's "Aa" panel: while it
 * is open, app and Reader shortcuts are off except the few it allows (useReaderKeys).
 */
export const SHORTCUT_PANEL_ATTR = "data-shortcut-panel";

/** Whether such a panel is open now. */
export function shortcutPanelOpen(): boolean {
  return document.querySelector(`dialog[open][${SHORTCUT_PANEL_ATTR}]`) !== null;
}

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
      const importKey = mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "o";
      // Not while typing: Ctrl+Shift+V there is "paste as plain text".
      const vocabKey = mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === "v" && !isEditable(e.target);
      if (!importKey && !vocabKey) return;
      e.preventDefault();
      // The "Aa" panel keeps the keyboard: the key does nothing while it is open.
      if (shortcutPanelOpen()) return;
      if (importKey) ref.current.onImport();
      else ref.current.onOpenVocab();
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
