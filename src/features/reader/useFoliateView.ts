import { useCallback, useLayoutEffect, useRef, useState } from "react";
import "foliate-js/view.js"; // registers the <foliate-view> custom element
import {
  UnsupportedTypeError,
  type Book,
  type RelocateDetail,
  type ResolvedTarget,
  type View,
} from "foliate-js/view.js";
import { epubProblemMessage, openEpubBook } from "../../lib/epubBook";
import type { PaginatorLayout } from "../settings/reading/paginatorLayout";
import { originalHref } from "./externalHref";
import { findExtraLink, findLink, type PageLink } from "./extraLinks";
import { guardBookSections, sectionFailed } from "./guardSections";

export type ReaderStatus = "idle" | "loading" | "ready" | "error";

/**
 * A relocate event plus whether the renderer is on the book's last page, and why it moved (the
 * renderer's reason: "page", "scroll" and "snap" are the reader turning pages; "navigation" a
 * jump; "anchor" a new layout keeping its place).
 */
export type ReaderLocation = RelocateDetail & {
  atEnd?: boolean;
  reason?: string;
  /** Set while the book is being opened at its first place (not the reader moving). */
  opening?: boolean;
  /**
   * The section here couldn't be cleaned and shows an error instead (guardSections): this place
   * is not the reader's position and must not be saved.
   */
  sectionError?: boolean;
};

/**
 * Where an opened book was shown: at the saved position, at the start of the saved chapter
 * (the position inside it no longer exists, e.g. another edition of the file), or at the start
 * of the book (no position, or its chapter is gone).
 */
export type OpenedAt = "position" | "chapter" | "start";

export interface FoliateViewApi {
  /** Attach to the element that will host <foliate-view>. */
  containerRef: React.RefObject<HTMLDivElement | null>;
  status: ReaderStatus;
  error: string | null;
  book: Book | null;
  location: ReaderLocation | null;
  /** Opens the book at `cfi` (falling back safely, see OpenedAt), or at its start when null. */
  openFile(file: File, cfi?: string | null): Promise<OpenedAt | null>;
  goLeft(): void;
  goRight(): void;
  goTo(href: string): void;
  /**
   * CSS for the book pages (buildReaderCSS), applied at once without moving the reading
   * position, and to every book opened later.
   */
  setStyles(css: string): void;
  /**
   * Margin, columns and reading mode (paginatorLayout), applied at once keeping the reading
   * position, and to every book opened later. Not for fixed-layout books.
   */
  setLayout(layout: PaginatorLayout): void;
  /** Hides the mouse pointer over the book pages (full screen, idle). */
  setCursorHidden(hidden: boolean): void;
  /**
   * The current view's "load", "relocate", "create-overlay", "draw-annotation",
   * "show-annotation" and "external-link" events, passed on as they come (same `detail`,
   * synchronously; "external-link" has the book's own URL in `href_`). Stays the same object
   * while views come and go, so features can listen once.
   */
  events: EventTarget;
  /** The current <foliate-view>, for annotations; null while none is open. */
  getView(): View | null;
}

const PASSED_ON = ["load", "relocate", "create-overlay", "draw-annotation", "show-annotation", "external-link"] as const;

/** Empty, broken and DRM-protected books read the same as at import (epubBook.ts). */
function describeError(err: unknown): string {
  const problem = epubProblemMessage(err);
  if (problem) return problem;
  if (err instanceof Error) return `Buku tidak bisa dibuka: ${err.message}`;
  return "Buku tidak bisa dibuka.";
}

/**
 * Re-dispatches key presses from a book section's iframe on the main window, so app shortcuts
 * keep working while focus is inside the book.
 */
function forwardKeys(doc: Document) {
  doc.addEventListener("keydown", (e) => {
    const forwarded = new KeyboardEvent("keydown", {
      key: e.key,
      code: e.code,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey,
      shiftKey: e.shiftKey,
      repeat: e.repeat,
      bubbles: true,
      cancelable: true,
    });
    if (!window.dispatchEvent(forwarded)) e.preventDefault();
  });
}

