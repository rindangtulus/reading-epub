import { Overlayer } from "foliate-js/overlayer.js";
import type { DrawAnnotationDetail, View } from "foliate-js/view.js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ThemeId } from "../settings/reading/themes";
import { highlightPaint, isHighlightColor, type HighlightColor } from "./highlightColors";
import { deleteHighlights, listHighlights, saveHighlight, type Highlight } from "./highlightsRepo";
import { mergeNotes, mergeOverlapping } from "./mergeRanges";
import { collapseWhitespace, type TextSelection } from "./useTextSelection";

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

const isRange = (v: unknown): v is Range =>
  typeof v === "object" && v !== null && "startContainer" in v && "cloneRange" in v;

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

  /** This section's highlights in `doc`, with their ranges. */
  const rangesIn = useCallback(
    (view: View, doc: Document, index: number) =>
      list.current.flatMap((h) => {
        try {
          const res = view.resolveCFI(h.cfi_range);
          if (res.index !== index) return [];
          const range = res.anchor?.(doc);
          // Not `instanceof Range`: the range belongs to the book iframe, a different realm.
          return isRange(range) ? [{ h, range }] : [];
        } catch {
          return []; // a CFI this edition of the book doesn't have
        }
      }),
    [],
  );

  const replaceInList = (remove: (h: Highlight) => boolean, add: Highlight[] = []) => {
    list.current = [...list.current.filter((h) => !remove(h)), ...add];
    setHighlights(list.current);
  };

  /**
   * Highlights the selected text: drawn at once, then saved. Highlights the selection overlaps
   * become part of it (one highlight in the new color, their notes kept), so colors never pile
   * up on the same text; a selection inside a highlight changes that highlight's color.
   * `fallbackChapter` names the chapter when the table of contents has no entry for it.
   */
  const addHighlight = useCallback(
    async (sel: TextSelection, color: HighlightColor, fallbackChapter: string | null): Promise<Highlight> => {
      const view = getView();
      if (!view) throw new Error("Tidak ada buku yang terbuka.");
      const { merged, union } = mergeOverlapping(sel.range, rangesIn(view, sel.doc, sel.index));
      const cfi = view.getCFI(sel.index, union);
      const same = merged.find((m) => m.h.cfi_range === cfi)?.h;
      const absorbed = merged.map((m) => m.h).filter((h) => h !== same);

      for (const h of absorbed) view.deleteAnnotation({ value: h.cfi_range }).catch(console.error);
      const drawn = await view.addAnnotation({ value: cfi, color });
      let saved: Highlight;
      try {
        saved = await saveHighlight({
          book_id: bookId,
          cfi_range: cfi,
          text: collapseWhitespace(union.toString()),
          color,
          chapter_title: same?.chapter_title ?? (drawn?.label || fallbackChapter || null),
          note: absorbed.length ? mergeNotes([same?.note ?? null, ...absorbed.map((h) => h.note)]) : null,
        });
      } catch (err) {
        // Not saved: put the page back as it was, so it shows what will be there next time.
        if (same) view.addAnnotation(annotationOf(same)).catch(console.error);
        else view.deleteAnnotation({ value: cfi }).catch(console.error);
        for (const h of absorbed) view.addAnnotation(annotationOf(h)).catch(console.error);
        throw err;
      }
      try {
        await deleteHighlights(absorbed.map((h) => h.id));
      } catch (err) {
        // The merged rows are still there and would come back: keep showing them.
        for (const h of absorbed) view.addAnnotation(annotationOf(h)).catch(console.error);
        replaceInList((h) => h.cfi_range === cfi, [saved]);
        throw err;
      }
      replaceInList((h) => h.cfi_range === cfi || absorbed.includes(h), [saved]);
      return saved;
    },
    [bookId, getView, rangesIn],
  );

  /** A saved highlight in another color. */
  const recolorHighlight = useCallback(
    async (highlight: Highlight, color: HighlightColor): Promise<Highlight> => {
      const saved = await saveHighlight({ ...highlight, color });
      getView()?.addAnnotation(annotationOf(saved)).catch(console.error);
      replaceInList((h) => h.id === saved.id, [saved]);
      return saved;
    },
    [getView],
  );

  /** Deletes a highlight (and its note) and takes it off the page. */
  const removeHighlight = useCallback(
    async (highlight: Highlight): Promise<void> => {
      await deleteHighlights([highlight.id]);
      getView()?.deleteAnnotation({ value: highlight.cfi_range }).catch(console.error);
      replaceInList((h) => h.id === highlight.id);
    },
    [getView],
  );

  return { highlights, addHighlight, recolorHighlight, removeHighlight };
}
