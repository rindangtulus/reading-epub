import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode, type SyntheticEvent } from "react";
import { IconBookmark, IconClose, IconDownload, IconFolder, IconTrash } from "../../../lib/icons";
import { countAnnotations, listHighlights, type AnnotationCounts } from "../../highlights/highlightsRepo";
import { ExportStatus, useHighlightExport } from "../../highlights/useHighlightExport";
import type { BookSummary } from "../booksRepo";
import { formatProgress, formatRelative } from "../listing";
import { CollectionPicker } from "../collections/CollectionPicker";
import { collectionsOfBook, type Collection, type CollectionIndex } from "../collections/collections";
import { ActionMenu } from "./ActionMenu";
import { BookCover } from "./BookCover";
import { BookDescription } from "./BookDescription";
import { formatDuration, formatEstimate, secondsLeft } from "../../stats/stats";
import { useBookReading } from "../../stats/useBookReading";
import {
  estimatePages,
  formatDate,
  formatFileSize,
  formatSeries,
  languageName,
  publishedYear,
  readActions,
  type ReadAction,
} from "./bookInfo";
import { formatCount } from "../../../lib/format";

interface BookDetailDialogProps {
  book: BookSummary;
  isMissing: boolean;
  onClose(): void;
  /** "Baca sekarang" / "Lanjutkan membaca" / "Buka halaman terakhir": the saved position. */
  onRead(book: BookSummary): void;
  /** "Mulai dari awal" (confirm: the saved position will be replaced) or "Baca lagi". */
  onReadFromStart(book: BookSummary, options: { confirm: boolean }): void;
  onRelocate(book: BookSummary): void;
  /** A click on the summary: the Reader, with its sidebar on that tab. */
  onReadAt(book: BookSummary, tab: "highlights" | "bookmarks"): void;
  /** "N kata Vocab": the Vocab page with this book's words. */
  onOpenVocab(book: BookSummary): void;
  onReveal(book: BookSummary): void;
  onRemove(book: BookSummary): void;
  /** Collections (CLAUDE.md "Library" > Koleksi): the chips, and ⋯ → "Tambah ke koleksi". */
  collections: readonly Collection[];
  collectionIndex: CollectionIndex;
  onToggleCollection(book: BookSummary, collectionId: number, member: boolean): void;
  onCreateCollection(name: string): Promise<Collection | string>;
  /** A click on a chip: the Library filtered on that collection. */
  onShowCollection(collectionId: number): void;
}

/** Clicks on the backdrop this soon after opening belong to the click that opened it. */
const DOUBLE_CLICK_MS = 500;

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const actionButton =
  "inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-body font-medium " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * Detail Buku (CLAUDE.md): a modal <dialog> above the Library. Esc, the X button or a click
 * outside closes it. The cover grows from the book's thumbnail in the list unless the system
 * asks for reduced motion.
 */