/**
 * Re-dispatches mouse movement inside a book section's iframe on the main window, in the main
 * window's coordinates, so full screen notices the pointer near the screen edges and wakes the
 * hidden cursor.
 */
function forwardPointer(doc: Document) {
  doc.addEventListener("mousemove", (e) => {
    const frame = doc.defaultView?.frameElement;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    window.dispatchEvent(
      new MouseEvent("mousemove", { clientX: rect.left + e.clientX, clientY: rect.top + e.clientY }),
    );
  });
}

const IDLE_ATTR = "data-reader-idle";

/** Lets a section hide the mouse pointer (full screen, idle) by setting IDLE_ATTR on its root. */
function prepareCursor(doc: Document, hidden: boolean) {
  const style = doc.createElement("style");
  style.textContent = `html[${IDLE_ATTR}], html[${IDLE_ATTR}] * { cursor: none !important; }`;
  doc.head?.append(style);
  doc.documentElement.toggleAttribute(IDLE_ATTR, hidden);
}

/**
 * Sets the paginator attributes for `layout`. `flow` goes last: its
 * change lays the section out again with all the new values. Other attributes only set CSS
 * variables (a column count change doesn't even resize), so the caller renders explicitly.
 */
function applyLayout(view: View, layout: PaginatorLayout): void {
  const renderer = view.renderer;
  if (!renderer || view.isFixedLayout) return;
  const attrs: Array<[string, string]> = [
    ["gap", layout.gap],
    ["max-column-count", String(layout.maxColumnCount)],
    ["max-inline-size", layout.maxInlineSize],
  ];
  let changed = false;
  for (const [name, value] of attrs) {
    if (renderer.getAttribute(name) !== value) {
      renderer.setAttribute(name, value);
      changed = true;
    }
  }
  if (renderer.getAttribute("flow") !== layout.flow) renderer.setAttribute("flow", layout.flow);
  else if (changed) renderer.render?.();
}

/**
 * Scrolled mode, at the very end (or start) of the book: foliate-js would try to open a section
 * that doesn't exist there, throw, and stay locked so no page key works anymore (see VENDOR.md).
 * Paginated mode guards this itself.
 */
function atScrolledBookEdge(view: View, dir: 1 | -1): boolean {
  const r = view.renderer;
  const sections = view.book?.sections;
  const index = view.lastLocation?.section?.current;
  if (!r?.scrolled || !sections || index === undefined) return false;
  const hasNeighbour = sections.some((s, i) => (dir > 0 ? i > index : i < index) && s.linear !== "no");
  if (hasNeighbour) return false;
  return dir > 0 ? (r.viewSize ?? 0) - (r.end ?? 0) <= 2 : (r.start ?? 0) <= 0;
}

/**
 * Clicks on links foliate-js doesn't handle (image map areas, SVG xlink:href links, see
 * findExtraLink): a link out of the book is blocked and announced like foliate-js's own
 * ("external-link" on `events`); a link inside the book is followed.
 *
 * Middle and right clicks on any link out of the book are announced too: the browser would open or
 * offer to copy the prefixed URL (externalHref) instead of the book's own.
 */
function handleExtraLinks(doc: Document, index: number, view: View, events: EventTarget) {
  const resolve = (href: string) => view.book?.sections[index]?.resolveHref?.(href) ?? href;
  const announce = (link: PageLink) =>
    events.dispatchEvent(
      new CustomEvent("external-link", { detail: { a: link.element, href_: originalHref(link.href) } }),
    );
  doc.addEventListener("click", (e) => {
    const link = findExtraLink(e.target);
    if (!link) return;
    e.preventDefault();
    const book = view.book;
    const href = resolve(link.href);
    // foliate-js rewrote internal xlink:href links to blob URLs; there is no chapter to go to.
    if (/^blob:/i.test(href)) return;
    if (book?.isExternal?.(href)) {
      announce(link);
    } else {
      view.goTo(href).catch(console.error);
    }
  });
  const announceOutside = (e: MouseEvent) => {
    const link = findLink(e.target);
    if (!link || !view.book?.isExternal?.(resolve(link.href))) return;
    e.preventDefault();
    announce(link);
  };
  doc.addEventListener("auxclick", (e) => {
    if (e.button === 1) announceOutside(e);
  });
  doc.addEventListener("contextmenu", announceOutside);
}

