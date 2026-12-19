import { useEffect, useRef } from "react";

export interface ReaderKeyHandlers {
  onLeft(): void;
  onRight(): void;
  /** +1 larger, -1 smaller, 0 back to the default size. */
  onFontSize(step: -1 | 0 | 1): void;
  onNextTheme(): void;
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
 * Reader shortcuts (CLAUDE.md). Key presses inside the book's iframes are forwarded to `window`
 * by useFoliateView, so one listener covers both. None act while typing in a control.
 * - ArrowLeft / ArrowRight: page left / right (direction-aware in foliate-js)
 * - Ctrl/Cmd + = / - / 0: larger / smaller / default font size
 * - T: next theme
 */
export function useReaderKeys(handlers: ReaderKeyHandlers) {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTypingTarget(e.target)) return;
      const command = e.ctrlKey || e.metaKey;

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
      } else if ((e.key === "t" || e.key === "T") && !e.repeat) {
        e.preventDefault();
        ref.current.onNextTheme();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
