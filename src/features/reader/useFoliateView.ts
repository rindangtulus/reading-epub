import { useCallback, useLayoutEffect, useRef, useState } from "react";
import "foliate-js/view.js"; // registers the <foliate-view> custom element
import {
  NotFoundError,
  UnsupportedTypeError,
  type Book,
  type RelocateDetail,
  type View,
} from "foliate-js/view.js";

export type ReaderStatus = "idle" | "loading" | "ready" | "error";

export interface FoliateViewApi {
  /** Attach to the element that will host <foliate-view>. */
  containerRef: React.RefObject<HTMLDivElement | null>;
  status: ReaderStatus;
  error: string | null;
  book: Book | null;
  location: RelocateDetail | null;
  openFile(file: File): Promise<void>;
  goLeft(): void;
  goRight(): void;
  goTo(href: string): void;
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

/** Owns one <foliate-view> element: opening books, navigation and location state. */
export function useFoliateView(): FoliateViewApi {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<View | null>(null);
  const openSeq = useRef(0);

  const [status, setStatus] = useState<ReaderStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [location, setLocation] = useState<RelocateDetail | null>(null);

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
    async (file: File) => {
      const container = containerRef.current;
      if (!container) return;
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
        if (viewRef.current === view) setLocation(e.detail);
      });
      view.addEventListener("load", (e) => forwardKeys(e.detail.doc));
      // Offline app: never open links that point outside the book.
      view.addEventListener("external-link", (e) => e.preventDefault());
      container.append(view);
      viewRef.current = view;

      try {
        await view.open(file);
        if (seq !== openSeq.current) return;
        // Defaults until the Reading Settings panel exists: single page, paginated.
        view.renderer?.setAttribute("flow", "paginated");
        view.renderer?.setAttribute("max-column-count", "1");
        setBook(view.book ?? null);
        await view.init({ showTextStart: false });
        if (seq !== openSeq.current) return;
        setStatus("ready");
      } catch (err) {
        if (seq !== openSeq.current) return;
        console.error(err);
        destroyView();
        setBook(null);
        setStatus("error");
        setError(describeError(err));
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

  return { containerRef, status, error, book, location, openFile, goLeft, goRight, goTo };
}
