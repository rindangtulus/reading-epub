import { useVirtualizer } from "@tanstack/react-virtual";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { EmptyState } from "../../lib/EmptyState";
import { IconClose, IconSearch } from "../../lib/icons";
import { PageHeader } from "../../lib/PageHeader";
import { modShortcut } from "../../lib/platform";
import { useNow } from "../../lib/useNow";
import { ExportStatus } from "../highlights/useHighlightExport";
import { formatRelative } from "../library/listing";
import { onCacheWritten } from "./dictionary/dictionaryCache";
import { useExportAction } from "./useExportAction";
import { VocabDetail } from "./VocabDetail";
import { exportVocabCsv, loadVocabEntries } from "./vocabEntries";
import {
  booksLabel,
  filterVocab,
  nextStatus,
  NO_FILTER,
  shortMeaning,
  sortVocab,
  type StatusFilter,
  type VocabEntry,
  type VocabFilter,
  type VocabSort,
} from "./vocabList";
import { onVocabChanged, setVocabStatus, VOCAB_STATUS_LABELS, type VocabContext, type VocabStatus } from "./vocabRepo";
import { useMeaningLanguages } from "./vocabSettings";
import { formatCount } from "../../lib/format";

const ROW_HEIGHT = 60;
const rowId = (id: number) => `vocab-word-${id}`;

const control =
  "h-8 rounded-md border border-line bg-app text-body focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-accent";

const STATUS_CHIP: Readonly<Record<VocabStatus, string>> = {
  new: "border-line text-ink",
  learning: "border-accent text-ink",
  known: "border-line bg-app text-muted",
};

interface VocabPageProps {
  /** Opened from Detail Buku: show only this book's words (changes with `filterNonce`). */
  bookFilter: number | null;
  filterNonce: number;
  /** The Reader is open over the page (words may be saved there): reloaded when it closes. */
  covered: boolean;
  onOpenContext(context: VocabContext): void;
}

/**
 * The Vocab page (CLAUDE.md "Halaman Vocab"): every saved word with its meaning (or "Belum ada
 * arti"), book, date and status (one click to change); search, filters, sort and CSV export of
 * what is shown. Clicking a word opens its details beside the list.
 */
