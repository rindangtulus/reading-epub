import { IconBookOpen, IconRelocate } from "../../lib/icons";
import { modShortcut } from "../../lib/platform";
import type { BookSummary } from "./booksRepo";

interface ReadButtonProps {
  book: BookSummary;
  isMissing: boolean;
  /** Shown without hover (the book is selected). */
  visible: boolean;
  /** "row": the List's button at the end of a row; "pill": the Grid's pill on the cover. */
  variant: "row" | "pill";
  onSelect(id: number): void;
  onActivate(book: BookSummary): void;
}

/**
 * Straight to the Reader without Detail Buku ("Baca"), or "Cari ulang" when the file is gone.
 * Out of the tab order: the views' keyboard has Ctrl/Cmd+Enter for it.
 */
export function ReadButton({ book, isMissing, visible, variant, onSelect, onActivate }: ReadButtonProps) {
  const shape =
    variant === "row"
      ? "-mr-2 h-7 w-24 shrink-0 rounded-md border text-secondary group-hover/row:opacity-100 "
      : "absolute right-1.5 bottom-1.5 h-7 rounded-full border px-2.5 text-caption shadow-md group-hover/card:opacity-100 ";
  const look = isMissing
    ? variant === "row"
      ? "border-error/40 text-error hover:bg-error/10 "
      : "border-error/40 bg-app text-error hover:border-error "
    : "border-line bg-app text-ink hover:border-accent hover:text-accent ";
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={isMissing ? `Cari ulang file ${book.title}` : `Baca ${book.title}`}
      title={isMissing ? `Pilih lokasi baru untuk ${book.file_path}` : `Langsung baca (${modShortcut("Enter")})`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation(); // not the book's click, which opens Detail Buku
        onSelect(book.id);
        onActivate(book);
      }}
      className={
        "inline-flex items-center justify-center gap-1.5 font-medium transition-opacity focus-visible:opacity-100 " +
        shape +
        look +
        (visible ? "opacity-100" : "opacity-0")
      }
    >
      {isMissing ? <IconRelocate width={16} height={16} /> : <IconBookOpen width={16} height={16} />}
      {isMissing ? "Cari ulang" : "Baca"}
    </button>
  );
}
