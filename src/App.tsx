import { useCallback, useState } from "react";
import { AppNav, type AppPage } from "./AppNav";
import type { BookRecord } from "./features/library/booksRepo";
import { markBookOpened } from "./features/library/booksRepo";
import { LibraryPage } from "./features/library/LibraryPage";
import { useLibrary } from "./features/library/useLibrary";
import { ReaderPage } from "./features/reader/ReaderPage";
import { SettingsPage } from "./features/settings/SettingsPage";
import { VocabPage } from "./features/vocab/VocabPage";
import { useGlobalShortcuts } from "./lib/useGlobalShortcuts";

export default function App() {
  const [page, setPage] = useState<AppPage>("library");
  /** The book open in the Reader, or null when the Reader is closed. */
  const [readerBook, setReaderBook] = useState<BookRecord | null>(null);
  const library = useLibrary();
  const { importForReading, relocate, setMissing } = library;

  // Ctrl/Cmd+O: import one file into the Library, then open it.
  const importAndRead = useCallback(async () => {
    const book = await importForReading();
    if (book) setReaderBook(book);
    else setPage("library"); // show the import error, if any
  }, [importForReading]);

  useGlobalShortcuts({ onImport: () => void importAndRead() });

  const readerOpen = readerBook != null;

  return (
    <>
      {/* App shell stays mounted under the Reader so page state survives reading. */}
      <div className="flex h-full bg-app text-ink" inert={readerOpen}>
        <AppNav current={page} onNavigate={setPage} />
        <main className="min-w-0 flex-1">
          {page === "library" && <LibraryPage library={library} onOpenBook={setReaderBook} />}
          {page === "vocab" && <VocabPage />}
          {page === "settings" && <SettingsPage />}
        </main>
      </div>

      {readerBook && (
        <div className="fixed inset-0 z-10 bg-app" role="dialog" aria-modal="true" aria-label="Reader">
          <ReaderPage
            key={`${readerBook.id}:${readerBook.file_path}`}
            record={readerBook}
            onBack={() => {
              setReaderBook(null);
              setPage("library");
            }}
            onOpened={() => void markBookOpened(readerBook.id).catch(console.error)}
            onFileStatus={(isMissing) => setMissing(readerBook.id, isMissing)}
            onRelocate={() => {
              void relocate(readerBook).then((updated) => {
                if (updated) setReaderBook(updated);
              });
            }}
          />
        </div>
      )}
    </>
  );
}
