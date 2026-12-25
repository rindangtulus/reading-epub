/**
 * Reading statistics (CLAUDE.md "Statistik membaca"), pure: callers pass rows and "now".
 * Days are local calendar days; a session counts on the day it started. Weeks start on Monday.
 */

export interface SessionRow {
  book_id: number;
  /** ISO 8601 UTC. */
  started_at: string;
  active_seconds: number;
  read_chars: number;
}

export interface FinishRow {
  book_id: number;
  /** ISO 8601 UTC. */
  finished_at: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar day as "YYYY-MM-DD". */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Midnight (local) of `d`'s day, `offset` days later. */
export function dayStart(d: Date, offset = 0): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);
}

/** Active seconds per local day (dayKey) of the sessions' start. */
export function secondsByDay(sessions: readonly SessionRow[]): Map<string, number> {
  const days = new Map<string, number>();
  for (const s of sessions) {
    const t = new Date(s.started_at);
    if (Number.isNaN(t.getTime()) || !(s.active_seconds > 0)) continue;
    const key = dayKey(t);
    days.set(key, (days.get(key) ?? 0) + s.active_seconds);
  }
  return days;
}

/** Seconds read from day `from` through day `to` (inclusive). */
function sumDays(byDay: ReadonlyMap<string, number>, from: Date, to: Date): number {
  let sum = 0;
  for (let d = dayStart(from); d <= to; d = dayStart(d, 1)) sum += byDay.get(dayKey(d)) ?? 0;
  return sum;
}

export interface PeriodTotals {
  today: number;
  /** Since Monday. */
  week: number;
  /** Since the 1st of the month. */
  month: number;
}

export function periodTotals(byDay: ReadonlyMap<string, number>, now: Date): PeriodTotals {
  const today = dayStart(now);
  const monday = dayStart(today, -((today.getDay() + 6) % 7));
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  return {
    today: byDay.get(dayKey(today)) ?? 0,
    week: sumDays(byDay, monday, today),
    month: sumDays(byDay, first, today),
  };
}

/** A day counts toward the streak with at least this much reading. */
export const STREAK_MIN_SECONDS = 60;

/**
 * Days in a row with reading, up to today. Today without reading (yet) doesn't break it: the
 * streak then runs up to yesterday.
 */
export function readingStreak(byDay: ReadonlyMap<string, number>, now: Date): number {
  const read = (d: Date) => (byDay.get(dayKey(d)) ?? 0) >= STREAK_MIN_SECONDS;
  let day = dayStart(now);
  if (!read(day)) day = dayStart(day, -1);
  let streak = 0;
  while (read(day)) {
    streak++;
    day = dayStart(day, -1);
  }
  return streak;
}

export interface DayTotal {
  date: Date;
  seconds: number;
}

/** The last `n` days, oldest first, ending today. */
export function lastDays(byDay: ReadonlyMap<string, number>, now: Date, n = 30): DayTotal[] {
  const today = dayStart(now);
  return Array.from({ length: n }, (_, i) => {
    const date = dayStart(today, i - n + 1);
    return { date, seconds: byDay.get(dayKey(date)) ?? 0 };
  });
}

export interface MonthTotal {
  year: number;
  /** 0–11 */
  month: number;
  count: number;
}

/** Finishes (book_finishes rows) per local month, the last `n` months, oldest first. */
export function finishesByMonth(finishes: readonly FinishRow[], now: Date, n = 12): MonthTotal[] {
  const months = Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - n + 1 + i, 1);
    return { year: d.getFullYear(), month: d.getMonth(), count: 0 };
  });
  const index = new Map(months.map((m, i) => [m.year * 12 + m.month, i]));
  for (const f of finishes) {
    const t = new Date(f.finished_at);
    if (Number.isNaN(t.getTime())) continue;
    const i = index.get(t.getFullYear() * 12 + t.getMonth());
    if (i !== undefined) months[i].count++;
  }
  return months;
}

/** Finishes in `now`'s (local) year; a book finished twice counts twice. */
export function finishesInYear(finishes: readonly FinishRow[], now: Date): number {
  const year = now.getFullYear();
  return finishes.filter((f) => new Date(f.finished_at).getFullYear() === year).length;
}

// ---------------------------------------------------------------------------------------------
// Reading speed and time left

/** Sums over sessions, for one book or all books (readingTotals in statsRepo). */
export interface SpeedData {
  /** Active seconds of the sessions that read something (read_chars > 0). */
  speedSeconds: number;
  /** Bytes read in those sessions. */
  speedChars: number;
}

/** The book's own speed once it has this much reading behind it. */
export const MIN_BOOK_SPEED_SECONDS = 20 * 60;
/** Otherwise the speed over all books, once there is this much. */
export const MIN_ALL_SPEED_SECONDS = 30 * 60;

export interface ReadingSpeed {
  charsPerSecond: number;
  /** "book": this book's own sessions; "all": all books (the book has too little yet). */
  source: "book" | "all";
}

export function readingSpeed(book: SpeedData | null | undefined, all: SpeedData | null | undefined): ReadingSpeed | null {
  const rate = (d: SpeedData) => d.speedChars / d.speedSeconds;
  if (book && book.speedSeconds >= MIN_BOOK_SPEED_SECONDS && book.speedChars > 0) {
    return { charsPerSecond: rate(book), source: "book" };
  }
  if (all && all.speedSeconds >= MIN_ALL_SPEED_SECONDS && all.speedChars > 0) {
    return { charsPerSecond: rate(all), source: "all" };
  }
  return null;
}

/** Seconds to read `chars` more at `speed`. */
export function secondsLeft(chars: number, speed: ReadingSpeed): number {
  return Math.max(0, chars) / speed.charsPerSecond;
}

// ---------------------------------------------------------------------------------------------
// Formatting

/** "3 j 20 m", "45 m", "< 1 m" (under a minute, but some), "0 m". */
export function formatDuration(seconds: number): string {
  if (!(seconds > 0)) return "0 m";
  if (seconds < 60) return "< 1 m";
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} m`;
  return m === 0 ? `${h} j` : `${h} j ${m} m`;
}

/**
 * An estimate, rounded to what it can tell: under 10 minutes to the minute, under an hour to 5
 * minutes, under 5 hours to 10 minutes, beyond that to the hour. "±2 j 10 m", "< 1 m".
 */
export function formatEstimate(seconds: number): string {
  if (seconds < 60) return "< 1 m";
  const minutes = seconds / 60;
  const step = minutes < 10 ? 1 : minutes < 60 ? 5 : minutes < 300 ? 10 : 60;
  const rounded = Math.max(step, Math.round(minutes / step) * step);
  return `±${formatDuration(rounded * 60)}`;
}

export const DAY_NAMES = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"] as const;
export const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"] as const;

/** "Sen, 14 Des" */
export function formatDay(d: Date): string {
  return `${DAY_NAMES[d.getDay()]}, ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`;
}

/** "Mar 2026" */
export function formatMonth(year: number, month: number): string {
  return `${MONTH_NAMES[month]} ${year}`;
}

/**
 * Gridline values for a bar chart's value axis: 0, step, 2·step… up to at least `max`, at most
 * `maxTicks` steps, with the step taken from `steps` (ascending, "nice" values in the axis unit).
 */
export function axisTicks(max: number, steps: readonly number[], maxTicks = 4): number[] {
  const top = Math.max(max, steps[0]);
  const step = steps.find((s) => Math.ceil(top / s) <= maxTicks) ?? steps[steps.length - 1];
  const count = Math.max(1, Math.ceil(top / step));
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}
