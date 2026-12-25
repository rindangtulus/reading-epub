import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState } from "../../lib/EmptyState";
import { IconStats } from "../../lib/icons";
import { PageHeader } from "../../lib/PageHeader";
import { SegmentedControl, type SegmentOption } from "../../lib/SegmentedControl";
import { fileExists } from "../../lib/openEpubFile";
import { useNow } from "../../lib/useNow";
import type { BookSummary } from "../library/booksRepo";
import { BookThumb } from "../library/BookThumb";
import { useCollections } from "../library/collections/useCollections";
import { BookDetailDialog } from "../library/detail/BookDetailDialog";
import { confirmStartOver } from "../library/detail/startOver";
import { formatRelative } from "../library/listing";
import type { LibraryApi } from "../library/useLibrary";
import type { SidebarTab } from "../reader/ReaderSidebar";
import { BarChart, type ChartBar } from "./BarChart";
import {
  axisTicks,
  finishesByMonth,
  finishesInYear,
  formatDay,
  formatDuration,
  formatMonth,
  lastDays,
  MONTH_NAMES,
  periodTotals,
  readingStreak,
  secondsByDay,
  type FinishRow,
  type SessionRow,
} from "./stats";
import { listBookTotals, listFinishes, listSessions, type BookReadingTotals } from "./statsRepo";

interface StatsPageProps {
  library: LibraryApi;
  /** Opens the Reader; its back button returns here. */
  onOpenBook(book: BookSummary, options?: { fromStart?: boolean; tab?: SidebarTab }): void;
  /** True while the Reader covers the page: Detail Buku closes; data reloads afterwards. */
  covered: boolean;
  onOpenVocab(bookId: number): void;
  /** A collection chip in Detail Buku: the Library, filtered on it. */
  onShowCollection(collectionId: number): void;
  onOpenLibrary(): void;
}

interface StatsData {
  sessions: SessionRow[];
  finishes: FinishRow[];
  totals: BookReadingTotals[];
}

type BookSort = "recent" | "time";
const SORT_OPTIONS: ReadonlyArray<SegmentOption<BookSort>> = [
  { value: "recent", label: "Terakhir dibaca" },
  { value: "time", label: "Total waktu" },
];

/** Minutes on the daily chart's axis. */
const MINUTE_STEPS = [5, 10, 15, 30, 60, 90, 120, 180, 240, 360, 480, 720];
const COUNT_STEPS = [1, 2, 5, 10, 20, 50, 100];
const count = new Intl.NumberFormat("id");
const hours = new Intl.NumberFormat("id", { maximumFractionDigits: 1 });

