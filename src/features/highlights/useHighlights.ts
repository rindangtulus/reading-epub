import { Overlayer } from "foliate-js/overlayer.js";
import type { DrawAnnotationDetail, View } from "foliate-js/view.js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ThemeId } from "../settings/reading/themes";
import { highlightPaint, isHighlightColor, type HighlightColor } from "./highlightColors";
import { listHighlights, saveHighlight, type Highlight } from "./highlightsRepo";
import type { TextSelection } from "./useTextSelection";

interface Source {
  events: EventTarget;
  getView(): View | null;
  /** The element around <foliate-view>: the highlight blend settings are set on it. */
  containerRef: React.RefObject<HTMLElement | null>;
}

/** What travels with each annotation to the draw-annotation event. */
interface HighlightAnnotation {
  value: string;
  color: HighlightColor;
  [key: string]: unknown;
}

const annotationOf = (h: Highlight): HighlightAnnotation => ({ value: h.cfi_range, color: h.color });

/**
 * The book's highlights, drawn with the foliate-js overlayer (the book's DOM is not touched):
 * every time a section is shown (its overlayer is created), again in the colors of a new theme,
 * and right away when one is added. foliate-js itself redraws them when the text moves (font,
 * size, margin, columns, scrolling, window size).
 */
export function useHighlights({ events, getView, containerRef }: Source, bookId: number, theme: ThemeId) {
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const list = useRef<Highlight[]>([]);
  const themeRef = useRef(theme);

  /** Draws (or draws again) every highlight in the sections on screen; the rest wait. */
  const drawAll = useCallback(() => {
    const view = getView();
    if (!view) return;
    for (const h of list.current) view.addAnnotation(annotationOf(h)).catch(console.error);
  }, [getView]);

  // Load the book's highlights; draw those already on screen.
  useEffect(() => {
    let cancelled = false;
    list.current = [];
    setHighlights([]);
    listHighlights(bookId)
      .then((rows) => {
        if (cancelled) return;
        list.current = rows;
        setHighlights(rows);
        drawAll();
      })
      .catch((err: unknown) => console.error("Highlights not loaded", err));
    return () => {
      cancelled = true;
    };
  }, [bookId, drawAll]);

  useEffect(() => {
    // A section was rendered: draw its highlights.
    const onCreateOverlay = (e: Event) => {
      const { index } = (e as CustomEvent<{ index: number }>).detail;
      const view = getView();
      if (!view) return;
      for (const h of list.current) {
        let section: number;
        try {
          section = view.resolveCFI(h.cfi_range).index;
        } catch {
          continue; // a CFI this edition of the book doesn't have
        }
        if (section === index) view.addAnnotation(annotationOf(h)).catch(console.error);
      }
    };
    // foliate-js found the text of an annotation: paint it in the theme's color.
    const onDraw = (e: Event) => {
      const { draw, annotation } = (e as CustomEvent<DrawAnnotationDetail>).detail;
      const color = isHighlightColor(annotation.color) ? annotation.color : "yellow";
      draw(Overlayer.highlight, { color: highlightPaint(themeRef.current, color).fill });
    };
    events.addEventListener("create-overlay", onCreateOverlay);
    events.addEventListener("draw-annotation", onDraw);
    return () => {
      events.removeEventListener("create-overlay", onCreateOverlay);
      events.removeEventListener("draw-annotation", onDraw);
    };
  }, [events, getView]);

  // Theme: how highlights blend into the page (read by the overlayer through CSS variables),
  // and their colors.
  useEffect(() => {
    themeRef.current = theme;
    const el = containerRef.current;
    const paint = highlightPaint(theme, "yellow");
    el?.style.setProperty("--overlayer-highlight-opacity", String(paint.opacity));
    el?.style.setProperty("--overlayer-highlight-blend-mode", paint.blend);
    drawAll();
  }, [theme, containerRef, drawAll]);

  /**
   * Highlights the selected text: drawn at once, then saved. `fallbackChapter` names the
   * chapter when the table of contents has no entry for the section.
   */
  const addHighlight = useCallback(
    async (sel: TextSelection, color: HighlightColor, fallbackChapter: string | null): Promise<Highlight> => {
      const view = getView();
      if (!view) throw new Error("Tidak ada buku yang terbuka.");
      const cfi = view.getCFI(sel.index, sel.range);
      const drawn = await view.addAnnotation({ value: cfi, color });
      try {
        const saved = await saveHighlight({
          book_id: bookId,
          cfi_range: cfi,
          text: sel.text,
          color,
          chapter_title: drawn?.label || fallbackChapter || null,
        });
        list.current = [...list.current.filter((h) => h.cfi_range !== cfi), saved];
        setHighlights(list.current);
        return saved;
      } catch (err) {
        // Not saved: don't leave a highlight on the page that would be gone next time.
        const previous = list.current.find((h) => h.cfi_range === cfi);
        if (previous) view.addAnnotation(annotationOf(previous)).catch(console.error);
        else view.deleteAnnotation({ value: cfi }).catch(console.error);
        throw err;
      }
    },
    [bookId, getView],
  );

  return { highlights, addHighlight };
}
