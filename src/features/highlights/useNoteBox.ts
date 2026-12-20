import type { LoadDetail, View } from "foliate-js/view.js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Box } from "./popupPlacement";
import { anchorOf } from "./useTextSelection";

/** The note box carries this attribute: pressing in it keeps it open. */
export const NOTE_BOX_ATTR = "data-note-box";

export interface OpenNote {
  /** The highlight whose note is open. */
  id: number;
  cfi: string;
  /** Visible part of the highlight, in window coordinates. */
  anchor: Box;
}

interface Source {
  events: EventTarget;
  getView(): View | null;
  containerRef: React.RefObject<HTMLElement | null>;
}

const isRange = (v: unknown): v is Range =>
  typeof v === "object" && v !== null && "startContainer" in v && "cloneRange" in v;

/** Where the highlight with this CFI is on screen, or null when it isn't shown. */
function locate(view: View, cfi: string, clip: Box): Box | null {
  try {
    const { index, anchor } = view.resolveCFI(cfi);
    const content = view.renderer?.getContents?.().find((c) => c.index === index);
    const range = content && anchor?.(content.doc);
    return content && isRange(range) ? anchorOf(content.doc, range, clip) : null;
  } catch {
    return null;
  }
}

/**
 * The open note box: next to its highlight, following it while the page moves; closed when the
 * highlight goes out of sight, on a press outside the box (also on the page) or by `close`.
 */
export function useNoteBox({ events, getView, containerRef }: Source) {
  const [open, setOpen] = useState<OpenNote | null>(null);
  const current = useRef<OpenNote | null>(null);

  const set = useCallback((next: OpenNote | null) => {
    current.current = next;
    setOpen(next);
  }, []);
  const close = useCallback(() => set(null), [set]);

  const clip = useCallback((): Box | null => containerRef.current?.getBoundingClientRect() ?? null, [containerRef]);

  /** Opens the note of a highlight shown on the page; false when it isn't on screen. */
  const openNote = useCallback(
    (id: number, cfi: string): boolean => {
      const view = getView();
      const area = clip();
      const anchor = view && area ? locate(view, cfi, area) : null;
      set(anchor ? { id, cfi, anchor } : null);
      return !!anchor;
    },
    [getView, clip, set],
  );

  useEffect(() => {
    const follow = () => {
      const o = current.current;
      if (!o) return;
      const view = getView();
      const area = clip();
      const anchor = view && area ? locate(view, o.cfi, area) : null;
      if (!anchor) set(null);
      else if (JSON.stringify(anchor) !== JSON.stringify(o.anchor)) set({ ...o, anchor });
    };
    const onLoad = (e: Event) => {
      const { doc } = (e as CustomEvent<LoadDetail>).detail;
      doc.addEventListener("pointerdown", () => {
        if (current.current) set(null);
      });
    };
    events.addEventListener("relocate", follow);
    events.addEventListener("load", onLoad);
    window.addEventListener("resize", follow);
    return () => {
      events.removeEventListener("relocate", follow);
      events.removeEventListener("load", onLoad);
      window.removeEventListener("resize", follow);
    };
  }, [events, getView, clip, set]);

  // A press outside the box (toolbar, sidebar…) closes it.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest(`[${NOTE_BOX_ATTR}]`)) return;
      close();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, close]);

  return { open, openNote, close };
}