/** Statistik (CLAUDE.md "Statistik membaca"): summary, two charts, and reading per book. */
export function StatsPage({ library, onOpenBook, covered, onOpenVocab, onShowCollection, onOpenLibrary }: StatsPageProps) {
  const { books, missing, relocate, setMissing, removeBook, revealFile } = library;
  const now = useNow();
  const [data, setData] = useState<StatsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<BookSort>("recent");
  const [detailId, setDetailId] = useState<number | null>(null);
  const collections = useCollections();
  const [reloadKey, setReloadKey] = useState(0);

  // Loaded on opening, again after reading (the Reader covered the page), and after a removal.
  useEffect(() => {
    if (covered) return;
    let cancelled = false;
    Promise.all([listSessions(), listFinishes(), listBookTotals()])
      .then(([sessions, finishes, totals]) => {
        if (!cancelled) setData({ sessions, finishes, totals });
      })
      .catch((err: unknown) => {
        console.error(err);
        if (!cancelled) setError("Statistik tidak bisa dimuat.");
      });
    return () => {
      cancelled = true;
    };
  }, [covered, reloadKey]);

  useEffect(() => {
    if (covered) setDetailId(null);
  }, [covered]);

  const byDay = useMemo(() => secondsByDay(data?.sessions ?? []), [data]);
  const day = now.toDateString(); // recompute day-based figures when the day changes
  const summary = useMemo(() => periodTotals(byDay, new Date()), [byDay, day]);
  const streak = useMemo(() => readingStreak(byDay, new Date()), [byDay, day]);
  const finishedThisYear = useMemo(() => finishesInYear(data?.finishes ?? [], new Date()), [data, day]);

  const dailyBars = useMemo<ChartBar[]>(() => {
    const days = lastDays(byDay, new Date(), 30);
    return days.map((d, i) => ({
      key: d.date.toISOString(),
      value: d.seconds / 60,
      // Today and every 7 days back.
      axisLabel: (days.length - 1 - i) % 7 === 0 ? `${d.date.getDate()} ${MONTH_NAMES[d.date.getMonth()]}` : "",
      name: i === days.length - 1 ? `Hari ini, ${formatDay(d.date)}` : formatDay(d.date),
      valueText: d.seconds > 0 ? formatDuration(d.seconds) : "Tidak membaca",
    }));
  }, [byDay, day]);
  const dailyTotal = dailyBars.reduce((sum, b) => sum + b.value * 60, 0);
  const dailyTicks = axisTicks(Math.max(...dailyBars.map((b) => b.value), 0), MINUTE_STEPS);

  const monthBars = useMemo<ChartBar[]>(
    () =>
      finishesByMonth(data?.finishes ?? [], new Date(), 12).map((m) => ({
        key: `${m.year}-${m.month}`,
        value: m.count,
        axisLabel: m.month === 0 ? `${MONTH_NAMES[0]} ${String(m.year).slice(2)}` : MONTH_NAMES[m.month],
        name: formatMonth(m.year, m.month),
        valueText: `${count.format(m.count)} buku`,
      })),
    [data, day],
  );
  const monthTotal = monthBars.reduce((sum, b) => sum + b.value, 0);
  const monthTicks = axisTicks(Math.max(...monthBars.map((b) => b.value), 0), COUNT_STEPS);

  const bookRows = useMemo(() => {
    const byId = new Map(books.map((b) => [b.id, b]));
    const rows = (data?.totals ?? []).flatMap((t) => {
      const book = byId.get(t.book_id);
      return book ? [{ book, totals: t }] : [];
    });
    rows.sort((a, b) =>
      sort === "time"
        ? b.totals.seconds - a.totals.seconds
        : b.totals.last_read_at.localeCompare(a.totals.last_read_at),
    );
    return rows;
  }, [books, data, sort]);

  const detailBook = detailId == null ? undefined : books.find((b) => b.id === detailId);
  const openDetail = useCallback(
    (book: BookSummary) => {
      setDetailId(book.id);
      void fileExists(book.file_path).then((ok) => setMissing(book.id, !ok));
    },
    [setMissing],
  );

  if (error) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title="Statistik" />
        <EmptyState title={error} hint="Coba buka halaman ini lagi." />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title="Statistik" />
      </div>
    );
  }
  if (data.sessions.length === 0 && data.finishes.length === 0) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title="Statistik" />
        <EmptyState
          icon={<IconStats width={40} height={40} />}
          title="Statistik muncul setelah kamu mulai membaca"
          hint="Waktu baca dicatat otomatis selama kamu aktif membaca di Reader (jeda dan jendela lain tidak dihitung)."
        >
          <button
            type="button"
            onClick={onOpenLibrary}
            className="rounded-md bg-accent px-4 py-2 text-body font-medium text-on-accent hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Buka Library
          </button>
        </EmptyState>
      </div>
    );
  }

  const year = new Date().getFullYear();
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Statistik" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-5xl flex-col gap-8 px-6 py-6">
          <section aria-labelledby="stats-summary">
            <h2 id="stats-summary" className="sr-only">
              Ringkasan
            </h2>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <Tile label="Hari ini" value={formatDuration(summary.today)} />
              <Tile label="Minggu ini" value={formatDuration(summary.week)} note="Sejak Senin" />
              <Tile label="Bulan ini" value={formatDuration(summary.month)} />
              <Tile
                label="Rentetan"
                value={`${count.format(streak)} hari`}
                note={streak > 0 ? "Membaca berturut-turut" : "Baca hari ini untuk memulai"}
              />
              <Tile label={`Buku selesai ${year}`} value={count.format(finishedThisYear)} />
            </dl>
          </section>

          <section aria-labelledby="stats-daily">
            {dailyTotal > 0 ? (
              <BarChart
                title="Waktu baca per hari"
                titleId="stats-daily"
                subtitle={`30 hari terakhir · ${formatDuration(dailyTotal)}`}
                label={`Waktu baca per hari, 30 hari terakhir, total ${formatDuration(dailyTotal)}`}
                bars={dailyBars}
                ticks={dailyTicks}
                formatTick={(m) => (m === 0 ? "0" : m < 60 ? `${m} m` : `${hours.format(m / 60)} j`)}
                tableHeaders={["Hari", "Waktu baca"]}
              />
            ) : (
              <ChartNote title="Waktu baca per hari" titleId="stats-daily">
                Belum ada waktu baca dalam 30 hari terakhir.
              </ChartNote>
            )}
          </section>

          <section aria-labelledby="stats-finished">
            {monthTotal > 0 ? (
              <BarChart
                title="Buku selesai per bulan"
                titleId="stats-finished"
                subtitle={`12 bulan terakhir · ${count.format(monthTotal)} buku`}
                label={`Buku selesai per bulan, 12 bulan terakhir, total ${count.format(monthTotal)} buku`}
                bars={monthBars}
                ticks={monthTicks}
                formatTick={(n) => count.format(n)}
                tableHeaders={["Bulan", "Buku selesai"]}
                height={160}
              />
            ) : (
              <ChartNote title="Buku selesai per bulan" titleId="stats-finished">
                Belum ada buku yang selesai dibaca dalam 12 bulan terakhir.
              </ChartNote>
            )}
          </section>

          <section aria-labelledby="stats-books" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="stats-books" className="text-heading font-semibold">
                Per buku
              </h2>
              {bookRows.length > 1 && (
                <SegmentedControl<BookSort> label="Urutkan buku" options={SORT_OPTIONS} value={sort} onChange={setSort} />
              )}
            </div>
            {bookRows.length === 0 ? (
              <p className="rounded-md border border-dashed border-line px-4 py-6 text-center text-secondary text-muted">
                Belum ada waktu baca yang tercatat per buku.
              </p>
            ) : (
              <div className="overflow-hidden rounded-md border border-line">
                <div className="grid grid-cols-[minmax(0,1fr)_6rem_4rem_8rem] gap-3 bg-panel px-3 py-2 text-caption text-muted">
                  <span>Buku</span>
                  <span className="text-right">Waktu baca</span>
                  <span className="text-right">Sesi</span>
                  <span className="text-right">Terakhir dibaca</span>
                </div>
                <ul aria-label="Waktu baca per buku">
                  {bookRows.map(({ book, totals }) => (
                    <li key={book.id} className="border-t border-line">
                      <button
                        type="button"
                        onClick={() => openDetail(book)}
                        className="grid w-full grid-cols-[minmax(0,1fr)_6rem_4rem_8rem] items-center gap-3 px-3 py-2 text-left hover:bg-panel focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <BookThumb book={book} width={28} />
                          <span className="min-w-0">
                            <span className="block truncate text-body font-medium">{book.title}</span>
                            {book.author && <span className="block truncate text-caption text-muted">{book.author}</span>}
                          </span>
                        </span>
                        <span className="text-right text-body tabular-nums">{formatDuration(totals.seconds)}</span>
                        <span className="text-right text-body tabular-nums">{count.format(totals.sessions)}</span>
                        <span className="text-right text-caption text-muted tabular-nums">
                          {formatRelative(totals.last_read_at, now)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      </div>

      {detailBook && (
        <BookDetailDialog
          book={detailBook}
          isMissing={missing.has(detailBook.id)}
          onClose={() => setDetailId(null)}
          onRead={onOpenBook}
          onReadFromStart={(book, options) =>
            void confirmStartOver(book, options.confirm).then((ok) => ok && onOpenBook(book, { fromStart: true }))
          }
          onRelocate={(book) => void relocate(book)}
          onReadAt={(book, tab) => onOpenBook(book, { tab })}
          onOpenVocab={(book) => onOpenVocab(book.id)}
          onReveal={revealFile}
          onRemove={(book) =>
            void removeBook(book).then((removed) => {
              if (!removed) return;
              collections.forgetBook(book.id);
              setDetailId(null);
              setReloadKey((k) => k + 1);
            })
          }
          collections={collections.collections}
          collectionIndex={collections.index}
          onToggleCollection={(book, id, member) => collections.setMember(book.id, id, member)}
          onCreateCollection={collections.create}
          onShowCollection={(id) => {
            setDetailId(null);
            onShowCollection(id);
          }}
        />
      )}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-line px-4 py-3">
      <dt className="text-caption text-muted">{label}</dt>
      <dd className="text-display font-semibold">{value}</dd>
      {note && <dd className="text-caption text-muted">{note}</dd>}
    </div>
  );
}

/** A chart's place when it has nothing to show: its heading and one line, no empty axes. */
function ChartNote({ title, titleId, children }: { title: string; titleId: string; children: string }) {
  return (
    <>
      <h2 id={titleId} className="mb-3 text-heading font-semibold">
        {title}
      </h2>
      <p className="rounded-md border border-dashed border-line px-4 py-6 text-center text-secondary text-muted">
        {children}
      </p>
    </>
  );
}
