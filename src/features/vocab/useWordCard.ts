import type { LoadDetail } from "foliate-js/view.js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Box } from "../highlights/popupPlacement";
import { anchorOf } from "../highlights/useTextSelection";

/** The word card carries this attribute: pressing in it keeps it open. */
export const WORD_CARD_ATTR = "data-word-card";

/** An underlined word that was clicked: its card shows next to it. */
export interface OpenWord {
  vocabId: number;
  doc: Document;
  range: Range;
  /** Visible part of the word, in window coordinates. */
  anchor: Box;
}

interface Source {
  events: EventTarget;
  containerRef: React.RefObject<HTMLElement | null>;
}

/**
 * The open word card: next to its word, following it while the page moves; closed when the
 * word goes out of sight, on a press outside the card (also on the page) or by `close`.
 */
export function useWordCard({ events, containerRef }: Source) {
  const [card, setCard] = useState<OpenWord | null>(null);
  const current = useRef<OpenWord | null>(null);

  const set = useCallback((next: OpenWord | null) => {
    current.current = next;
    setCard(next);
  }, []);
  const close = useCallback(() => set(null), [set]);
  const clip = useCallback(() => containerRef.current?.getBoundingClientRect() ?? null, [containerRef]);

  /** Opens the card of a word on the page. */
  const open = useCallback(
    (word: { vocabId: number; doc: Document; range: Range }) => {
      const area = clip();
      const anchor = area ? anchorOf(word.doc, word.range, area) : null;
      set(anchor ? { ...word, anchor } : null);
    },
    [clip, set],
  );

  useEffect(() => {
    const follow = () => {
      const c = current.current;
      if (!c) return;
      const area = clip();
      const anchor = area ? anchorOf(c.doc, c.range, area) : null;
      if (!anchor) set(null);
      else if (JSON.stringify(anchor) !== JSON.stringify(c.anchor)) set({ ...c, anchor });
    };
    // Any press on the page closes it; a click on an underlined word then opens that one.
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
  }, [events, clip, set]);

  // A press outside the card (toolbar, sidebar…) closes it.
  useEffect(() => {
    if (!card) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest(`[${WORD_CARD_ATTR}]`)) return;
      close();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [card, close]);

  return { card, open, close };
}
