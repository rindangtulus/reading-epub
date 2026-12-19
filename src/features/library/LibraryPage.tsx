import { IconOpen } from "../../lib/icons";
import { PageHeader } from "../../lib/PageHeader";
import { BookThumb } from "./BookThumb";
import type { BookRecord } from "./booksRepo";
import { failureLine, progressLabel, summaryLine } from "./import/summary";
import type { LibraryApi } from "./useLibrary";

interface LibraryPageProps {
  library: LibraryApi;
  onOpenBook(book: BookRecord): void;
}

const primaryButton =
  "inline-flex items-center gap-2 rounded-md bg-accent px-3 py-2 text-sm font-medium text-white " +
  "hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent " +
  "disabled:pointer-events-none disabled:opacity-50";

const secondaryButton =
  "inline-flex items-center gap-2 rounded-md border border-line px-3 py-1.5 text-sm font-medium " +
  "hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent " +
  "disabled:pointer-events-none disabled:opacity-50";

/**
 * Library (Fase 2a): import actions, progress, and a simple book list with file status.
 * The full List / Grid / Shelf views come in the next phase.
 */
export function LibraryPage({ library, onOpenBook }: LibraryPageProps) {
  const { books, loaded, missing, progress, summary, notice } = library;
  const busy = progress != null;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Library"
        actions={
          <>
            <button
              type="button"
              className={primaryButton}
              onClick={() => void library.importFiles()}
              disabled={busy}
              title="Impor satu atau beberapa file EPUB (Ctrl+O untuk impor lalu langsung baca)"
            >
              <IconOpen width={18} height={18} />
              Impor file
            </button>
            <button
              type="button"
              className={primaryButton}
              onClick={() => void library.importFolder()}
              disabled={busy}
              title="Impor semua EPUB di sebuah folder, termasuk subfolder"
            >
              <IconOpen width={18} height={18} />
              Impor folder
            </button>
          </>
        }
      />

      {progress && (
        <div className="flex items-center gap-4 border-b border-line bg-panel px-6 py-3" role="status">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-4 text-sm">
              <span className="font-medium">Mengimpor {progressLabel(progress)}</span>
              {progress.current && (
                <span className="min-w-0 truncate text-xs text-muted">{progress.current}</span>
              )}
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-accent transition-[width]"
                style={{
                  width: progress.total ? `${(progress.done / progress.total) * 100}%` : "0%",
                }}
              />
            </div>
          </div>
          <button type="button" className={secondaryButton} onClick={library.cancelImport}>
            Batal
          </button>
        </div>
      )}

      {summary && (
        <div className="flex items-start gap-4 border-b border-line bg-panel px-6 py-3 text-sm" role="status">
          <div className="min-w-0 flex-1">
            <p className="font-medium">{summaryLine(summary)}</p>
            {summary.failed.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-xs text-red-600">
                {summary.failed.map((f) => (
                  <li key={f.path} className="break-all" title={f.path}>
                    {failureLine(f)}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" className={secondaryButton} onClick={library.dismissSummary}>
            Tutup
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-4 border-b border-line px-6 py-3 text-sm" role="alert">
          <p className="min-w-0 flex-1 text-red-600">{notice}</p>
          <button type="button" className={secondaryButton} onClick={library.dismissNotice}>
            Tutup
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loaded && books.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
            <p className="text-muted">Belum ada buku di Library.</p>
            <p className="text-xs text-muted">
              Impor file atau folder EPUB untuk mulai membaca, atau tekan Ctrl+O.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line" aria-label="Daftar buku">
            {books.map((book) => (
              <BookListRow
                key={book.id}
                book={book}
                isMissing={missing.has(book.id)}
                onOpen={() => onOpenBook(book)}
                onRelocate={() => void library.relocate(book)}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

interface BookListRowProps {
  book: BookRecord;
  isMissing: boolean;
  onOpen(): void;
  onRelocate(): void;
}

function BookListRow({ book, isMissing, onOpen, onRelocate }: BookListRowProps) {
  return (
    <li className="flex items-center gap-4 px-6 py-2.5 hover:bg-panel/60">
      <BookThumb book={book} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold" title={book.title}>
          {book.title}
        </p>
        {book.author && <p className="truncate text-sm text-muted">{book.author}</p>}
        {isMissing && (
          <p className="mt-0.5 truncate text-xs text-red-600" title={book.file_path}>
            File tidak ditemukan: {book.file_path}
          </p>
        )}
      </div>
      {isMissing ? (
        <button type="button" className={secondaryButton} onClick={onRelocate}>
          Cari ulang file
        </button>
      ) : (
        <button
          type="button"
          className={secondaryButton}
          onClick={onOpen}
          aria-label={`Baca ${book.title}`}
        >
          Baca
        </button>
      )}
    </li>
  );
}