/** The book's language from its metadata (first one), for hyphenation. */
function bookLanguage(book: Book | undefined): string | undefined {
  const lang = book?.metadata?.language;
  return (Array.isArray(lang) ? lang[0] : lang) || undefined;
}

/**
 * Shows the saved position. foliate-js's own init() would fail to open the book when the CFI's
 * path doesn't exist in the section (it throws while rendering), so resolve it here and turn
 * any failure into "start of that chapter" or "start of the book".
 */
async function showSavedPosition(view: View, cfi: string | null | undefined): Promise<OpenedAt> {
  const renderer = view.renderer;
  const sectionCount = view.book?.sections.length ?? 0;
  let target: ResolvedTarget | null = null;
  if (cfi && renderer && /^epubcfi\(.+\)$/.test(cfi)) {
    try {
      target = view.resolveCFI(cfi);
    } catch {
      target = null; // malformed CFI
    }
  }
  if (target && renderer && Number.isInteger(target.index) && target.index >= 0 && target.index < sectionCount) {
    let anchorFound = true;
    const { index, anchor } = target;
    const safeAnchor = (doc: Document) => {
      try {
        const found = anchor?.(doc);
        if (found) return found;
      } catch {
        // the path doesn't exist in this document
      }
      anchorFound = false;
      return 0; // start of the section
    };
    try {
      await renderer.goTo({ index, anchor: safeAnchor });
      view.history.pushState(cfi);
      return anchorFound ? "position" : "chapter";
    } catch (err) {
      console.warn("Saved position not shown, opening at the start", err);
    }
  }
  await view.init({ showTextStart: false });
  return "start";
}

