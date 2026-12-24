import { useCallback, useState } from "react";
import { AppNav, type AppPage } from "./AppNav";
import type { BookSummary } from "./features/library/booksRepo";
import { LibraryPage } from "./features/library/LibraryPage";
import { useLibrary } from "./features/library/useLibrary";
import { ReaderPage } from "./features/reader/ReaderPage";
import type { SidebarTab } from "./features/reader/ReaderSidebar";
import { SettingsPage } from "./features/settings/SettingsPage";
import { useAutoFetch } from "./features/vocab/dictionary/useAutoFetch";
import type { VocabContext } from "./features/vocab/vocabRepo";
import { VocabPage } from "./features/vocab/VocabPage";
import { useGlobalShortcuts } from "./lib/useGlobalShortcuts";

export default function App() {
  const [page, setPage] = useState<AppPage>("library");
  /**
   * The book open in the Reader (null when closed); `fromStart` ignores the saved position, `tab`
   * opens the sidebar on that tab, `at` shows a place without moving the saved position, `from`
   * is the page the back button returns to.
   */
  const [reading, setReading] = useState<{
    book: BookSummary;
    fromStart: boolean;
    tab?: SidebarTab;
    at?: string;
    from: AppPage;
  } | null>(null);
  const readerBook = reading?.book ?? null;
  /** Back from the Reader to the Library: that book gets the keyboard focus there. */
  const [libraryFocus, setLibraryFocus] = useState<{ bookId: number; nonce: number } | null>(null);
  const clearLibraryFocus = useCallback(() => setLibraryFocus(null), []);
  const library = useLibrary();
  const { books, importForReading, relocate, setMissing, markOpened, updatePosition } = library;
  const openBook = useCallback(
    (book: BookSummary, options?: { fromStart?: boolean; tab?: SidebarTab; at?: string; from?: AppPage }) =>
      setReading({
        book,
        fromStart: options?.fromStart ?? false,
        tab: options?.tab,
        at: options?.at,
        from: options?.from ?? "library",
      }),
    [],
  );
  // Detail Buku → "N kata Vocab": the Vocab page filtered on that book.
  const [vocabFilter, setVocabFilter] = useState<{ bookId: number | null; nonce: number }>({ bookId: null, nonce: 0 });
  const openVocab = useCallback((bookId: number | null) => {
    setVocabFilter((f) => ({ bookId, nonce: f.nonce + 1 }));
    setPage("vocab");
  }, []);
  // A word's context in Vocab: the Reader at that place; back goes to Vocab.
  const openContext = useCallback(
    (context: VocabContext) => {
      const book = books.find((b) => b.id === context.book_id);
      if (book) openBook(book, { at: context.cfi, from: "vocab" });
    },
    [books, openBook],
  );

  useAutoFetch();

  // Ctrl/Cmd+O: import one file into the Library, then open it.
  const importAndRead = useCallback(async () => {
    const book = await importForReading();
    if (book) openBook(book);
    else setPage("library"); // show the import error, if any
  }, [importForReading, openBook]);

  useGlobalShortcuts({
    onImport: () => void importAndRead(),
    // Ctrl/Cmd+Shift+V: the Vocab page, from anywhere (the Reader closes; its position is saved).
    onOpenVocab: () => {
      setReading(null);
      setPage("vocab");
    },
  });

  const readerOpen = readerBook != null;

  return (
    <>
      {/* App shell stays mounted under the Reader so page state survives reading. */}
      <div className="flex h-full bg-app text-ink" inert={readerOpen}>
        <AppNav current={page} onNavigate={setPage} />
        <main className="min-w-0 flex-1">
          {page === "library" && (
            <LibraryPage
              library={library}
              onOpenBook={openBook}
              onOpenVocab={openVocab}
              covered={readerOpen}
              focusRequest={libraryFocus}
              onFocusRequestDone={clearLibraryFocus}
            />
          )}
          {page === "vocab" && (
            <VocabPage
              bookFilter={vocabFilter.bookId}
              filterNonce={vocabFilter.nonce}
              covered={readerOpen}
              onOpenContext={openContext}
            />
          )}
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
            at={reading?.at}
            backLabel={reading?.from === "vocab" ? "Vocab" : "Library"}
            onBack={() => {
              const toVocab = reading?.from === "vocab";
              setReading(null);
              setPage(toVocab ? "vocab" : "library");
              if (!toVocab) setLibraryFocus({ bookId: readerBook.id, nonce: Date.now() });
            }}
            onPositionSaved={(position) => updatePosition(readerBook.id, position)}
            onOpened={() => markOpened(readerBook.id)}
            onFileStatus={(isMissing) => setMissing(readerBook.id, isMissing)}
            onRelocate={() => {
              const from = reading?.from;
              void relocate(readerBook).then((updated) => {
                if (updated) openBook(updated, { from });
              });
            }}
          />
        </div>
      )}
    </>
  );
}
