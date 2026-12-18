import { useCallback, useState } from "react";
import { pickEpubFile } from "../../lib/openEpubFile";
import { formatAuthors, getBookTitle } from "./bookMeta";
import { IconChevronLeft, IconChevronRight, IconOpen } from "./icons";
import { ReaderToolbar } from "./ReaderToolbar";
import { TocSidebar } from "./TocSidebar";
import { useFoliateView } from "./useFoliateView";
import { useReaderKeys } from "./useReaderKeys";

const sideButton =
  "flex h-full w-12 shrink-0 items-center justify-center text-muted transition-colors " +
  "hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent " +
  "disabled:pointer-events-none disabled:opacity-0";

const percentFormat = new Intl.NumberFormat("id", { style: "percent" });

export function ReaderPage() {
  const reader = useFoliateView();
  const { book, location, status, openFile, goLeft, goRight, goTo } = reader;

  const [fileName, setFileName] = useState("");
  const [pickError, setPickError] = useState<string | null>(null);
  const [tocOpen, setTocOpen] = useState(true);

  const handleOpen = useCallback(async () => {
    setPickError(null);
    try {
      const picked = await pickEpubFile();
      if (!picked) return;
      setFileName(picked.file.name);
      await openFile(picked.file);
    } catch (err) {
      console.error(err);
      setPickError(`File tidak bisa dibaca: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [openFile]);

  useReaderKeys({ onLeft: goLeft, onRight: goRight, onOpen: handleOpen });

  const ready = status === "ready";
  const toc = book?.toc ?? [];
  const title = book ? getBookTitle(book.metadata, fileName) : "EPUB Reader";
  const author = book ? formatAuthors(book.metadata?.author) : "";
  const errorMessage = pickError ?? reader.error;

  return (
    <div className="flex h-full flex-col bg-app text-ink">
      <ReaderToolbar
        title={title}
        author={author}
        tocOpen={tocOpen}
        tocAvailable={book != null}
        onToggleToc={() => setTocOpen((v) => !v)}
        onOpen={handleOpen}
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

          {status !== "ready" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-app p-6 text-center">
              {status === "loading" ? (
                <p className="text-muted" role="status">
                  Membuka buku…
                </p>
              ) : (
                <>
                  {errorMessage ? (
                    <p className="max-w-md text-sm text-red-600" role="alert">
                      {errorMessage}
                    </p>
                  ) : (
                    <p className="text-muted">Belum ada buku yang dibuka.</p>
                  )}
                  <button
                    type="button"
                    onClick={handleOpen}
                    className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <IconOpen width={18} height={18} />
                    Buka file EPUB
                  </button>
                  <p className="text-xs text-muted">atau tekan Ctrl+O</p>
                </>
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