/** Owns one <foliate-view> element: opening books, navigation and location state. */
export function useFoliateView(): FoliateViewApi {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<View | null>(null);
  const openSeq = useRef(0);
  const stylesRef = useRef("");
  const layoutRef = useRef<PaginatorLayout | null>(null);
  const cursorHiddenRef = useRef(false);
  const [events] = useState(() => new EventTarget());

  const [status, setStatus] = useState<ReaderStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [location, setLocation] = useState<ReaderLocation | null>(null);

  const destroyView = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    viewRef.current = null;
    view.close();
    view.remove();
  }, []);

  // A layout-effect cleanup runs before React detaches the DOM. foliate-js's View.destroy()
  // only unobserves the section body while the iframe is still attached; destroyed later (a
  // plain useEffect cleanup), its ResizeObserver stays on a dead document and Chrome reports
  // "ResizeObserver loop" every frame (~10% CPU) after the Reader is closed.
  useLayoutEffect(() => destroyView, [destroyView]);

  const openFile = useCallback(
    async (file: File, cfi?: string | null): Promise<OpenedAt | null> => {
      const container = containerRef.current;
      if (!container) return null;
      const seq = ++openSeq.current;

      // A fresh element per book keeps foliate-js state (history, overlays) from leaking.
      destroyView();
      setStatus("loading");
      setError(null);
      setBook(null);
      setLocation(null);

      const view = document.createElement("foliate-view");
      view.className = "block h-full w-full";
      for (const type of PASSED_ON) {
        view.addEventListener(type, (e) => {
          if (viewRef.current !== view) return;
          let { detail } = e as CustomEvent;
          // The page has the prefixed URL (externalHref); everyone else gets the book's own.
          if (type === "external-link") detail = { ...detail, href_: originalHref(detail.href_) };
          events.dispatchEvent(new CustomEvent(type, { detail }));
        });
      }
      view.addEventListener("relocate", (e) => {
        if (viewRef.current === view) {
          const sectionError = sectionFailed(view.book, e.detail.section?.current);
          setLocation({ ...e.detail, atEnd: view.renderer?.atEnd, sectionError });
        }
      });
      view.addEventListener("load", (e) => {
        const { doc } = e.detail;
        forwardKeys(doc);
        forwardPointer(doc);
        handleExtraLinks(doc, e.detail.index, view, events);
        prepareCursor(doc, cursorHiddenRef.current);
        // Hyphenation (hyphens: auto) needs a language: use the book's when the page has none.
        // Only the rendered copy changes, never the EPUB file.
        const root = doc.documentElement;
        const lang = bookLanguage(view.book);
        if (lang && !root.lang && !root.getAttribute("xml:lang")) root.lang = lang;
      });
      // Offline app: never open links that point outside the book (the Reader shows where the
      // link goes instead). Links inside the book (chapters, footnotes) keep working.
      view.addEventListener("external-link", (e) => e.preventDefault());
      container.append(view);
      viewRef.current = view;

      try {
        // Refuses DRM before any page is drawn (it would only show noise).
        const book = await openEpubBook(file);
        // Every chapter is cleaned before it becomes a page (sanitizeSection); a book without
        // that hook is never shown.
        if (!guardBookSections(book)) throw new UnsupportedTypeError("No section hook");
        await view.open(book);
        if (seq !== openSeq.current) return null;
        // The view's relocate event leaves out the renderer's reason; this listener comes after
        // the view's own (same event), so it adds the reason to the location just set.
        // Whether it came from opening is decided when the event happens: React may handle the
        // state later, after the opening has finished.
        let opening = true;
        view.renderer?.addEventListener("relocate", (e) => {
          const reason = (e as CustomEvent<{ reason?: string }>).detail?.reason;
          const fromOpening = opening;
          if (viewRef.current === view) setLocation((loc) => (loc ? { ...loc, reason, opening: fromOpening } : loc));
        });
        // Before the first page renders, so it opens with the reader's settings right away.
        if (layoutRef.current) applyLayout(view, layoutRef.current);
        view.renderer?.setStyles?.(stylesRef.current);
        setBook(view.book ?? null);
        const openedAt = await showSavedPosition(view, cfi);
        opening = false;
        if (seq !== openSeq.current) return null;
        setStatus("ready");
        return openedAt;
      } catch (err) {
        if (seq !== openSeq.current) return null;
        console.error(err);
        destroyView();
        setBook(null);
        setStatus("error");
        setError(describeError(err));
        return null;
      }
    },
    [destroyView, events],
  );

  /** Left/right in reading order: -1 back, +1 forward (right-to-left books swap them). */
  const readingDir = (view: View, side: "left" | "right"): 1 | -1 => {
    const rtl = view.book?.dir === "rtl";
    return (side === "right") !== rtl ? 1 : -1;
  };

  const goLeft = useCallback(() => {
    const view = viewRef.current;
    if (!view || atScrolledBookEdge(view, readingDir(view, "left"))) return;
    view.goLeft().catch(console.error);
  }, []);

  const goRight = useCallback(() => {
    const view = viewRef.current;
    if (!view || atScrolledBookEdge(view, readingDir(view, "right"))) return;
    view.goRight().catch(console.error);
  }, []);

  const goTo = useCallback((href: string) => {
    viewRef.current?.goTo(href).catch(console.error);
  }, []);

  const setStyles = useCallback((css: string) => {
    stylesRef.current = css;
    // The paginator keeps its anchor (the text at the top of the page) through the re-layout.
    viewRef.current?.renderer?.setStyles?.(css);
  }, []);

  const setLayout = useCallback((layout: PaginatorLayout) => {
    layoutRef.current = layout;
    if (viewRef.current) applyLayout(viewRef.current, layout);
  }, []);

  const getView = useCallback(() => viewRef.current, []);

  const setCursorHidden = useCallback((hidden: boolean) => {
    cursorHiddenRef.current = hidden;
    for (const { doc } of viewRef.current?.renderer?.getContents?.() ?? []) {
      doc.documentElement.toggleAttribute(IDLE_ATTR, hidden);
    }
  }, []);

  return {
    containerRef, status, error, book, location, openFile, goLeft, goRight, goTo, setStyles, setLayout,
    setCursorHidden,
    events,
    getView,
  };
}
