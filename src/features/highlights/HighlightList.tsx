import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { IconDownload, IconNote, IconSearch, IconTrash } from "../../lib/icons";
import { byPosition } from "../reader/bookmarks";
import { useFocusAfterRemove } from "../reader/useFocusAfterRemove";
import type { ThemeId } from "../settings/reading/themes";
import {
  HIGHLIGHT_COLOR_LABELS,
  HIGHLIGHT_COLORS,
  swatchColor,
  type HighlightColor,
} from "./highlightColors";
import type { Highlight } from "./highlightsRepo";
import { formatCount } from "../../lib/format";

interface HighlightListProps {
  highlights: readonly Highlight[];
  theme: ThemeId;
  onGo(highlight: Highlight): void;
  onOpenNote(highlight: Highlight): void;
  onDelete(highlight: Highlight): Promise<void>;
  /** "Ekspor": all of the book's highlights to a Markdown file. */
  onExport(): void;
  exportBusy: boolean;
  /** Where the last export went (or why it failed). */
  exportStatus?: ReactNode;
}

/** Lower case, without accents: "Catatan" finds "catatán". */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();

/** Highlights matching every word of `query` (in the quote or the note) and one of `colors`. */
export function filterHighlights(
  highlights: readonly Highlight[],
  query: string,
  colors: ReadonlySet<HighlightColor>,
): Highlight[] {
  const words = fold(query).split(/\s+/u).filter(Boolean);
  return highlights.filter((h) => {
    if (colors.size && !colors.has(h.color)) return false;
    const hay = fold(`${h.text}\n${h.note ?? ""}`);
    return words.every((w) => hay.includes(w));
  });
}

/** Consecutive highlights of the same chapter, in reading order. */
export function groupByChapter(highlights: readonly Highlight[]): { chapter: string; items: Highlight[] }[] {
  const groups: { chapter: string; items: Highlight[] }[] = [];
  for (const h of byPosition(highlights, (x) => x.cfi_range)) {
    const chapter = h.chapter_title?.trim() || "Tanpa judul bab";
    const last = groups[groups.length - 1];
    if (last?.chapter === chapter) last.items.push(h);
    else groups.push({ chapter, items: [h] });
  }
  return groups;
}

const smallButton =
  "inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-caption text-muted transition-colors " +
  "hover:bg-line/60 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent";

/**
 * The "Highlight" tab of the Reader's sidebar (CLAUDE.md "Highlight & Catatan" > Tampilan): the
 * book's highlights per chapter, filtered by color and searched in quotes and notes. A click
 * (or Enter) goes to the highlight; each one has buttons for its note and to delete it.
 */
