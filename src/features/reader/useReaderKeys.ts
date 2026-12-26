import { useEffect, useRef } from "react";
import { shortcutPanelOpen } from "../../lib/useGlobalShortcuts";

export interface ReaderKeyHandlers {
  onLeft(): void;
  onRight(): void;
  /** +1 larger, -1 smaller, 0 back to the default size. */
  onFontSize(step: -1 | 0 | 1): void;
  onNextTheme(): void;
  onToggleFullscreen(): void;
  /** S: open or close the sidebar (table of contents, highlights, bookmarks). */
  onToggleSidebar(): void;
  /** Ctrl/Cmd + B: mark the page, or take its mark away. */
  onToggleBookmark(): void;
  /** H: highlight the selected text in the last color. */
  onHighlight(): void;
  /** N: highlight the selected text and open its note (or the note of a clicked highlight). */
  onHighlightNote(): void;
  /** V: save the selected word (or short phrase) to Vocab. */
  onSaveWord(): void;
  /** Ctrl/Cmd + F: the search tab, with the focus in its box. */
  onFind(): void;
  /** F3 / Shift+F3: the next / previous search hit. */
  onFindStep(dir: 1 | -1): void;
  /** Esc that no open dialog took. */
  onEscape(): void;
}

/** Text fields, sliders, selects: keys there belong to the control. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === "input" || tag === "textarea" || tag === "select" || (target as HTMLElement).isContentEditable
  );
}

/** Ctrl/Cmd + key → font size step (both the main keys and the numeric keypad). */
const FONT_SIZE_KEYS: Readonly<Record<string, -1 | 0 | 1>> = {
  "=": 1,
  "+": 1,
  "-": -1,
  _: -1,
  "0": 0,
};

/**
 * Keys that still act while the "Aa" panel is open (F11 is handled before): the panel's own font
 * size and theme, and Esc, which closes it. The page behind it stays put.
 */
function worksOverPanel(e: KeyboardEvent): boolean {
  if (e.altKey) return false;
  if (e.key === "Escape") return true;
  if (e.ctrlKey || e.metaKey) return FONT_SIZE_KEYS[e.key] !== undefined;
  return e.key === "t" || e.key === "T";
}

/**
 * Reader shortcuts (CLAUDE.md). Key presses inside the book's iframes are forwarded to `window`
 * by useFoliateView, so one listener covers both. None act while typing in a control.
 * - ArrowLeft / ArrowRight: page left / right (direction-aware in foliate-js)
 * - Ctrl/Cmd + = / - / 0: larger / smaller / default font size
 * - T: next theme
 * - H / N: highlight the selection / highlight it and open its note
 * - V: save the selected word to Vocab
 * - S: sidebar open / closed; Ctrl/Cmd + B: bookmark the page or take the mark away
 * - Ctrl/Cmd + F: search in the book; F3 / Shift+F3: next / previous hit (also while typing)
 * - F11: full screen on / off
 * - Esc: close a note, the word card, a popup or an open panel, then leave full screen (see
 *   ReaderPage)
 * While the "Aa" panel is open only Ctrl/Cmd + = / - / 0, T, F11 and Esc act (worksOverPanel).
 */
export function useReaderKeys(handlers: ReaderKeyHandlers) {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      // F11 works everywhere, also in a text field (it never types anything).
      if (e.key === "F11" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) ref.current.onToggleFullscreen();
        return;
      }
      if (shortcutPanelOpen() && !worksOverPanel(e)) return;
      if (e.key === "F3" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        ref.current.onFindStep(e.shiftKey ? -1 : 1);
        return;
      }
      // Ctrl/Cmd + F also from a text field (the highlight search, a note): it opens the search.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === "f" || e.key === "F")) {
        e.preventDefault();
        if (!e.repeat && !document.querySelector("dialog[open]")) ref.current.onFind();
        return;
      }
      if (isTypingTarget(e.target)) return;
      // An open dialog (the "Aa" panel, a confirmation) closes on Esc itself: that comes first.
      if (e.key === "Escape") {
        if (!e.repeat && !document.querySelector("dialog[open]")) ref.current.onEscape();
        return;
      }
      const command = e.ctrlKey || e.metaKey;

      if (command && !e.altKey && !e.shiftKey && (e.key === "b" || e.key === "B")) {
        e.preventDefault();
        if (!e.repeat) ref.current.onToggleBookmark();
        return;
      }
      if (command && !e.altKey) {
        const step = FONT_SIZE_KEYS[e.key];
        if (step === undefined) return;
        e.preventDefault();
        ref.current.onFontSize(step);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        ref.current.onLeft();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        ref.current.onRight();
      } else if (e.repeat) {
        return;
      } else if (e.key === "t" || e.key === "T") {
        e.preventDefault();
        ref.current.onNextTheme();
      } else if (e.key === "h" || e.key === "H") {
        e.preventDefault();
        ref.current.onHighlight();
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        ref.current.onHighlightNote();
      } else if (e.key === "v" || e.key === "V") {
        e.preventDefault();
        ref.current.onSaveWord();
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        ref.current.onToggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
