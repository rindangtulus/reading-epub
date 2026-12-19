import { useCallback, useLayoutEffect, useRef, useState } from "react";
import "foliate-js/view.js"; // registers the <foliate-view> custom element
import {
  NotFoundError,
  UnsupportedTypeError,
  type Book,
  type RelocateDetail,
  type ResolvedTarget,
  type View,
} from "foliate-js/view.js";

export type ReaderStatus = "idle" | "loading" | "ready" | "error";

/** A relocate event plus whether the renderer is on the book's last page. */
export type ReaderLocation = RelocateDetail & { atEnd?: boolean };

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
}

function describeError(err: unknown): string {
  if (err instanceof UnsupportedTypeError) return "Format file tidak didukung. Pilih file .epub.";
  if (err instanceof NotFoundError) return "File kosong atau tidak ditemukan.";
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
      view.addEventListener("relocate", (e) => {
        if (viewRef.current === view) setLocation({ ...e.detail, atEnd: view.renderer?.atEnd });
      });
      view.addEventListener("load", (e) => forwardKeys(e.detail.doc));
      // Offline app: never open links that point outside the book.
      view.addEventListener("external-link", (e) => e.preventDefault());
      container.append(view);
      viewRef.current = view;

      try {
        await view.open(file);
        if (seq !== openSeq.current) return null;
        // Layout defaults until the layout settings exist (Fase 3c): single page, paginated.
        view.renderer?.setAttribute("flow", "paginated");
        view.renderer?.setAttribute("max-column-count", "1");
        // Before the first page renders, so it shows in the reader's theme and font right away.
        view.renderer?.setStyles?.(stylesRef.current);
        setBook(view.book ?? null);
        const openedAt = await showSavedPosition(view, cfi);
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
    [destroyView],
  );

  const goLeft = useCallback(() => {
    viewRef.current?.goLeft().catch(console.error);
  }, []);

  const goRight = useCallback(() => {
    viewRef.current?.goRight().catch(console.error);
  }, []);

  const goTo = useCallback((href: string) => {
    viewRef.current?.goTo(href).catch(console.error);
  }, []);

  const setStyles = useCallback((css: string) => {
    stylesRef.current = css;
    // The paginator keeps its anchor (the text at the top of the page) through the re-layout.
    viewRef.current?.renderer?.setStyles?.(css);
  }, []);

  return { containerRef, status, error, book, location, openFile, goLeft, goRight, goTo, setStyles };
}