export function VocabPage({ bookFilter, filterNonce, covered, onOpenContext }: VocabPageProps) {
  const [entries, setEntries] = useState<VocabEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<VocabFilter>({ ...NO_FILTER, bookId: bookFilter });
  const [sort, setSort] = useState<VocabSort>("newest");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [languages] = useMeaningLanguages();
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const exporting = useExportAction();

  // Detail Buku → "N kata Vocab": that book only.
  useEffect(() => {
    if (filterNonce) setFilter({ ...NO_FILTER, bookId: bookFilter });
  }, [bookFilter, filterNonce]);

  const reload = useCallback(() => {
    loadVocabEntries().then(
      (list) => {
        setEntries(list);
        setLoadError(null);
      },
      (err: unknown) => {
        console.error("Vocab not loaded", err);
        setLoadError("Daftar kata tidak bisa dimuat.");
      },
    );
  }, []);

  useEffect(() => {
    if (!covered) reload();
  }, [covered, reload]);

  // Changes made anywhere (a status here, a meaning fetched in the background) show here; cache
  // writes come in bursts, so they are gathered.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(reload, 300);
    };
    const offVocab = onVocabChanged(reload);
    const offCache = onCacheWritten(later);
    return () => {
      clearTimeout(timer);
      offVocab();
      offCache();
    };
  }, [reload]);

  const shown = useMemo(
    () => (entries ? sortVocab(filterVocab(entries, filter, languages), sort) : []),
    [entries, filter, languages, sort],
  );
  const books = useMemo(() => {
    const map = new Map<number, string>();
    for (const e of entries ?? []) for (const b of e.books) map.set(b.id, b.title);
    return [...map].sort((a, b) => a[1].localeCompare(b[1], "id"));
  }, [entries]);

  const detail = detailOpen && selectedId != null ? (entries?.find((e) => e.word.id === selectedId) ?? null) : null;
  // A deleted word: its details close.
  useEffect(() => {
    if (detailOpen && entries && selectedId != null && !entries.some((e) => e.word.id === selectedId)) {
      setDetailOpen(false);
      setSelectedId(null);
    }
  }, [detailOpen, entries, selectedId]);

  // Ctrl/Cmd+F: the search box.
  useEffect(() => {
    if (covered) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [covered]);

  const filterLabel = () => {
    if (filter.bookId != null) return books.find(([id]) => id === filter.bookId)?.[1] ?? "Buku";
    const filtered = shown.length !== (entries?.length ?? 0);
    return filtered ? "Kata terpilih" : "Semua kata";
  };

  const total = entries?.length ?? 0;
  const set = <K extends keyof VocabFilter>(key: K, value: VocabFilter[K]) => setFilter((f) => ({ ...f, [key]: value }));
  const filtered = filter.query || filter.bookId != null || filter.status !== "all" || filter.noMeaning;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Vocab"
        actions={
          <button
            type="button"
            disabled={!shown.length || exporting.busy}
            onClick={() => void exporting.run(() => exportVocabCsv(shown, filterLabel()))}
            title="Simpan kata yang tampil sebagai CSV (untuk Anki atau spreadsheet)"
            className="h-8 rounded-md border border-line px-3 text-body font-medium hover:bg-panel focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:text-muted"
          >
            Ekspor CSV{shown.length ? ` (${formatCount(shown.length)} kata)` : ""}
          </button>
        }
      />
      {exporting.state.kind !== "idle" && (
        <div className="border-b border-line px-6 py-1.5">
          <ExportStatus state={exporting.state} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-b border-line px-6 py-2.5">
        <div className="relative w-full max-w-xs min-w-48 flex-1">
          <IconSearch width={16} height={16} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
          <input
            ref={searchRef}
            type="search"
            value={filter.query}
            onChange={(e) => set("query", e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && filter.query) {
                e.preventDefault();
                set("query", "");
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                listRef.current?.focus();
              }
            }}
            placeholder="Cari kata, arti, atau catatan"
            aria-label={`Cari kata, arti, atau catatan (${modShortcut("F")})`}
            spellCheck={false}
            className={`${control} w-full pr-8 pl-8 placeholder:text-muted [&::-webkit-search-cancel-button]:hidden`}
          />
          {filter.query && (
            <button
              type="button"
              onClick={() => set("query", "")}
              aria-label="Hapus pencarian"
              title="Hapus pencarian (Esc)"
              className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-1 text-muted hover:text-ink"
            >
              <IconClose width={14} height={14} />
            </button>
          )}
        </div>

        <select
          aria-label="Filter buku"
          value={filter.bookId ?? ""}
          onChange={(e) => set("bookId", e.target.value ? Number(e.target.value) : null)}
          className={`${control} max-w-56 px-2`}
        >
          <option value="">Semua buku</option>
          {books.map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter status"
          value={filter.status}
          onChange={(e) => set("status", e.target.value as StatusFilter)}
          className={`${control} px-2`}
        >
          <option value="all">Semua status</option>
          {(Object.keys(VOCAB_STATUS_LABELS) as VocabStatus[]).map((s) => (
            <option key={s} value={s}>
              {VOCAB_STATUS_LABELS[s]}
            </option>
          ))}
        </select>

        <button
          type="button"
          aria-pressed={filter.noMeaning}
          onClick={() => set("noMeaning", !filter.noMeaning)}
          className={`${control} px-2.5 ${filter.noMeaning ? "border-accent bg-accent text-on-accent" : "hover:bg-panel"}`}
        >
          Belum ada arti
        </button>

        <div className="flex items-center gap-1.5">
          <label htmlFor="vocab-sort" className="text-body text-muted">
            Urutkan
          </label>
          <select id="vocab-sort" value={sort} onChange={(e) => setSort(e.target.value as VocabSort)} className={`${control} px-2`}>
            <option value="newest">Terbaru</option>
            <option value="az">A–Z</option>
          </select>
        </div>

        <p className="ml-auto text-secondary text-muted tabular-nums" aria-live="polite">
          {shown.length === total ? `${formatCount(total)} kata` : `${formatCount(shown.length)} dari ${formatCount(total)} kata`}
        </p>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          {loadError ? (
            <EmptyState title={loadError} hint="Coba buka halaman ini lagi." />
          ) : entries && !total ? (
            <EmptyState
              title="Belum ada kata tersimpan."
              hint="Saat membaca, seleksi kata lalu tekan V atau klik “Simpan kata”. Kata itu akan muncul di sini."
            />
          ) : entries && !shown.length ? (
            <EmptyState
              title="Tidak ada kata yang cocok."
              hint={filtered ? "Ubah pencarian atau filter." : undefined}
            />
          ) : (
            <VocabList
              ref={listRef}
              entries={shown}
              resetKey={JSON.stringify([filter, sort])}
              languages={languages}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onOpen={(id) => {
                setSelectedId(id);
                setDetailOpen(true);
              }}
              onClose={detail ? () => setDetailOpen(false) : undefined}
            />
          )}
        </div>
        {detail && (
          <VocabDetail
            key={detail.word.id}
            entry={detail}
            onClose={() => {
              setDetailOpen(false);
              listRef.current?.focus();
            }}
            onOpenContext={onOpenContext}
            onOpenSaved={(w, lang) => {
              const saved = entries?.find((e) => e.word.word === w && e.word.lang === lang);
              if (!saved) return false;
              setSelectedId(saved.word.id);
              setDetailOpen(true);
              return true;
            }}
          />
        )}
      </div>
    </div>
  );
}

interface VocabListProps {
  ref: React.Ref<HTMLDivElement>;
  entries: readonly VocabEntry[];
  /** Changes with the search, filters and sort: the list goes back to the top. */
  resetKey: string;
  languages: Parameters<typeof shortMeaning>[1];
  selectedId: number | null;
  onSelect(id: number): void;
  onOpen(id: number): void;
  /** Esc in the list closes the open details. */
  onClose?: () => void;
}

/** The words, virtualized like the Library's List (only the visible rows are in the DOM). */
function VocabList({ ref, entries, resetKey, languages, selectedId, onSelect, onOpen, onClose }: VocabListProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const now = useNow();
  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
    getItemKey: (i) => entries[i].word.id,
  });
  const selectedIndex = selectedId == null ? -1 : entries.findIndex((e) => e.word.id === selectedId);
  const lastReset = useRef(resetKey);
  useEffect(() => {
    if (lastReset.current === resetKey) return;
    lastReset.current = resetKey;
    scrollRef.current?.scrollTo({ top: 0 });
  }, [resetKey]);

  const selectIndex = (index: number) => {
    if (!entries.length) return;
    const i = Math.max(0, Math.min(entries.length - 1, index));
    onSelect(entries[i].word.id);
    virtualizer.scrollToIndex(i, { align: "auto" });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape" && onClose) {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "Enter" && selectedIndex >= 0) {
      e.preventDefault();
      onOpen(entries[selectedIndex].word.id);
      return;
    }
    const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? ROW_HEIGHT) / ROW_HEIGHT) - 1);
    const moves: Record<string, number> = {
      ArrowDown: selectedIndex + 1,
      ArrowUp: selectedIndex < 0 ? 0 : selectedIndex - 1,
      PageDown: selectedIndex + page,
      PageUp: selectedIndex - page,
      Home: 0,
      End: entries.length - 1,
    };
    if (e.key in moves) {
      e.preventDefault();
      selectIndex(moves[e.key]);
    }
  };

  return (
    <div
      ref={(el) => {
        scrollRef.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) (ref as React.RefObject<HTMLDivElement | null>).current = el;
      }}
      role="listbox"
      aria-label="Daftar kata"
      tabIndex={0}
      aria-activedescendant={selectedIndex >= 0 ? rowId(entries[selectedIndex].word.id) : undefined}
      onKeyDown={onKeyDown}
      onFocus={() => {
        if (selectedIndex < 0 && entries.length) onSelect(entries[0].word.id);
      }}
      className="group h-full overflow-y-auto outline-none"
    >
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => {
          const entry = entries[item.index];
          return (
            <VocabRow
              key={item.key}
              entry={entry}
              meaning={shortMeaning(entry, languages)}
              date={formatRelative(entry.word.created_at, now)}
              top={item.start}
              setSize={entries.length}
              position={item.index + 1}
              selected={entry.word.id === selectedId}
              onSelect={onSelect}
              onOpen={onOpen}
            />
          );
        })}
      </div>
    </div>
  );
}

