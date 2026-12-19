import { forwardRef, useEffect, useState } from "react";
import { coverUrl, loadedCoverUrl } from "../../../lib/covers";
import type { BookSummary } from "../booksRepo";

type CoverBook = Pick<BookSummary, "title" | "author" | "cover_file" | "spine_color" | "spine_text_color">;

/**
 * Large 2:3 cover with a shadow. Books without a cover get a box in their spine color with the
 * title and author in the middle (CLAUDE.md, Grid). The width comes from the parent.
 */
export const BookCover = forwardRef<HTMLDivElement, { book: CoverBook }>(function BookCover({ book }, ref) {
  const [src, setSrc] = useState<string | null>(() => loadedCoverUrl(book.cover_file) ?? null);

  useEffect(() => {
    let cancelled = false;
    setSrc(loadedCoverUrl(book.cover_file) ?? null);
    if (book.cover_file) {
      coverUrl(book.cover_file)
        .then((url) => !cancelled && setSrc(url))
        .catch((err: unknown) => console.warn("Cover not loaded", err));
    }
    return () => {
      cancelled = true;
    };
  }, [book.cover_file]);

  return (
    <div
      ref={ref}
      className="relative aspect-[2/3] w-full overflow-hidden rounded-md shadow-[0_12px_32px_rgb(0_0_0/0.28)]"
      style={{ background: book.spine_color }}
    >
      {src ? (
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        <div
          aria-hidden
          className="flex size-full flex-col items-center justify-center gap-2 p-4 text-center"
          style={{ color: book.spine_text_color }}
        >
          <p className="line-clamp-5 text-lg leading-snug font-semibold">{book.title}</p>
          {book.author && <p className="line-clamp-2 text-sm opacity-80">{book.author}</p>}
        </div>
      )}
    </div>
  );
});
