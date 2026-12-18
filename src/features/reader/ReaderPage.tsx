import { useEffect, useState } from "react";
import { IconArrowLeft, IconChevronLeft, IconChevronRight } from "../../lib/icons";
import { fileNameOf, readEpubFile } from "../../lib/openEpubFile";
import { formatAuthors, getBookTitle } from "./bookMeta";
import { ReaderToolbar } from "./ReaderToolbar";
import { TocSidebar } from "./TocSidebar";
import { useFoliateView } from "./useFoliateView";
import { useReaderKeys } from "./useReaderKeys";

interface ReaderPageProps {
  /** Absolute path of the EPUB on disk; the single source the reader opens from. */
  bookPath: string;
  onBack(): void;
}

const sideButton =
  "flex h-full w-12 shrink-0 items-center justify-center text-muted transition-colors " +
  "hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent " +
  "disabled:pointer-events-none disabled:opacity-0";

const percentFormat = new Intl.NumberFormat("id", { style: "percent" });

export function ReaderPage({ bookPath, onBack }: ReaderPageProps) {
  const reader = useFoliateView();
  const { book, location, status, openFile, goLeft, goRight, goTo } = reader;

  const [readError, setReadError] = useState<string | null>(null);
  const [tocOpen, setTocOpen] = useState(true);

  // Read the file from its path, then hand it to foliate-js.
  useEffect(() => {
    let cancelled = false;
    setReadError(null);
    readEpubFile(bookPath)
      .then((file) => (cancelled ? undefined : openFile(file)))
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error(err);
        setReadError(
          `File tidak bisa dibaca: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    return () => {
      cancelled = true;
    };
  }, [bookPath, openFile]);

  useReaderKeys({ onLeft: goLeft, onRight: goRight });

  const ready = status === "ready";
  const errorMessage = readError ?? reader.error;
  const toc = book?.toc ?? [];
  const fileName = fileNameOf(bookPath);
  const title = book ? getBookTitle(book.metadata, fileName) : fileName;
  const author = book ? formatAuthors(book.metadata?.author) : "";

  return (
    <div className="flex h-full flex-col bg-app text-ink">
      <ReaderToolbar
        title={title}
        author={author}
        bookPath={bookPath}
        tocOpen={tocOpen}
        tocAvailable={book != null}
        onToggleToc={() => setTocOpen((v) => !v)}
        onBack={onBack}
      />

      <div className="flex min-h-0 flex-1">
        {book && tocOpen && (
          <TocSidebar toc={toc} activeItem={location?.tocItem} onNavigate={goTo} />
        )}

        <main className="relative flex min-w-0 flex-1">
          <button
            type="button"
            className={sideButton}
            onClick={goLeft}
            disabled={!ready}
            aria-label="Halaman sebelumnya (panah kiri)"
            title="Halaman sebelumnya"
          >
            <IconChevronLeft width={28} height={28} />
          </button>

          {/* <foliate-view> is created inside this element by useFoliateView. */}
          <div ref={reader.containerRef} className="h-full min-w-0 flex-1" />

          <button
            type="button"
            className={sideButton}
            onClick={goRight}
            disabled={!ready}
            aria-label="Halaman berikutnya (panah kanan)"
            title="Halaman berikutnya"
          >
            <IconChevronRight width={28} height={28} />
          </button>

          {!ready && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-app p-6 text-center">
              {errorMessage ? (
                <>
                  <p className="max-w-md text-sm text-red-600" role="alert">
                    {errorMessage}
                  </p>
                  <p className="max-w-md text-xs break-all text-muted">{bookPath}</p>
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <IconArrowLeft width={18} height={18} />
                    Kembali ke Library
                  </button>
                </>
              ) : (
                <p className="text-muted" role="status">
                  Membuka buku…
                </p>
              )}
            </div>
          )}
        </main>
      </div>

      <footer className="flex h-8 shrink-0 items-center justify-between gap-4 border-t border-line px-4 text-xs text-muted">
        <span className="min-w-0 truncate">{ready ? (location?.tocItem?.label ?? "") : ""}</span>
        <span className="shrink-0 tabular-nums">
          {ready && location ? percentFormat.format(location.fraction) : ""}
        </span>
      </footer>
    </div>
  );
}
