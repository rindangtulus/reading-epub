import { forwardRef, type KeyboardEvent } from "react";
import { IconArrowUp, IconClose, IconSearch } from "../../lib/icons";
import { modShortcut } from "../../lib/platform";
import type { Collection, CollectionIndex } from "./collections/collections";
import { hasDirection, SORT_OPTIONS, type SortKey, type SortState } from "./listing";
import { formatCount } from "../../lib/format";

interface LibraryToolbarProps {
  query: string;
  onQueryChange(query: string): void;
  /** ArrowDown in the search box: move focus into the results. */
  onSearchExit(): void;
  sort: SortState;
  onSortChange(sort: SortState): void;
  shown: number;
  total: number;
  /** "Koleksi": all books, or one collection (its id). */
  collections: readonly Collection[];
  collectionIndex: CollectionIndex;
  collectionId: number | null;
  onCollectionChange(id: number | null): void;
  /** The "Kelola…" button next to the collection filter. */
  onManageCollections(): void;
}

const ALL = "all";

const control =
  "h-8 rounded-md border border-line bg-app text-body focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-accent";

/** Search, collection filter, sort and book count; shared by the List, Grid and Shelf views. */
export const LibraryToolbar = forwardRef<HTMLInputElement, LibraryToolbarProps>(function LibraryToolbar(
  {
    query,
    onQueryChange,
    onSearchExit,
    sort,
    onSortChange,
    shown,
    total,
    collections,
    collectionIndex,
    collectionId,
    onCollectionChange,
    onManageCollections,
  },
  searchRef,
) {
  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && query) {
      e.preventDefault();
      onQueryChange("");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      onSearchExit();
    }
  };

  const setKey = (key: SortKey) =>
    onSortChange({ key, dir: SORT_OPTIONS.find((o) => o.key === key)?.defaultDir ?? "asc" });

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line px-6 py-2.5">
      <div className="relative w-full max-w-xs min-w-48 flex-1">
        <IconSearch
          width={16}
          height={16}
          className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted"
        />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={onSearchKeyDown}
          placeholder="Cari judul atau penulis"
          aria-label={`Cari judul atau penulis (${modShortcut("F")})`}
          title={`Cari judul atau penulis (${modShortcut("F")})`}
          spellCheck={false}
          className={`${control} w-full pr-8 pl-8 placeholder:text-muted [&::-webkit-search-cancel-button]:hidden`}
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label="Hapus pencarian"
            title="Hapus pencarian (Esc)"
            className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-1 text-muted hover:text-ink"
          >
            <IconClose width={14} height={14} />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <label htmlFor="library-collection" className="text-body text-muted">
          Koleksi
        </label>
        <select
          id="library-collection"
          value={collectionId == null ? ALL : String(collectionId)}
          onChange={(e) => onCollectionChange(e.target.value === ALL ? null : Number(e.target.value))}
          className={`${control} max-w-56 px-2`}
        >
          <option value={ALL}>Semua buku</option>
          {collections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({formatCount(collectionIndex.get(c.id)?.size ?? 0)})
            </option>
          ))}
        </select>
        {/* A button, not an option in the list: arrow keys in the list only filter. */}
        <button
          type="button"
          onClick={onManageCollections}
          aria-label="Kelola koleksi"
          title="Kelola koleksi"
          className={`${control} px-2.5 hover:bg-panel`}
        >
          Kelola…
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <label htmlFor="library-sort" className="text-body text-muted">
          Urutkan
        </label>
        <select
          id="library-sort"
          value={sort.key}
          onChange={(e) => setKey(e.target.value as SortKey)}
          className={`${control} px-2`}
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => onSortChange({ ...sort, dir: sort.dir === "asc" ? "desc" : "asc" })}
          disabled={!hasDirection(sort.key)}
          aria-label={
            !hasDirection(sort.key)
              ? "Urutan rak selalu naik"
              : sort.dir === "asc"
                ? "Urutan naik; ubah ke turun"
                : "Urutan turun; ubah ke naik"
          }
          title={!hasDirection(sort.key) ? "Urutan rak selalu naik" : sort.dir === "asc" ? "Naik" : "Turun"}
          className={`${control} flex w-8 items-center justify-center enabled:hover:bg-panel disabled:opacity-45`}
        >
          <IconArrowUp
            width={16}
            height={16}
            className={
              sort.dir === "desc" && hasDirection(sort.key) ? "rotate-180 transition-transform" : "transition-transform"
            }
          />
        </button>
      </div>

      <p className="ml-auto text-secondary text-muted tabular-nums" aria-live="polite">
        {shown === total ? `${formatCount(total)} buku` : `${formatCount(shown)} dari ${formatCount(total)} buku`}
      </p>
    </div>
  );
});
