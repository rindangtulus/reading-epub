import type { DrawAnnotationDetail, RelocateDetail, View } from "foliate-js/view.js";
import { collapse, compare, isCFI } from "foliate-js/epubcfi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { THEMES, type ThemeId } from "../settings/reading/themes";
import { normalizeQuery, searchBook, type SearchHit } from "./bookSearch";

/** Wait after the last key press before searching (ms). */
const SEARCH_DELAY_MS = 300;
/** New hits and progress reach the list at most this often while searching (ms). */
const FLUSH_MS = 150;

export type SearchStatus = "idle" | "searching" | "done" | "stopped";

/** Marks the search hit's annotation (draw-annotation) apart from highlights. */
export const SEARCH_MARK = "searchMark";

const SVG_NS = "http://www.w3.org/2000/svg";

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Rectangles of one line that touch become one: a match over <em>ka</em>fé has a rectangle per
 * text node, and is outlined as one word.
 */
export function mergeLineRects(rects: readonly Box[]): Box[] {
  const out: Box[] = [];
  for (const r of rects) {
    if (r.right - r.left <= 0 || r.bottom - r.top <= 0) continue;
    const last = out[out.length - 1];
    const sameLine = last && Math.min(last.bottom, r.bottom) - Math.max(last.top, r.top) > (r.bottom - r.top) / 2;
    if (last && sameLine && r.left <= last.right + 2 && r.right >= last.left - 2) {
      last.left = Math.min(last.left, r.left);
      last.right = Math.max(last.right, r.right);
      last.top = Math.min(last.top, r.top);
      last.bottom = Math.max(last.bottom, r.bottom);
    } else out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  }
  return out;
}

/** The hit on screen: a light fill with an outline in the accent color. */
function drawSearchMark(rects: DOMRectList, options: Record<string, unknown> = {}): SVGElement {
  const color = typeof options.color === "string" ? options.color : THEMES.light.accent;
  const g = document.createElementNS(SVG_NS, "g");
  for (const box of mergeLineRects(Array.from(rects))) {
    const { left, top } = box;
    const width = box.right - box.left;
    const height = box.bottom - box.top;
    const r = document.createElementNS(SVG_NS, "rect");
    r.setAttribute("x", String(left - 1));
    r.setAttribute("y", String(top));
    r.setAttribute("width", String(width + 2));
    r.setAttribute("height", String(height));
    r.setAttribute("rx", "3");
    r.setAttribute("fill", color);
    r.setAttribute("fill-opacity", "0.25");
    r.setAttribute("stroke", color);
    r.setAttribute("stroke-width", "2");
    g.append(r);
  }
  return g;
}

interface Source {
  events: EventTarget;
  getView(): View | null;
}

/** Position of a hit next to the page on screen: index of the first hit at or after it. */
function firstHitFrom(hits: readonly SearchHit[], location: RelocateDetail | null, dir: 1 | -1): number {
  const here = location?.cfi && isCFI.test(location.cfi) ? collapse(location.cfi) : null;
  if (!here) return dir > 0 ? 0 : hits.length - 1;
  const cmp = (h: SearchHit) => (isCFI.test(h.cfi) ? compare(h.cfi, here) : 0);
  if (dir > 0) {
    const i = hits.findIndex((h) => cmp(h) >= 0);
    return i < 0 ? 0 : i;
  }
  for (let i = hits.length - 1; i >= 0; i--) if (cmp(hits[i]) < 0) return i;
  return hits.length - 1;
}

/**
 * Search in the book (Fase 4d): the query, its hits as they come in, and the hit gone to,
 * which is marked on the page until the search is emptied or `clearMark` is called (the
 * sidebar closed). A new query stops the search still running.
 */
