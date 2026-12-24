import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { IconOpen, IconViewGrid, IconViewList, IconViewShelf } from "../../lib/icons";
import { PageHeader } from "../../lib/PageHeader";
import { SegmentedControl, type SegmentOption } from "../../lib/SegmentedControl";
import { useSetting } from "../../lib/settings";
import { confirm } from "@tauri-apps/plugin-dialog";
import { EmptyState } from "../../lib/EmptyState";
import { fileExists } from "../../lib/openEpubFile";
import { BookGridView } from "./BookGridView";
import { BookShelfView } from "./BookShelfView";
import { BookListView, type BookListViewHandle } from "./BookListView";
import { BookDetailDialog } from "./detail/BookDetailDialog";
import type { BookSummary } from "./booksRepo";
import { primaryButton, secondaryButton } from "./buttons";
import { ImportStatus } from "./ImportStatus";
import { LibraryToolbar } from "./LibraryToolbar";
import { DEFAULT_SORT, filterBooks, formatProgress, isSortState, sortBooks } from "./listing";
import type { LibraryApi } from "./useLibrary";
import type { SidebarTab } from "../reader/ReaderSidebar";

type LibraryView = "list" | "grid" | "shelf";

const VIEW_OPTIONS: ReadonlyArray<SegmentOption<LibraryView>> = [
  { value: "list", label: "List", icon: <IconViewList width={16} height={16} /> },
  { value: "grid", label: "Grid", icon: <IconViewGrid width={16} height={16} /> },
  { value: "shelf", label: "Shelf", icon: <IconViewShelf width={16} height={16} /> },
];

const isView = (v: unknown): v is LibraryView => v === "list" || v === "grid" || v === "shelf";

interface LibraryPageProps {
  library: LibraryApi;
  /** Opens the Reader at the saved position, or at the start with `fromStart`. */
  onOpenBook(book: BookSummary, options?: { fromStart?: boolean; tab?: SidebarTab }): void;
  /** True while the Reader covers the Library: Detail Buku closes so it can't sit on top. */
  covered: boolean;
  /** Detail Buku → "N kata Vocab": the Vocab page filtered on that book. */
  onOpenVocab(bookId: number): void;
  /**
   * Back from the Reader: select this book and give the view keyboard focus (a new nonce asks
   * again for the same book).
   */
  focusRequest?: { bookId: number; nonce: number } | null;
  /** The focus request was carried out (so a later visit to the Library doesn't repeat it). */
  onFocusRequestDone?(): void;
}

