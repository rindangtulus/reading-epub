import type { LoadDetail } from "foliate-js/view.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { fromFrame, visibleUnion, type Box } from "./popupPlacement";

/** Text selected on a book page. */
export interface TextSelection {
  /** New for every selection made (not when it only moves on screen). */
  id: number;
  doc: Document;
  /** Section index (for the CFI). */
  index: number;
  range: Range;
  /** The selected text, white space collapsed. */
  text: string;
  /** Visible part of the selection, in window coordinates. */
  anchor: Box;
}

/** The popup carries this attribute: pressing in it keeps the selection. */
export const SELECTION_POPUP_ATTR = "data-selection-popup";

export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

/** Visible part of `range` in window coordinates, clipped to `clip` (the reading area). */
export function anchorOf(doc: Document, range: Range, clip: Box): Box | null {
  const frame = doc.defaultView?.frameElement as HTMLElement | null | undefined;
  if (!frame?.isConnected) return null;
  const f = frame.getBoundingClientRect();
  const scaleX = frame.offsetWidth ? f.width / frame.offsetWidth : 1;
  const scaleY = frame.offsetHeight ? f.height / frame.offsetHeight : 1;
  const rects = Array.from(range.getClientRects(), (r) => fromFrame(r, f, scaleX, scaleY));
  return visibleUnion(rects, clip);
}

interface Source {
  events: EventTarget;
  containerRef: React.RefObject<HTMLElement | null>;
}

/**
 * Follows the text selection inside the book's iframes: set when a selection is made with the
 * mouse (including a double click) or the keyboard, kept in place while the page moves, and
 * cleared when the selection goes away or is no longer visible.
 */
export function useTextSelection({ events, containerRef }: Source) {
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const current = useRef<TextSelection | null>(null);
  const nextId = useRef(1);

  const set = useCallback((next: TextSelection | null) => {
    current.current = next;
    setSelection(next);
  }, []);

  const clip = useCallback((): Box | null => containerRef.current?.getBoundingClientRect() ?? null, [containerRef]);

  /** Reads the selection of `doc` after a mouse or keyboard selection ends. */
  const read = useCallback(
    (doc: Document, index: number) => {
      const sel = doc.getSelection();
      const area = clip();
      if (!sel || sel.isCollapsed || !sel.rangeCount || !area) {
        if (current.current?.doc === doc) set(null);
        return;
      }
      const range = sel.getRangeAt(0).cloneRange();
      const text = collapseWhitespace(sel.toString());
      const anchor = text ? anchorOf(doc, range, area) : null;
      const same = current.current?.doc === doc && current.current.range.toString() === range.toString();
      const id = same && current.current ? current.current.id : nextId.current++;
      set(anchor ? { id, doc, index, range, text, anchor } : null);
    },
    [clip, set],
  );

  /** The page moved (page turn, scrolling, resize): move along, or close when out of sight. */
  const follow = useCallback(() => {
    const s = current.current;
    const area = clip();
    if (!s) return;
    const anchor = area ? anchorOf(s.doc, s.range, area) : null;
    if (!anchor) set(null);
    else if (JSON.stringify(anchor) !== JSON.stringify(s.anchor)) set({ ...s, anchor });
  }, [clip, set]);

  useEffect(() => {
    const onLoad = (e: Event) => {
      const { doc, index } = (e as CustomEvent<LoadDetail>).detail;
      // After the mouse is let go (the selection is final; a double click selects a word).
      doc.addEventListener("pointerup", () => setTimeout(() => read(doc, index)));
      doc.addEventListener("keyup", (k) => {
        if (k.shiftKey || k.key === "Shift") read(doc, index);
      });
      doc.addEventListener("selectionchange", () => {
        if (current.current?.doc === doc && doc.getSelection()?.isCollapsed) set(null);
      });
    };
    events.addEventListener("load", onLoad);
    events.addEventListener("relocate", follow);
    window.addEventListener("resize", follow);
    return () => {
      events.removeEventListener("load", onLoad);
      events.removeEventListener("relocate", follow);
      window.removeEventListener("resize", follow);
    };
  }, [events, follow, read, set]);

  /** Clears the selection on the page and closes the popup. */
  const dismiss = useCallback(() => {
    current.current?.doc.getSelection()?.removeAllRanges();
    set(null);
  }, [set]);

  // A press anywhere outside the popup and the book page (toolbar, sidebar…) ends the selection.
  useEffect(() => {
    if (!selection) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest(`[${SELECTION_POPUP_ATTR}]`)) return;
      dismiss();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [selection, dismiss]);

  return { selection, dismiss };
}
