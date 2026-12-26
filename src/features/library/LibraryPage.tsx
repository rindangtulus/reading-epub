import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { IconClose, IconOpen, IconViewGrid, IconViewList, IconViewShelf } from "../../lib/icons";
import { PageHeader } from "../../lib/PageHeader";
import { modShortcut } from "../../lib/platform";
import { SegmentedControl, type SegmentOption } from "../../lib/SegmentedControl";
import { useSetting } from "../../lib/settings";
import { confirmStartOver } from "./detail/startOver";
import { EmptyState } from "../../lib/EmptyState";
import { fileExists } from "../../lib/openEpubFile";
import { BookGridView } from "./BookGridView";
import { BookShelfView } from "./BookShelfView";
import { BookListView, type BookListViewHandle } from "./BookListView";
import { BookDetailDialog } from "./detail/BookDetailDialog";
import { isCollectionFilter } from "./collections/collections";
import { ManageCollectionsDialog } from "./collections/ManageCollectionsDialog";
import { useCollections } from "./collections/useCollections";
import type { BookSummary } from "./booksRepo";
import { primaryButton, secondaryButton } from "./buttons";
import { ImportStatus } from "./ImportStatus";
import { useShelfHintClosed } from "./librarySettings";
import { LibraryToolbar } from "./LibraryToolbar";
import { DEFAULT_SORT, filterBooks, isSortState, sortBooks, type SortState } from "./listing";
import type { LibraryApi } from "./useLibrary";
import type { SidebarTab } from "../reader/ReaderSidebar";

type LibraryView = "list" | "grid" | "shelf";

const EMPTY_POSITIONS: ReadonlyMap<number, number> = new Map();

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
  /** A collection chip clicked elsewhere (Statistik's Detail Buku): show that collection. */
  collectionRequest?: { id: number; nonce: number } | null;
}

/** Library: import actions, view toggle, search/sort, and the List, Grid and Shelf views. */
export function LibraryPage({
  library,
  onOpenBook,
  onOpenVocab,
  covered,
  focusRequest,
  onFocusRequestDone,
  collectionRequest,
}: LibraryPageProps) {
  const { books, loaded, missing, progress, relocate, setMissing, removeBook, revealFile } = library;
  const [view, setView, viewLoaded] = useSetting<LibraryView>("library.view", "list", isView);
  const [sort, setSort] = useSetting("library.sort", DEFAULT_SORT, isSortState);
  const [query, setQuery] = useState("");
  // Koleksi (CLAUDE.md "Library" > Koleksi): the filter is remembered; a deleted collection
  // falls back to all books.
  const collections = useCollections();
  const [storedCollection, setCollectionId, collectionLoaded] = useSetting<number | null>(
    "library.collection",
    null,
    isCollectionFilter,
  );
  const [managing, setManaging] = useState(false);
  const collectionId =
    storedCollection != null && collections.collections.some((c) => c.id === storedCollection) ? storedCollection : null;
  useEffect(() => {
    if (collections.loaded && collectionLoaded && storedCollection != null && collectionId == null) setCollectionId(null);
  }, [collections.loaded, collectionLoaded, storedCollection, collectionId, setCollectionId]);
  const handledCollection = useRef<number | null>(null);
  useEffect(() => {
    if (!collectionRequest || handledCollection.current === collectionRequest.nonce) return;
    handledCollection.current = collectionRequest.nonce;
    setQuery("");
    setCollectionId(collectionRequest.id);
  }, [collectionRequest, setCollectionId]);
  const activeCollection = collections.collections.find((c) => c.id === collectionId) ?? null;
  const positions = collectionId == null ? null : (collections.index.get(collectionId) ?? EMPTY_POSITIONS);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  /** Book shown in Detail Buku; read from `books` so updates (relocate) show right away. */
  const [detailId, setDetailId] = useState<number | null>(null);
  const detailBook = detailId == null ? undefined : books.find((b) => b.id === detailId);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<BookListViewHandle>(null);

  // Typing stays responsive with thousands of books: filtering runs at lower priority.
  const deferredQuery = useDeferredValue(query);
  // A collection's books, on its own shelf order for "Urutan rak".
  const pool = useMemo(() => (positions ? books.filter((b) => positions.has(b.id)) : books), [books, positions]);
  const sorted = useMemo(
    () => (positions ? sortBooks(pool, sort, (b) => positions.get(b.id) ?? 0) : sortBooks(pool, sort)),
    [pool, sort, positions],
  );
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

  // "Mulai dari awal" asks first; "Baca lagi" (finished book) doesn't.
  const readFromStart = useCallback(
    async (book: BookSummary, options: { confirm: boolean }) => {
      if (await confirmStartOver(book, options.confirm)) onOpenBook(book, { fromStart: true });
    },
    [onOpenBook],
  );

  // The Reader opened (e.g. Ctrl+O): a modal dialog would stay above it.
  useEffect(() => {
    if (covered) {
      setDetailId(null);
      setManaging(false);
    }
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
        collections.forgetBook(book.id);
        setDetailId(null);
        setSelectedId(next?.id ?? null);
        // The list is gone when that was the last match; keep focus somewhere useful.
        if (!next) requestAnimationFrame(() => searchRef.current?.focus());
      }
    },
    [removeBook, shown, collections.forgetBook],
  );

  const busy = progress != null;
  const searching = deferredQuery.trim() !== "";
  // Books are arranged on the Shelf, in shelf order, over the whole Library (no search).
  const arrangeable = view === "shelf" && sort.key === "shelf" && !searching && query.trim() === "";
  // In a collection, arranging changes that collection's own shelf order only.
  const { moveInCollection } = collections;
  const onArrange = useMemo(
    () =>
      collectionId == null
        ? library.moveOnShelf
        : (id: number, target: number) => moveInCollection(collectionId, id, target),
    [collectionId, library.moveOnShelf, moveInCollection],
  );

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
              title={`Impor satu atau beberapa file EPUB (${modShortcut("O")} untuk impor lalu langsung baca)`}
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
          collections={collections.collections}
          collectionIndex={collections.index}
          collectionId={collectionId}
          onCollectionChange={setCollectionId}
          onManageCollections={() => setManaging(true)}
        />
      )}

      {collections.notice && (
        <div role="alert" className="flex items-center gap-3 border-b border-line bg-panel px-6 py-2 text-body">
          <p className="min-w-0 flex-1 text-error">{collections.notice}</p>
          <button type="button" className={secondaryButton} onClick={collections.dismissNotice}>
            Tutup
          </button>
        </div>
      )}

      {loaded && viewLoaded && view === "shelf" && books.length > 0 && (
        <ShelfArrangeBar
          sort={sort}
          searching={searching || query.trim() !== ""}
          onUseShelfOrder={() => setSort({ key: "shelf", dir: "asc" })}
          onClearSearch={() => setQuery("")}
        />
      )}

      <div className="min-h-0 flex-1">
        {!loaded || !viewLoaded ? null : books.length === 0 ? (
          <EmptyState
            title="Belum ada buku di Library."
            hint={`Impor file atau folder EPUB untuk mulai membaca, atau tekan ${modShortcut("O")}.`}
          />
        ) : activeCollection && pool.length === 0 ? (
          <EmptyState
            title={`Koleksi “${activeCollection.name}” masih kosong.`}
            hint="Tambahkan buku lewat Detail Buku › ⋯ › Tambah ke koleksi."
          >
            <button type="button" className={secondaryButton} onClick={() => setCollectionId(null)}>
              Tampilkan semua buku
            </button>
          </EmptyState>
        ) : shown.length === 0 && searching ? (
          <EmptyState title={`Tidak ada buku yang cocok dengan “${deferredQuery.trim()}”.`}>
            <button type="button" className={secondaryButton} onClick={() => setQuery("")}>
              Hapus pencarian
            </button>
          </EmptyState>
        ) : (
          // The selection is shared: switching views keeps the same book selected.
          (() => {
            if (view === "shelf") {
              return (
                <BookShelfView
                  ref={listRef}
                  books={shown}
                  missing={missing}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  onDetail={openDetail}
                  onOpen={(book) => onOpenBook(book)}
                  onRelocate={onRelocate}
                  arrangeable={arrangeable}
                  onArrange={onArrange}
                />
              );
            }
            const View = view === "grid" ? BookGridView : BookListView;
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
          collections={collections.collections}
          collectionIndex={collections.index}
          onToggleCollection={(book, id, member) => collections.setMember(book.id, id, member)}
          onCreateCollection={collections.create}
          onShowCollection={(id) => {
            setDetailId(null);
            setQuery("");
            setCollectionId(id);
          }}
        />
      )}

      {/* Not even for the one render before the effect above closes it: it would cover the Reader. */}
      {managing && !covered && <ManageCollectionsDialog api={collections} onClose={() => setManaging(false)} />}
    </div>
  );
}

