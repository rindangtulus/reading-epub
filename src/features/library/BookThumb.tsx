import { useEffect, useState } from "react";
import { coverUrl, loadedCoverUrl } from "../../lib/covers";
import type { BookRecord } from "./booksRepo";

interface BookThumbProps {
  book: Pick<BookRecord, "title" | "cover_file" | "spine_color" | "spine_text_color">;
  /** Width in px; height follows the 2:3 cover ratio. */
  width?: number;
  /** Marks the thumbnail of this book id, so Detail Buku can grow its cover from here. */
  anchorId?: number;
}

/** The object URL of a stored cover thumbnail once loaded (at once if loaded before), else null. */
export function useCoverSrc(coverFile: string | null): string | null {
  const [src, setSrc] = useState<string | null>(() => loadedCoverUrl(coverFile) ?? null);

  useEffect(() => {
    let cancelled = false;
    setSrc(loadedCoverUrl(coverFile) ?? null);
    if (coverFile) {
      coverUrl(coverFile)
        .then((url) => !cancelled && setSrc(url))
        .catch((err: unknown) => console.warn("Cover not loaded", err));
    }
    return () => {
      cancelled = true;
    };
  }, [coverFile]);
  return src;
}

/** Cover thumbnail, or a box in the book's spine color with its initial when there's no cover. */
export function BookThumb({ book, width = 40, anchorId }: BookThumbProps) {
  const src = useCoverSrc(book.cover_file);

  const style = { width, height: Math.round(width * 1.5) };
  if (src) {
    return (
      <img
        data-book-thumb={anchorId}
        src={src}
        alt=""
        loading="lazy"
        className="shrink-0 rounded-sm object-cover shadow-sm"
        style={style}
      />
    );
  }
  return (
    <div
      aria-hidden
      data-book-thumb={anchorId}
      className="flex shrink-0 items-center justify-center rounded-sm text-body font-semibold shadow-sm"
      style={{ ...style, background: book.spine_color, color: book.spine_text_color }}
    >
      {book.title.trim().charAt(0).toUpperCase()}
    </div>
  );
}