export function BookDetailDialog({
  book,
  isMissing,
  onClose,
  onRead,
  onReadFromStart,
  onRelocate,
  onReadAt,
  onOpenVocab,
  onReveal,
  onRemove,
  collections,
  collectionIndex,
  onToggleCollection,
  onCreateCollection,
  onShowCollection,
}: BookDetailDialogProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);
  const closePicker = () => {
    setPickerOpen(false);
    headerRef.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus();
  };
  const bookCollections = collectionsOfBook(book.id, collections, collectionIndex);
  // Highlights, notes and bookmarks of this book (CLAUDE.md "Detail Buku" > Ringkasan).
  const [counts, setCounts] = useState<AnnotationCounts | null>(null);
  useEffect(() => {
    let cancelled = false;
    setCounts(null);
    countAnnotations(book.id)
      .then((c) => !cancelled && setCounts(c))
      .catch((err: unknown) => console.error("Counts not loaded", err));
    return () => {
      cancelled = true;
    };
  }, [book.id]);
  const highlightExport = useHighlightExport();
  const exportAll = async () => {
    const rows = await listHighlights(book.id);
    await highlightExport.run({ title: book.title, author: book.author }, rows);
  };

  const dialogRef = useRef<HTMLDialogElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const openedAt = useRef(0);

  // Open as a modal on mount, close on unmount; animate the cover from the list thumbnail.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const returnFocus = document.activeElement as HTMLElement | null;
    dialog.showModal();
    openedAt.current = performance.now();
    // showModal focuses the first focusable element; start at the dialog itself instead so the
    // main action is one Tab away and screen readers start with the title.
    dialog.focus();

    if (!prefersReducedMotion()) growFromThumbnail(book.id, coverRef.current, bodyRef.current, dialog);

    return () => {
      dialog.close();
      if (returnFocus?.isConnected) returnFocus.focus();
    };
    // Only when the dialog opens for a book, not on every update of that book.
  }, [book.id]);

  const onCancel = (e: SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault(); // React owns the open state
    onClose();
  };
  // A click on the dialog element itself (not its content) is a click on the backdrop. One right
  // after opening is the second half of a double click on the row (old habit): ignore it.
  const onDialogClick = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget && performance.now() - openedAt.current > DOUBLE_CLICK_MS) onClose();
  };

  const series = formatSeries(book.series, book.series_index);
  const actions = readActions(book.progress);
  // Statistik: time spent on this book, and an estimate of what is left (hidden without enough
  // reading to know the speed, or once finished).
  const reading = useBookReading(book.id, book.progress);
  const readSeconds = reading.totals?.seconds ?? 0;
  const left =
    reading.speed && book.progress < 1 && book.length_estimate && book.length_estimate > 0
      ? secondsLeft((1 - book.progress) * book.length_estimate, reading.speed)
      : null;
  const runAction = (action: ReadAction) => {
    if (action.kind === "continue") onRead(book);
    else onReadFromStart(book, { confirm: action.kind === "restart" });
  };
  const titleId = `book-detail-title-${book.id}`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={onCancel}
      onClick={onDialogClick}
      tabIndex={-1}
      className={
        "m-auto max-h-[88vh] w-[min(92vw,52rem)] overflow-hidden rounded-xl bg-app p-0 text-ink shadow-2xl outline-none " +
        "backdrop:bg-black/45"
      }
    >
      <div className="relative grid max-h-[88vh] grid-cols-1 gap-6 overflow-y-auto p-6 sm:grid-cols-[minmax(0,15rem)_1fr] sm:gap-8 sm:p-8">
        <div className="mx-auto w-40 sm:w-full">
          <BookCover ref={coverRef} book={book} />
        </div>

        <div ref={bodyRef} className="flex min-w-0 flex-col gap-5">
          <div ref={headerRef} className="relative flex items-start gap-2">
            <header className="min-w-0 flex-1">
              <h2 id={titleId} className="text-display text-balance">
                {book.title}
              </h2>
              {book.author && <p className="mt-1 text-heading font-normal text-muted">{book.author}</p>}
              {series && <p className="mt-0.5 text-secondary text-muted">Seri: {series}</p>}
              {bookCollections.length > 0 && (
                <ul aria-label="Koleksi buku ini" className="mt-2 flex flex-wrap gap-1.5">
                  {bookCollections.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => onShowCollection(c.id)}
                        title={`Tampilkan koleksi “${c.name}” di Library`}
                        className="max-w-56 truncate rounded-full border border-line bg-panel px-2.5 py-0.5 text-secondary hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        {c.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </header>
            <ActionMenu
              label="Menu buku"
              actions={[
                {
                  label: "Tambah ke koleksi…",
                  icon: <IconBookmark width={18} height={18} />,
                  onSelect: () => setPickerOpen(true),
                  description: bookCollections.length
                    ? `Di ${formatCount(bookCollections.length)} koleksi`
                    : collections.length
                      ? "Belum di koleksi mana pun"
                      : "Belum ada koleksi",
                },
                {
                  label: "Ekspor highlight…",
                  icon: <IconDownload width={18} height={18} />,
                  onSelect: () => void exportAll(),
                  disabled: !counts?.highlights || highlightExport.busy,
                  description: counts && !counts.highlights ? "Belum ada highlight di buku ini" : "File Markdown",
                },
                {
                  label: "Buka lokasi file",
                  icon: <IconFolder width={18} height={18} />,
                  onSelect: () => onReveal(book),
                  disabled: isMissing,
                },
                {
                  label: "Hapus dari Library…",
                  icon: <IconTrash width={18} height={18} />,
                  onSelect: () => onRemove(book),
                  danger: true,
                },
              ]}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              title="Tutup (Esc)"
              className="flex size-9 items-center justify-center rounded-full text-muted hover:bg-panel hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <IconClose width={20} height={20} />
            </button>
            {pickerOpen && (
              <CollectionPicker
                bookId={book.id}
                collections={collections}
                index={collectionIndex}
                onToggle={(id, member) => onToggleCollection(book, id, member)}
                onCreate={onCreateCollection}
                onClose={closePicker}
              />
            )}
          </div>

          {isMissing && (
            <p className="text-body text-error" role="alert">
              File tidak ditemukan. Mungkin sudah dipindah, diganti nama, atau dihapus.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {isMissing ? (
              <button
                type="button"
                onClick={() => onRelocate(book)}
                className={`${actionButton} bg-accent text-on-accent hover:brightness-95`}
              >
                Cari ulang file
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => runAction(actions.primary)}
                  className={`${actionButton} bg-accent text-on-accent hover:brightness-95`}
                >
                  {actions.primary.label}
                </button>
                {actions.secondary && (
                  <button
                    type="button"
                    onClick={() => actions.secondary && runAction(actions.secondary)}
                    className={`${actionButton} border border-line hover:bg-panel`}
                  >
                    {actions.secondary.label}
                  </button>
                )}
              </>
            )}
          </div>

          <div>
            <div className="flex items-center gap-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-accent" style={{ width: formatProgress(book.progress) }} />
              </div>
              <span className="text-caption text-muted tabular-nums">{formatProgress(book.progress)}</span>
            </div>
            <p className="mt-1.5 text-caption text-muted tabular-nums">
              {book.last_opened_at
                ? `Terakhir dibaca: ${formatRelative(book.last_opened_at)}`
                : "Belum pernah dibaca"}
            </p>
            {book.finished_at && (
              <p className="mt-0.5 text-caption text-muted tabular-nums">
                Selesai dibaca: {formatRelative(book.finished_at)}
              </p>
            )}
            {(readSeconds > 0 || left !== null) && (
              <p className="mt-0.5 text-caption text-muted tabular-nums">
                {readSeconds > 0 && <span>Waktu baca: {formatDuration(readSeconds)}</span>}
                {readSeconds > 0 && left !== null && <span aria-hidden="true"> · </span>}
                {left !== null && (
                  <span
                    title={
                      reading.speed?.source === "all"
                        ? "Dari kecepatan bacamu rata-rata di semua buku (data buku ini belum cukup)"
                        : "Dari kecepatan bacamu di buku ini"
                    }
                  >
                    Perkiraan sisa: {formatEstimate(left)}
                  </span>
                )}
              </p>
            )}
          </div>

          {counts && (
            <AnnotationSummary
              counts={counts}
              disabled={isMissing}
              onOpen={(tab) => onReadAt(book, tab)}
              onOpenVocab={() => onOpenVocab(book)}
            />
          )}
          {highlightExport.state.kind !== "idle" && <ExportStatus state={highlightExport.state} />}

          <BookDescription bookId={book.id} />

          <details className="group rounded-md border border-line">
            <summary className="cursor-pointer list-none px-3 py-2 text-body font-medium select-none marker:hidden hover:bg-panel focus-visible:outline-2 focus-visible:outline-accent">
              <span className="mr-1.5 inline-block text-muted transition-transform group-open:rotate-90">›</span>
              Detail lainnya
            </summary>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-line px-3 py-3 text-body">
              <InfoRow label="Penerbit">{book.publisher}</InfoRow>
              <InfoRow label="Bahasa">{languageName(book.language)}</InfoRow>
              <InfoRow label="Tahun terbit">{publishedYear(book.published_date)}</InfoRow>
              <InfoRow label="Estimasi">{estimatePages(book.length_estimate)}</InfoRow>
              <InfoRow label="Ukuran file">{formatFileSize(book.file_size)}</InfoRow>
              <InfoRow label="Lokasi file">
                <span className="break-all select-text">{book.file_path}</span>
              </InfoRow>
              <InfoRow label="Ditambahkan">{formatDate(book.added_at)}</InfoRow>
            </dl>
          </details>
        </div>
      </div>
    </dialog>
  );
}

/**
 * "12 highlight · 3 catatan · 2 bookmark" (only what there is). Each part opens the Reader with
 * its sidebar on the matching tab (notes: the highlight tab, where notes live).
 */
function AnnotationSummary({
  counts,
  disabled,
  onOpen,
  onOpenVocab,
}: {
  counts: AnnotationCounts;
  disabled: boolean;
  onOpen(tab: "highlights" | "bookmarks"): void;
  onOpenVocab(): void;
}) {
  // The Vocab page doesn't need the book's file: that link works when the file is missing too.
  const parts = [
    { n: counts.highlights, label: "highlight", open: () => onOpen("highlights"), needsFile: true, hint: "Buka daftar highlight" },
    { n: counts.notes, label: "catatan", open: () => onOpen("highlights"), needsFile: true, hint: "Buka daftar highlight (dengan catatannya)" },
    { n: counts.bookmarks, label: "bookmark", open: () => onOpen("bookmarks"), needsFile: true, hint: "Buka daftar bookmark" },
    { n: counts.vocab, label: "kata Vocab", open: onOpenVocab, needsFile: false, hint: "Buka halaman Vocab, hanya kata dari buku ini" },
  ].filter((p) => p.n > 0);
  if (!parts.length) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-body text-muted">
      {parts.map((p, i) => (
        <span key={p.label} className="inline-flex items-center gap-x-1.5">
          {i > 0 && <span aria-hidden="true">·</span>}
          <button
            type="button"
            onClick={p.open}
            disabled={disabled && p.needsFile}
            title={disabled && p.needsFile ? "File buku tidak ditemukan" : p.hint}
            className="rounded-sm text-ink tabular-nums underline decoration-line underline-offset-4 hover:decoration-ink disabled:no-underline disabled:text-muted focus-visible:outline-2 focus-visible:outline-accent"
          >
            {formatCount(p.n)} {p.label}
          </button>
        </span>
      ))}
    </p>
  );
}