export function useBookSearch(
  { events, getView }: Source,
  /** False until the book is open; a new book starts a new search. */
  ready: boolean,
  theme: ThemeId,
  location: RelocateDetail | null,
  /** The mark is gone from `cfi`: a highlight of exactly that text must be drawn again. */
  onMarkRemoved: (cfi: string) => void,
) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [status, setStatus] = useState<SearchStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [current, setCurrent] = useState(-1);
  const hitsRef = useRef<SearchHit[]>([]);
  const currentRef = useRef(-1);
  const mark = useRef<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const themeRef = useRef(theme);
  const locationRef = useRef(location);
  const onMarkRemovedRef = useRef(onMarkRemoved);
  useEffect(() => {
    themeRef.current = theme;
    locationRef.current = location;
    onMarkRemovedRef.current = onMarkRemoved;
  });

  /** Moves the mark on the page to `cfi` (or takes it away). */
  const setMark = useCallback(
    (cfi: string | null) => {
      const view = getView();
      const old = mark.current;
      if (old === cfi) return;
      mark.current = cfi;
      if (view && old) {
        view.deleteAnnotation({ value: old }).then(() => onMarkRemovedRef.current(old), console.error);
      }
      if (view && cfi) view.addAnnotation({ value: cfi, [SEARCH_MARK]: true }).catch(console.error);
    },
    [getView],
  );

  const clearMark = useCallback(() => setMark(null), [setMark]);

  // Draw the mark (in this theme's accent color), also when its section is shown again.
  useEffect(() => {
    const onDraw = (e: Event) => {
      const { draw, annotation } = (e as CustomEvent<DrawAnnotationDetail>).detail;
      if (annotation[SEARCH_MARK]) draw(drawSearchMark, { color: THEMES[themeRef.current].accent });
    };
    const onCreateOverlay = (e: Event) => {
      const { index } = (e as CustomEvent<{ index: number }>).detail;
      const view = getView();
      const cfi = mark.current;
      if (!view || !cfi) return;
      try {
        if (view.resolveCFI(cfi).index !== index) return;
      } catch {
        return;
      }
      view.addAnnotation({ value: cfi, [SEARCH_MARK]: true }).catch(console.error);
    };
    events.addEventListener("draw-annotation", onDraw);
    events.addEventListener("create-overlay", onCreateOverlay);
    return () => {
      events.removeEventListener("draw-annotation", onDraw);
      events.removeEventListener("create-overlay", onCreateOverlay);
    };
  }, [events, getView]);

  // A new theme: the mark in its accent color.
  useEffect(() => {
    const view = getView();
    const cfi = mark.current;
    if (view && cfi) view.addAnnotation({ value: cfi, [SEARCH_MARK]: true }).catch(console.error);
  }, [theme, getView]);

  // Search when the query changes (after a short pause in typing); the old search stops.
  const q = normalizeQuery(query);
  useEffect(() => {
    hitsRef.current = [];
    currentRef.current = -1;
    setHits([]);
    setCurrent(-1);
    setProgress(0);
    setMark(null);
    const view = getView();
    if (!q || !ready || !view) {
      setStatus("idle");
      return;
    }
    setStatus("searching");
    const controller = new AbortController();
    let buffer: SearchHit[] = [];
    let latestProgress = 0;
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      flushTimer = null;
      if (buffer.length) {
        hitsRef.current = [...hitsRef.current, ...buffer];
        buffer = [];
        setHits(hitsRef.current);
      }
      setProgress(latestProgress);
    };
    const schedule = () => {
      flushTimer ??= setTimeout(flush, FLUSH_MS);
    };
    const start = setTimeout(() => {
      searchBook(view, q, controller.signal, {
        onHits: (found) => {
          buffer.push(...found);
          schedule();
        },
        onProgress: (p) => {
          latestProgress = p;
          schedule();
        },
      })
        .then(() => {
          if (controller.signal.aborted) return;
          if (flushTimer) clearTimeout(flushTimer);
          flush();
          setStatus("done");
        })
        .catch((err: unknown) => {
          console.error("Search failed", err);
          if (!controller.signal.aborted) setStatus("done");
        });
    }, SEARCH_DELAY_MS);
    stopRef.current = () => {
      if (controller.signal.aborted) return;
      controller.abort();
      if (flushTimer) clearTimeout(flushTimer);
      flush();
      setStatus("stopped");
    };
    return () => {
      clearTimeout(start);
      controller.abort();
      if (flushTimer) clearTimeout(flushTimer);
      stopRef.current = null;
    };
  }, [q, ready, getView, setMark]);

  /** Goes to hit `i` and marks it on the page. */
  const go = useCallback(
    (i: number) => {
      const hit = hitsRef.current[i];
      const view = getView();
      if (!hit || !view) return;
      currentRef.current = i;
      setCurrent(i);
      setMark(hit.cfi);
      view.goTo(hit.cfi).catch(console.error);
    },
    [getView, setMark],
  );

  /**
   * The next (1) or previous (-1) hit, round the book. The first step goes to the first hit
   * from the page on screen. False when there is nothing to go to.
   */
  const step = useCallback(
    (dir: 1 | -1): boolean => {
      const list = hitsRef.current;
      if (!list.length) return false;
      const i = currentRef.current;
      go(i < 0 ? firstHitFrom(list, locationRef.current, dir) : (i + dir + list.length) % list.length);
      return true;
    },
    [go],
  );

  const stop = useCallback(() => stopRef.current?.(), []);

  return { query, setQuery, normalized: q, hits, status, progress, current, go, step, stop, clearMark };
}
