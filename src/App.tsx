import { useCallback, useState } from "react";
import { AppNav, type AppPage } from "./AppNav";
import type { BookSummary } from "./features/library/booksRepo";
import { LibraryPage } from "./features/library/LibraryPage";
import { useLibrary } from "./features/library/useLibrary";
import { ReaderPage } from "./features/reader/ReaderPage";
import type { SidebarTab } from "./features/reader/ReaderSidebar";
import { SettingsPage } from "./features/settings/SettingsPage";
import { VocabPage } from "./features/vocab/VocabPage";
import { useGlobalShortcuts } from "./lib/useGlobalShortcuts";

export default function App() {
  const [page, setPage] = useState<AppPage>("library");
  /**
   * The book open in the Reader (null when closed); `fromStart` ignores the saved position, `tab`
   * opens the sidebar on that tab.
   */
  const [reading, setReading] = useState<{ book: BookSummary; fromStart: boolean; tab?: SidebarTab } | null>(null);
  const readerBook = reading?.book ?? null;
  const library = useLibrary();
  const { importForReading, relocate, setMissing, markOpened, updatePosition } = library;
  const openBook = useCallback(
    (book: BookSummary, options?: { fromStart?: boolean; tab?: SidebarTab }) =>
      setReading({ book, fromStart: options?.fromStart ?? false, tab: options?.tab }),
    [],
  );

  // Ctrl/Cmd+O: import one file into the Library, then open it.
  const importAndRead = useCallback(async () => {
    const book = await importForReading();
    if (book) openBook(book);
    else setPage("library"); // show the import error, if any
  }, [importForReading, openBook]);

  useGlobalShortcuts({ onImport: () => void importAndRead() });

  const readerOpen = readerBook != null;

  return (
    <>
      {/* App shell stays mounted under the Reader so page state survives reading. */}
      <div className="flex h-full bg-app text-ink" inert={readerOpen}>
        <AppNav current={page} onNavigate={setPage} />
        <main className="min-w-0 flex-1">
          {page === "library" && (
            <LibraryPage library={library} onOpenBook={openBook} covered={readerOpen} />
          )}
          {page === "vocab" && <VocabPage />}
          {page === "settings" && <SettingsPage />}
        </main>
      </div>

      {readerBook && (
        <div className="fixed inset-0 z-10 bg-app" role="dialog" aria-modal="true" aria-label="Reader">
          <ReaderPage
            key={`${readerBook.id}:${readerBook.file_path}`}
            record={readerBook}
            fromStart={reading?.fromStart ?? false}
            initialTab={reading?.tab}
            onBack={() => {
              setReading(null);
              setPage("library");
            }}
            onPositionSaved={(position) => updatePosition(readerBook.id, position)}
            onOpened={() => markOpened(readerBook.id)}
            onFileStatus={(isMissing) => setMissing(readerBook.id, isMissing)}
            onRelocate={() => {
              void relocate(readerBook).then((updated) => {
                if (updated) openBook(updated);
              });
            }}
          />
        </div>
      )}
    </>
  );
}