/**
 * The thin bar above the shelves (CLAUDE.md "Shelf" > Drag): why books can't be arranged right
 * now (another sort, a search), each with its fix, else the keys for arranging, which can be
 * closed for good.
 */
function ShelfArrangeBar({
  sort,
  searching,
  onUseShelfOrder,
  onClearSearch,
}: {
  sort: SortState;
  searching: boolean;
  onUseShelfOrder(): void;
  onClearSearch(): void;
}) {
  const [hintClosed, setHintClosed, hintLoaded] = useShelfHintClosed();
  const otherSort = sort.key !== "shelf";
  const link =
    "rounded px-1.5 py-0.5 font-medium text-ink underline underline-offset-2 hover:bg-app " +
    "focus-visible:outline-2 focus-visible:outline-accent";
  if (!otherSort && !searching && (hintClosed || !hintLoaded)) return null;
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-panel px-6 py-1.5 text-caption text-muted">
      {otherSort && (
        <p className="flex items-center gap-1">
          Pilih Urutan rak untuk menyusun buku.
          <button type="button" className={link} onClick={onUseShelfOrder}>
            Pakai Urutan rak
          </button>
        </p>
      )}
      {searching && (
        <p className="flex items-center gap-1">
          Hapus pencarian untuk menyusun buku.
          <button type="button" className={link} onClick={onClearSearch}>
            Hapus pencarian
          </button>
        </p>
      )}
      {!otherSort && !searching && (
        <>
          <p className="min-w-0 flex-1">
            Seret buku untuk menyusun · Keyboard: Spasi angkat, panah pindah, Spasi lepas, Esc batal
          </p>
          <button
            type="button"
            onClick={() => setHintClosed(true)}
            aria-label="Tutup petunjuk menyusun buku"
            title="Tutup petunjuk"
            className="-mr-2 rounded p-1 hover:bg-app focus-visible:outline-2 focus-visible:outline-accent"
          >
            <IconClose width={14} height={14} />
          </button>
        </>
      )}
    </div>
  );
}