/** One "Detail lainnya" row; empty values are not shown at all. */
function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  if (children == null || children === "") return null;
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

/**
 * FLIP: the big cover starts at the list thumbnail's position and size and grows into place;
 * the rest of the panel fades in. Skipped when the thumbnail is not on screen.
 */
function growFromThumbnail(
  bookId: number,
  cover: HTMLElement | null,
  body: HTMLElement | null,
  dialog: HTMLDialogElement,
) {
  const thumb = document.querySelector(`[data-book-thumb="${bookId}"]`);
  const easing = "cubic-bezier(0.2, 0.8, 0.2, 1)";
  dialog.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
  body?.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], {
    duration: 240,
    delay: 80,
    easing,
    fill: "backwards",
  });
  if (!thumb || !cover) return;
  const from = thumb.getBoundingClientRect();
  const to = cover.getBoundingClientRect();
  if (!from.width || !to.width) return;

  // The flight starts outside the dialog box, which clips its content, so a fixed-position copy
  // flies instead (fixed elements escape that clipping) and the real cover shows when it lands.
  const ghost = cover.cloneNode(true) as HTMLElement;
  Object.assign(ghost.style, {
    position: "fixed",
    left: `${to.left}px`,
    top: `${to.top}px`,
    width: `${to.width}px`,
    height: `${to.height}px`,
    margin: "0",
    pointerEvents: "none",
    zIndex: "1",
  });
  ghost.setAttribute("aria-hidden", "true");
  dialog.appendChild(ghost);
  cover.style.visibility = "hidden";
  const flight = ghost.animate(
    [
      {
        transformOrigin: "top left",
        transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`,
        borderRadius: "2px",
      },
      { transformOrigin: "top left", transform: "none" },
    ],
    { duration: 300, easing },
  );
  const land = () => {
    ghost.remove();
    cover.style.visibility = "";
  };
  flight.onfinish = land;
  flight.oncancel = land;
}
