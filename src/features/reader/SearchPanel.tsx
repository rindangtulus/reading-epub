import { useEffect, useId, useMemo, useRef, useState } from "react";
import { IconChevronDown, IconChevronUp, IconSearch } from "../../lib/icons";
import type { SearchHit } from "./bookSearch";
import type { SearchStatus } from "./useBookSearch";

/** Hits listed at first; more on request (the count covers them all). */
const PAGE = 500;

interface SearchPanelProps {
  query: string;
  onQuery(query: string): void;
  hits: readonly SearchHit[];
  status: SearchStatus;
  /** 0–1 while searching. */
  progress: number;
  /** Index of the hit gone to; -1 for none yet. */
  current: number;
  onGo(index: number): void;
  onStep(dir: 1 | -1): void;
  onStop(): void;
  /** Focus the search box (and select its text) when this mounts or turns true. */
  focusInput: boolean;
  onInputFocused(): void;
}

/** Consecutive hits of the same chapter, keeping each hit's index in the whole list. */
export function groupHits(hits: readonly SearchHit[], limit = hits.length) {
  const groups: { chapter: string; items: { hit: SearchHit; index: number }[] }[] = [];
  for (let index = 0; index < Math.min(limit, hits.length); index++) {
    const hit = hits[index];
    const chapter = hit.chapter || "Tanpa judul bab";
    const last = groups[groups.length - 1];
    if (last?.chapter === chapter) last.items.push({ hit, index });
    else groups.push({ chapter, items: [{ hit, index }] });
  }
  return groups;
}

/** The line under the search box. */
export function searchSummary(status: SearchStatus, count: number, current: number, progress: number): string {
  const n = (x: number) => x.toLocaleString("id-ID");
  const hits = `${n(count)} hasil`;
  if (status === "searching") return `Mencari… ${Math.floor(progress * 100)}%${count ? ` · ${hits}` : ""}`;
  if (status === "stopped") return `Pencarian dihentikan · ${hits}`;
  if (!count) return "Tidak ditemukan";
  return current >= 0 ? `Hasil ${n(current + 1)} dari ${n(count)}` : hits;
}

const iconButton =
  "flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-line/60 " +
  "hover:text-ink disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent";

/**
 * The "Cari" tab of the Reader's sidebar: search in the whole book. Hits come in while the
 * book is searched, grouped by chapter with the words around them; a click (or Enter on a hit)
 * goes there. In the search box, Enter / Shift+Enter go to the next / previous hit and Esc
 * empties it (the next Esc closes the sidebar).
 */
export function SearchPanel({
  query, onQuery, hits, status, progress, current, onGo, onStep, onStop, focusInput, onInputFocused,
}: SearchPanelProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    if (!focusInput) return;
    inputRef.current?.focus();
    inputRef.current?.select();
    onInputFocused();
  }, [focusInput, onInputFocused]);

  // A new search lists from the top again.
  useEffect(() => setLimit(PAGE), [query]);

  // The hit gone to (also with F3) is listed and in view.
  useEffect(() => {
    if (current < 0) return;
    if (current >= limit) {
      setLimit(Math.ceil((current + 1) / PAGE) * PAGE);
      return;
    }
    listRef.current?.querySelector(`[data-hit="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current, limit]);

  const groups = useMemo(() => groupHits(hits, limit), [hits, limit]);
  const hasQuery = query.trim() !== "";
  const searching = status === "searching";
  const finished = status === "done" || status === "stopped";

  return (
    <div className="flex flex-col gap-2 pb-4">
      {/* The search box stays at the top while the hits scroll under it. */}
      <div className="sticky top-0 z-10 flex flex-col gap-2 bg-panel px-3 pt-3 pb-2">
        <div className="flex items-center gap-1">
          <label htmlFor={inputId} className="relative block min-w-0 flex-1">
            <span className="sr-only">Cari dalam buku</span>
            <IconSearch width={16} height={16} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
            <input
              ref={inputRef}
              id={inputId}
              type="search"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onStep(e.shiftKey ? -1 : 1);
                } else if (e.key === "Escape" && query) {
                  // Esc empties the search first; the next one closes the sidebar.
                  e.preventDefault();
                  onQuery("");
                }
              }}
              placeholder="Cari dalam buku"
              autoComplete="off"
              spellCheck={false}
              className="h-8 w-full rounded-md border border-line bg-app pr-2 pl-8 text-body text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
            />
          </label>
          <button
            type="button"
            className={iconButton}
            onClick={() => onStep(-1)}
            disabled={!hits.length}
            aria-label="Hasil sebelumnya (Shift+Enter)"
            title="Hasil sebelumnya (Shift+Enter, Shift+F3)"
          >
            <IconChevronUp width={18} height={18} />
          </button>
          <button
            type="button"
            className={iconButton}
            onClick={() => onStep(1)}
            disabled={!hits.length}
            aria-label="Hasil berikutnya (Enter)"
            title="Hasil berikutnya (Enter, F3)"
          >
            <IconChevronDown width={18} height={18} />
          </button>
        </div>

        {hasQuery ? (
          <div className="flex min-h-7 items-center gap-2">
            <p className="min-w-0 flex-1 text-caption text-muted tabular-nums">
              {searchSummary(status, hits.length, current, progress)}
            </p>
            {searching && (
              <button
                type="button"
                onClick={onStop}
                className="h-7 rounded-md px-2 text-caption text-muted hover:bg-line/60 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                Hentikan
              </button>
            )}
          </div>
        ) : (
          <p className="text-caption text-muted">Huruf besar/kecil dan aksen diabaikan: “kafe” juga menemukan “Kafé”.</p>
        )}
        {searching && (
          <div
            role="progressbar"
            aria-label="Progres pencarian"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.floor(progress * 100)}
            className="h-1 overflow-hidden rounded-full bg-line"
          >
            <div className="h-full rounded-full bg-accent transition-[width] duration-150" style={{ width: `${progress * 100}%` }} />
          </div>
        )}
        {/* Read out once, when the search is over (not at every step of its progress). */}
        <p role="status" className="sr-only">
          {hasQuery && finished ? searchSummary(status, hits.length, -1, 1) : ""}
        </p>
      </div>

      <div ref={listRef}>
        {groups.map((g, gi) => (
          <section key={`${gi}-${g.chapter}`} aria-label={g.chapter}>
            <h3 className="px-4 pt-2 pb-1 text-caption font-semibold text-muted">{g.chapter}</h3>
            <ul className="m-0 list-none px-2">
              {g.items.map(({ hit, index }) => (
                <li key={index} data-list-item>
                  <button
                    type="button"
                    data-list-main
                    data-hit={index}
                    aria-current={index === current ? "true" : undefined}
                    onClick={() => onGo(index)}
                    className={
                      "w-full rounded-md px-2 py-1.5 text-left text-body text-muted hover:bg-line/40 focus-visible:outline-2 focus-visible:outline-accent " +
                      (index === current ? "bg-accent/15" : "")
                    }
                  >
                    <span className="line-clamp-3">
                      {hit.pre}
                      <strong className="font-semibold text-ink">{hit.match}</strong>
                      {hit.post}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {hits.length > limit && (
          <div className="px-3 pt-2">
            <button
              type="button"
              onClick={() => setLimit((l) => l + PAGE)}
              className="h-8 w-full rounded-md border border-line text-caption text-ink hover:bg-line/40 focus-visible:outline-2 focus-visible:outline-accent"
            >
              Tampilkan {Math.min(PAGE, hits.length - limit).toLocaleString("id-ID")} hasil lagi (
              {(hits.length - limit).toLocaleString("id-ID")} belum tampil)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