export function HighlightList({
  highlights, theme, onGo, onOpenNote, onDelete, onExport, exportBusy, exportStatus,
}: HighlightListProps) {
  const [query, setQuery] = useState("");
  const [colors, setColors] = useState<ReadonlySet<HighlightColor>>(() => new Set());
  const listRef = useRef<HTMLDivElement>(null);
  const focusAfterRemove = useFocusAfterRemove(listRef);
  const searchId = useId();

  const shown = useMemo(() => filterHighlights(highlights, query, colors), [highlights, query, colors]);
  const groups = useMemo(() => groupByChapter(shown), [shown]);

  const toggleColor = (c: HighlightColor) =>
    setColors((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });

  const filtered = query.trim() !== "" || colors.size > 0;

  return (
    <div className="flex flex-col gap-2 pb-4">
      <div className="flex flex-col gap-2 px-3 pt-3">
        <label htmlFor={searchId} className="relative block">
          <span className="sr-only">Cari di kutipan dan catatan</span>
          <IconSearch width={16} height={16} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // Esc empties the search first; the next one closes the sidebar.
              if (e.key === "Escape" && query) {
                e.preventDefault();
                setQuery("");
              }
            }}
            placeholder="Cari kutipan atau catatan"
            className="h-8 w-full rounded-md border border-line bg-app pr-2 pl-8 text-body text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
          />
        </label>
        <div role="group" aria-label="Filter warna" className="flex items-center gap-1">
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => toggleColor(c)}
              aria-pressed={colors.has(c)}
              aria-label={`Hanya ${HIGHLIGHT_COLOR_LABELS[c].toLowerCase()}`}
              title={HIGHLIGHT_COLOR_LABELS[c]}
              className="flex h-7 w-7 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span
                aria-hidden="true"
                className={
                  "block h-5 w-5 rounded-full border border-ink/20 " +
                  (colors.has(c) ? "ring-2 ring-accent ring-offset-2 ring-offset-panel" : "")
                }
                style={{ background: swatchColor(theme, c) }}
              />
            </button>
          ))}
          {colors.size > 0 && (
            <button type="button" onClick={() => setColors(new Set())} className={`${smallButton} ml-auto`}>
              Semua warna
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <p role="status" className="min-w-0 flex-1 text-caption text-muted">
            {filtered
              ? `${formatCount(shown.length)} dari ${formatCount(highlights.length)} highlight`
              : highlights.length
                ? `${formatCount(highlights.length)} highlight`
                : "Belum ada highlight untuk diekspor"}
          </p>
          <button
            type="button"
            onClick={onExport}
            disabled={!highlights.length || exportBusy}
            title={highlights.length ? "Ekspor semua highlight buku ini ke file Markdown" : "Belum ada highlight untuk diekspor"}
            className={`${smallButton} disabled:pointer-events-none disabled:opacity-40`}
          >
            <IconDownload width={14} height={14} />
            {exportBusy ? "Menyimpan…" : "Ekspor"}
          </button>
        </div>
        {exportStatus}
      </div>

      <div ref={listRef}>
        {highlights.length === 0 ? (
          <p className="px-4 text-body text-muted">Belum ada highlight. Seleksi teks di halaman untuk membuatnya.</p>
        ) : groups.length === 0 ? (
          <p className="px-4 text-body text-muted">Tidak ada highlight yang cocok.</p>
        ) : (
          groups.map((g, gi) => (
            <section key={`${gi}-${g.chapter}`} aria-label={g.chapter}>
              <h3 className="px-4 pt-2 pb-1 text-caption font-semibold text-muted">{g.chapter}</h3>
              <ul className="m-0 list-none px-2">
                {g.items.map((h) => {
                  const short = h.text.length > 40 ? `${h.text.slice(0, 40)}…` : h.text;
                  return (
                    <li key={h.id} data-list-item className="rounded-md hover:bg-line/40">
                      <button
                        type="button"
                        data-list-main
                        onClick={() => onGo(h)}
                        className="flex w-full gap-2 rounded-md px-2 pt-2 text-left focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-1.5 h-3 w-3 shrink-0 rounded-full border border-ink/20"
                          style={{ background: swatchColor(theme, h.color) }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="sr-only">{HIGHLIGHT_COLOR_LABELS[h.color]}: </span>
                          <span className="line-clamp-3 text-body text-ink">{h.text}</span>
                          {h.note && (
                            <span className="mt-1 flex gap-1 text-caption text-muted">
                              <IconNote width={14} height={14} className="mt-0.5 shrink-0" />
                              <span className="sr-only">Catatan: </span>
                              <span className="line-clamp-2 min-w-0">{h.note}</span>
                            </span>
                          )}
                        </span>
                      </button>
                      <div className="flex justify-end gap-1 px-2 pb-1">
                        <button
                          type="button"
                          onClick={() => onOpenNote(h)}
                          className={smallButton}
                          aria-label={`${h.note ? "Buka catatan" : "Tambah catatan"}: ${short}`}
                        >
                          <IconNote width={14} height={14} />
                          {h.note ? "Catatan" : "Tambah catatan"}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => focusAfterRemove(e.currentTarget, () => onDelete(h))}
                          className={smallButton}
                          aria-label={`Hapus highlight: ${short}`}
                        >
                          <IconTrash width={14} height={14} />
                          Hapus
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
