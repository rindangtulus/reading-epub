import { useCallback, useState } from "react";
import { AppNav, type AppPage } from "./AppNav";
import type { BookSummary } from "./features/library/booksRepo";
import { RemoveBookDialogHost } from "./features/library/detail/RemoveBookDialog";
import { LibraryPage } from "./features/library/LibraryPage";
import { useLibrary } from "./features/library/useLibrary";
import { ReaderPage } from "./features/reader/ReaderPage";
import { SaveProblemToast } from "./features/reader/SaveProblemToast";
import type { SidebarTab } from "./features/reader/ReaderSidebar";
import { useReadingSettings } from "./features/settings/reading/ReadingSettingsContext";
import { SettingsPage } from "./features/settings/SettingsPage";
import { StatsPage } from "./features/stats/StatsPage";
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
  const readingTheme = useReadingSettings().settings.theme;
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

  // Statistik → Detail Buku → a collection chip: the Library, filtered on that collection.
  const [collectionRequest, setCollectionRequest] = useState<{ id: number; nonce: number } | null>(null);
  const showCollection = useCallback((id: number) => {
    setCollectionRequest({ id, nonce: Date.now() });
    setPage("library");
  }, []);

  useAutoFetch();

  // Ctrl/Cmd+O: import one file into the Library, then open it. Cancelled: stay where you are
  // (the Reader too); otherwise the Library shows why nothing opened (the error, or the import
  // still running), so an open Reader closes first (its position is saved).
  const importAndRead = useCallback(async () => {
    const result = await importForReading();
    if (result.kind === "book") openBook(result.book);
    else if (result.kind !== "cancelled") {
      setReading(null);
      setPage("library");
    }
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
              collectionRequest={collectionRequest}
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
          {page === "stats" && (
            <StatsPage
              library={library}
              onOpenBook={(book, options) => openBook(book, { ...options, from: "stats" })}
              covered={readerOpen}
              onOpenVocab={openVocab}
              onShowCollection={showCollection}
              onOpenLibrary={() => setPage("library")}
            />
          )}
          {page === "settings" && <SettingsPage />}
        </main>
      </div>

      {readerBook && (
        <div
          // The Reader's bars and panels match the book's page, whatever the app theme is.
          data-theme={readingTheme}
          className="fixed inset-0 z-10 bg-app"
          role="dialog"
          aria-modal="true"
          aria-label="Reader"
        >
          <ReaderPage
            key={`${readerBook.id}:${readerBook.file_path}`}
            record={readerBook}
            fromStart={reading?.fromStart ?? false}
            initialTab={reading?.tab}
            at={reading?.at}
            backLabel={reading?.from === "vocab" ? "Vocab" : reading?.from === "stats" ? "Statistik" : "Library"}
            onBack={() => {
              const from = reading?.from ?? "library";
              const to = from === "vocab" || from === "stats" ? from : "library";
              setReading(null);
              setPage(to);
              if (to === "library") setLibraryFocus({ bookId: readerBook.id, nonce: Date.now() });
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

      {/* Outside the shell, so they work above the Reader and the Detail dialog alike. */}
      <div className="contents" data-theme={readerOpen ? readingTheme : undefined}>
        <RemoveBookDialogHost />
        <SaveProblemToast />
      </div>
    </>
  );
}