/** Library: import actions, view toggle, search/sort, and the List, Grid and Shelf views. */
export function LibraryPage({ library, onOpenBook, onOpenVocab, covered, focusRequest, onFocusRequestDone }: LibraryPageProps) {
  const { books, loaded, missing, progress, relocate, setMissing, removeBook, revealFile } = library;
  const [view, setView, viewLoaded] = useSetting<LibraryView>("library.view", "list", isView);
  const [sort, setSort] = useSetting("library.sort", DEFAULT_SORT, isSortState);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  /** Book shown in Detail Buku; read from `books` so updates (relocate) show right away. */
  const [detailId, setDetailId] = useState<number | null>(null);
  const detailBook = detailId == null ? undefined : books.find((b) => b.id === detailId);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<BookListViewHandle>(null);

  // Typing stays responsive with thousands of books: filtering runs at lower priority.
  const deferredQuery = useDeferredValue(query);
  const sorted = useMemo(() => sortBooks(books, sort), [books, sort]);
  const shown = useMemo(() => filterBooks(sorted, deferredQuery), [sorted, deferredQuery]);

  // Ctrl/Cmd+F focuses the search box (not while the Reader covers the Library).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const input = searchRef.current;
      if (!input || input.closest("[inert]")) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        input.focus();
        input.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const onRelocate = useCallback((book: BookSummary) => void relocate(book), [relocate]);

  const openDetail = useCallback(
    (book: BookSummary) => {
      setSelectedId(book.id);
      setDetailId(book.id);
      // Re-check the file: it may have moved since the Library was loaded.
      void fileExists(book.file_path).then((ok) => setMissing(book.id, !ok));
    },
    [setMissing],
  );
  const closeDetail = useCallback(() => setDetailId(null), []);

  // "Mulai dari awal" asks first: the saved position is replaced as soon as the first page is
  // saved. "Baca lagi" (finished book) doesn't ask.
  const readFromStart = useCallback(
    async (book: BookSummary, options: { confirm: boolean }) => {
      if (options.confirm) {
        const ok = await confirm(
          `Posisi baca terakhir (${formatProgress(book.progress)}) akan diganti; buku dibuka dari halaman pertama.`,
          { title: "Mulai dari awal?", kind: "warning", okLabel: "Mulai dari awal", cancelLabel: "Batal" },
        );
        if (!ok) return;
      }
      onOpenBook(book, { fromStart: true });
    },
    [onOpenBook],
  );

  // The Reader opened (e.g. Ctrl+O): a modal dialog would stay above it.
  useEffect(() => {
    if (covered) setDetailId(null);
  }, [covered]);

  // Back from the Reader: the book just read is selected and the view has keyboard focus. The
  // view is focused one render later, once it knows the new selection.
  const handledFocus = useRef<number | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (!focusRequest || covered || !loaded || !viewLoaded || handledFocus.current === focusRequest.nonce) return;
    handledFocus.current = focusRequest.nonce;
    setSelectedId(focusRequest.bookId);
    setFocusTick((t) => t + 1);
    onFocusRequestDone?.();
  }, [focusRequest, covered, loaded, viewLoaded, onFocusRequestDone]);
  useEffect(() => {
    if (focusTick) listRef.current?.focus();
  }, [focusTick]);

  const onRemove = useCallback(
    async (book: BookSummary) => {
      const index = shown.findIndex((b) => b.id === book.id);
      const next = shown[index + 1] ?? shown[index - 1] ?? null;
      if (await removeBook(book)) {
        setDetailId(null);
        setSelectedId(next?.id ?? null);
        // The list is gone when that was the last match; keep focus somewhere useful.
        if (!next) requestAnimationFrame(() => searchRef.current?.focus());
      }
    },
    [removeBook, shown],
  );

  const busy = progress != null;
  const searching = deferredQuery.trim() !== "";

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Library"
        actions={
          <>
            <SegmentedControl
              label="Tampilan Library"
              options={VIEW_OPTIONS}
              value={view}
              onChange={setView}
            />
            <div className="mx-1 h-6 w-px bg-line" aria-hidden />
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

      <ImportStatus library={library} />

      {loaded && books.length > 0 && (
        <LibraryToolbar
          ref={searchRef}
          query={query}
          onQueryChange={setQuery}
          onSearchExit={() => listRef.current?.focus()}
          sort={sort}
          onSortChange={setSort}
          shown={shown.length}
          total={books.length}
        />
      )}

      <div className="min-h-0 flex-1">
        {!loaded || !viewLoaded ? null : books.length === 0 ? (
          <EmptyState
            title="Belum ada buku di Library."
            hint="Impor file atau folder EPUB untuk mulai membaca, atau tekan Ctrl+O."
          />
        ) : shown.length === 0 && searching ? (
          <EmptyState title={`Tidak ada buku yang cocok dengan “${deferredQuery.trim()}”.`}>
            <button type="button" className={secondaryButton} onClick={() => setQuery("")}>
              Hapus pencarian
            </button>
          </EmptyState>
        ) : (
          // The selection is shared: switching views keeps the same book selected.
          (() => {
            const View = view === "grid" ? BookGridView : view === "shelf" ? BookShelfView : BookListView;
            return (
              <View
                ref={listRef}
                books={shown}
                missing={missing}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onDetail={openDetail}
                onOpen={(book) => onOpenBook(book)}
                onRelocate={onRelocate}
              />
            );
          })()
        )}
      </div>

      {detailBook && (
        <BookDetailDialog
          book={detailBook}
          isMissing={missing.has(detailBook.id)}
          onClose={closeDetail}
          onRead={onOpenBook}
          onReadFromStart={(book, options) => void readFromStart(book, options)}
          onRelocate={onRelocate}
          onReadAt={(book, tab) => onOpenBook(book, { tab })}
          onOpenVocab={(book) => onOpenVocab(book.id)}
          onReveal={revealFile}
          onRemove={(book) => void onRemove(book)}
        />
      )}
    </div>
  );
}