interface VocabRowProps {
  entry: VocabEntry;
  meaning: string | null;
  date: string;
  top: number;
  setSize: number;
  position: number;
  selected: boolean;
  onSelect(id: number): void;
  onOpen(id: number): void;
}

const VocabRow = memo(function VocabRow({ entry, meaning, date, top, setSize, position, selected, onSelect, onOpen }: VocabRowProps) {
  const w = entry.word;
  const [statusError, setStatusError] = useState(false);
  const books = booksLabel(entry.books);
  return (
    <div
      id={rowId(w.id)}
      role="option"
      aria-selected={selected}
      aria-setsize={setSize}
      aria-posinset={position}
      onMouseDown={() => onSelect(w.id)}
      onClick={() => onOpen(w.id)}
      className={
        "absolute inset-x-0 flex cursor-pointer items-center gap-4 border-b border-line px-6 select-none " +
        (selected ? "bg-selected group-focus-visible:shadow-[inset_3px_0_0_var(--color-accent)]" : "hover:bg-panel/70")
      }
      style={{ height: ROW_HEIGHT, transform: `translateY(${top}px)` }}
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate font-semibold">{w.word}</span>
          {w.lang !== "und" && <span className="shrink-0 text-caption text-muted uppercase">{w.lang}</span>}
        </span>
        {meaning ? (
          <span className="truncate text-secondary text-muted">{meaning}</span>
        ) : (
          <span className="text-secondary text-muted italic">Belum ada arti</span>
        )}
      </div>
      <span className="hidden w-48 shrink-0 truncate text-secondary text-muted md:block" title={entry.books.map((b) => b.title).join("\n")}>
        {books}
      </span>
      <span className="hidden w-28 shrink-0 text-right text-secondary text-muted tabular-nums sm:block" title={new Date(w.created_at).toLocaleString("id")}>
        {date}
      </span>
      <button
        type="button"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          setStatusError(false);
          setVocabStatus(w.id, nextStatus(w.status)).catch((err: unknown) => {
            console.error(err);
            setStatusError(true);
          });
        }}
        aria-label={`Status: ${VOCAB_STATUS_LABELS[w.status]}. Ganti ke ${VOCAB_STATUS_LABELS[nextStatus(w.status)]}`}
        title={statusError ? "Status gagal diganti. Coba lagi." : `Klik: ganti ke ${VOCAB_STATUS_LABELS[nextStatus(w.status)]}`}
        className={`w-36 shrink-0 rounded-full border px-2.5 py-1 text-caption font-medium hover:bg-panel focus-visible:outline-2 focus-visible:outline-accent ${STATUS_CHIP[w.status]} ${statusError ? "border-error" : ""}`}
      >
        {VOCAB_STATUS_LABELS[w.status]}
      </button>
    </div>
  );
});
