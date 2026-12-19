import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getBook } from "../booksRepo";
import { sanitizeDescription } from "./sanitizeHtml";

/**
 * The book's description, loaded when the panel opens (the list query skips it), sanitized,
 * and folded to 4 lines with "Selengkapnya" when it is longer than that.
 */
export function BookDescription({ bookId }: { bookId: number }) {
  const [html, setHtml] = useState<string | null>(null); // null while loading
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setHtml(null);
    setExpanded(false);
    getBook(bookId)
      .then((b) => !cancelled && setHtml(sanitizeDescription(b?.description)))
      .catch((err: unknown) => {
        console.error("Description not loaded", err);
        if (!cancelled) setHtml("");
      });
    return () => {
      cancelled = true;
    };
  }, [bookId]);

  // Show "Selengkapnya" only when the folded text is actually cut off.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || expanded) return;
    const check = () => setOverflows(box.scrollHeight > box.clientHeight + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(box);
    return () => observer.disconnect();
  }, [html, expanded]);

  if (html === null) {
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Memuat deskripsi">
        <div className="h-3 w-full motion-safe:animate-pulse rounded bg-panel" />
        <div className="h-3 w-11/12 motion-safe:animate-pulse rounded bg-panel" />
        <div className="h-3 w-4/5 motion-safe:animate-pulse rounded bg-panel" />
      </div>
    );
  }
  if (!html) return null;

  return (
    <section aria-label="Deskripsi">
      <div
        id={`book-description-${bookId}`}
        ref={boxRef}
        className={
          "text-body leading-[1.625] [&_blockquote]:border-l-2 [&_blockquote]:border-line [&_blockquote]:pl-3 " +
          "[&_li]:mb-0.5 [&_ol]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2 [&_ul]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 " +
          (expanded
            ? ""
            : "max-h-[6.5em] overflow-hidden " +
              (overflows ? "[mask-image:linear-gradient(to_bottom,black_60%,transparent)]" : ""))
        }
        // Safe: sanitizeDescription rebuilds the markup from an allowlist without attributes.
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {(overflows || expanded) && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={`book-description-${bookId}`}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 text-body font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
        >
          {expanded ? "Lebih sedikit" : "Selengkapnya"}
        </button>
      )}
    </section>
  );
}
