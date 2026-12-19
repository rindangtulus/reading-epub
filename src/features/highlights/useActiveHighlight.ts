import type { LoadDetail } from "foliate-js/view.js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Highlight } from "./highlightsRepo";
import type { Box } from "./popupPlacement";
import { anchorOf, SELECTION_POPUP_ATTR } from "./useTextSelection";

/** A saved highlight that was clicked on the page: the popup shows for it. */
export interface ActiveHighlight {
  id: number;
  doc: Document;
  range: Range;
  /** Visible part of the highlight, in window coordinates. */
  anchor: Box;
}

interface Source {
  events: EventTarget;
  containerRef: React.RefObject<HTMLElement | null>;
}

/**
 * The highlight clicked on the page (foliate-js "show-annotation"), for the popup with its
 * color and "Hapus". Closed by a press anywhere else (on the page or outside the popup), and
 * when it moves out of sight.
 */
export function useActiveHighlight({ events, containerRef }: Source, highlights: readonly Highlight[]) {
  const [active, setActive] = useState<ActiveHighlight | null>(null);
  const current = useRef<ActiveHighlight | null>(null);
  const rows = useRef(highlights);
  useEffect(() => {
    rows.current = highlights;
  }, [highlights]);

  const set = useCallback((next: ActiveHighlight | null) => {
    current.current = next;
    setActive(next);
  }, []);
  const close = useCallback(() => set(null), [set]);

  useEffect(() => {
    const clip = () => containerRef.current?.getBoundingClientRect() ?? null;
    const onShow = (e: Event) => {
      const { value, range } = (e as CustomEvent<{ value: string; range: Range }>).detail;
      const row = rows.current.find((h) => h.cfi_range === value);
      const doc = range.startContainer.ownerDocument;
      const area = clip();
      const anchor = row && doc && area ? anchorOf(doc, range, area) : null;
      set(row && doc && anchor ? { id: row.id, doc, range, anchor } : null);
    };
    // Any press on the page closes it; a click on a highlight then opens that one.
    const onLoad = (e: Event) => {
      const { doc } = (e as CustomEvent<LoadDetail>).detail;
      doc.addEventListener("pointerdown", () => {
        if (current.current) set(null);
      });
    };
    const follow = () => {
      const a = current.current;
      const area = clip();
      if (!a) return;
      const anchor = area ? anchorOf(a.doc, a.range, area) : null;
      if (!anchor) set(null);
      else if (JSON.stringify(anchor) !== JSON.stringify(a.anchor)) set({ ...a, anchor });
    };
    events.addEventListener("show-annotation", onShow);
    events.addEventListener("load", onLoad);
    events.addEventListener("relocate", follow);
    window.addEventListener("resize", follow);
    return () => {
      events.removeEventListener("show-annotation", onShow);
      events.removeEventListener("load", onLoad);
      events.removeEventListener("relocate", follow);
      window.removeEventListener("resize", follow);
    };
  }, [events, containerRef, set]);

  // A press outside the popup (toolbar, sidebar…) closes it.
  useEffect(() => {
    if (!active) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest(`[${SELECTION_POPUP_ATTR}]`)) return;
      close();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [active, close]);

  return { active, close };
}
