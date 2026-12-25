import { describe, expect, it } from "vitest";
import {
  axisTicks,
  dayKey,
  finishesByMonth,
  finishesInYear,
  formatDay,
  formatDuration,
  formatEstimate,
  formatMonth,
  lastDays,
  MIN_ALL_SPEED_SECONDS,
  MIN_BOOK_SPEED_SECONDS,
  periodTotals,
  readingSpeed,
  readingStreak,
  secondsByDay,
  secondsLeft,
  type SessionRow,
} from "./stats";

/** A session starting at local time y-m-d h:00. */
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString();
const session = (started_at: string, active_seconds: number, book_id = 1, read_chars = 0): SessionRow => ({
  book_id,
  started_at,
  active_seconds,
  read_chars,
});

// Wednesday 16 December 2026, 15:00 local
const NOW = new Date(2026, 11, 16, 15);

describe("days", () => {
  it("groups sessions by the local day they started", () => {
    const byDay = secondsByDay([
      session(at(2026, 12, 16, 0), 300),
      session(at(2026, 12, 16, 23), 120),
      session(at(2026, 12, 15, 23), 60),
      session("not a date", 999),
      session(at(2026, 12, 14), 0),
    ]);
    expect(byDay.get("2026-12-16")).toBe(420);
    expect(byDay.get("2026-12-15")).toBe(60);
    expect(byDay.has("2026-12-14")).toBe(false);
    expect(dayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
  });

  it("sums today, the week since Monday, and the month", () => {
    const byDay = secondsByDay([
      session(at(2026, 12, 16), 600), // Wed (today)
      session(at(2026, 12, 14), 300), // Mon
      session(at(2026, 12, 13), 200), // Sun: last week
      session(at(2026, 12, 1), 100),
      session(at(2026, 11, 30), 50), // last month
      session(at(2026, 12, 17), 999), // tomorrow (clock skew): not counted
    ]);
    expect(periodTotals(byDay, NOW)).toEqual({ today: 600, week: 900, month: 1200 });
  });

  it("starts the week on Monday, also on a Sunday", () => {
    const sunday = new Date(2026, 11, 20, 10);
    const byDay = secondsByDay([session(at(2026, 12, 14), 300), session(at(2026, 12, 20), 60)]);
    expect(periodTotals(byDay, sunday).week).toBe(360);
  });

  it("lists the last 30 days, oldest first, ending today", () => {
    const days = lastDays(secondsByDay([session(at(2026, 12, 16), 60), session(at(2026, 11, 17), 30)]), NOW);
    expect(days).toHaveLength(30);
    expect(dayKey(days[0].date)).toBe("2026-11-17");
    expect(days[0].seconds).toBe(30);
    expect(dayKey(days[29].date)).toBe("2026-12-16");
    expect(days[29].seconds).toBe(60);
  });
});

describe("readingStreak", () => {
  const days = (...ds: number[]) => secondsByDay(ds.map((d) => session(at(2026, 12, d), 600)));

  it("counts days in a row up to today", () => {
    expect(readingStreak(days(16, 15, 14, 12), NOW)).toBe(3);
  });

  it("doesn't break when today has no reading yet", () => {
    expect(readingStreak(days(15, 14, 13), NOW)).toBe(3);
  });

  it("is 0 when neither today nor yesterday has reading", () => {
    expect(readingStreak(days(14, 13), NOW)).toBe(0);
  });

  it("needs a minute of reading for a day to count", () => {
    const byDay = secondsByDay([session(at(2026, 12, 16), 59), session(at(2026, 12, 15), 60)]);
    expect(readingStreak(byDay, NOW)).toBe(1);
  });

  it("runs across months and years", () => {
    const byDay = secondsByDay([session(at(2027, 1, 1), 60), session(at(2026, 12, 31), 60), session(at(2026, 12, 30), 60)]);
    expect(readingStreak(byDay, new Date(2027, 0, 1, 20))).toBe(3);
  });
});

describe("finishes", () => {
  const finishes = [
    { book_id: 1, finished_at: at(2026, 12, 2) },
    { book_id: 1, finished_at: at(2026, 3, 2) }, // the same book again
    { book_id: 2, finished_at: at(2026, 3, 20) },
    { book_id: 3, finished_at: at(2025, 12, 31) },
    { book_id: 4, finished_at: at(2025, 11, 30) }, // 13 months back
  ];

  it("counts every finish in this year, a book finished twice twice", () => {
    expect(finishesInYear(finishes, NOW)).toBe(3);
  });

  it("counts finishes per month, the last 12 months", () => {
    const months = finishesByMonth(finishes, NOW);
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ year: 2026, month: 0, count: 0 });
    expect(months[2]).toEqual({ year: 2026, month: 2, count: 2 });
    expect(months[11]).toEqual({ year: 2026, month: 11, count: 1 });
    const january = finishesByMonth(finishes, new Date(2026, 0, 10));
    expect(january[0]).toEqual({ year: 2025, month: 1, count: 0 });
    expect(january[10]).toEqual({ year: 2025, month: 11, count: 1 });
  });
});

describe("readingSpeed", () => {
  const book = (minutes: number, chars: number) => ({ speedSeconds: minutes * 60, speedChars: chars });

  it("uses the book's own speed once it has enough reading", () => {
    const speed = readingSpeed(book(MIN_BOOK_SPEED_SECONDS / 60, 120_000), book(600, 1));
    expect(speed).toEqual({ charsPerSecond: 100, source: "book" });
  });

  it("falls back to all books, then to nothing", () => {
    expect(readingSpeed(book(10, 60_000), book(MIN_ALL_SPEED_SECONDS / 60, 360_000))).toEqual({
      charsPerSecond: 200,
      source: "all",
    });
    expect(readingSpeed(null, book(29, 360_000))).toBeNull();
    expect(readingSpeed(book(60, 0), book(60, 0))).toBeNull();
  });

  it("estimates the time left", () => {
    expect(secondsLeft(36_000, { charsPerSecond: 10, source: "book" })).toBe(3600);
    expect(secondsLeft(-5, { charsPerSecond: 10, source: "book" })).toBe(0);
  });
});

describe("formatting", () => {
  it("formats durations", () => {
    expect(formatDuration(0)).toBe("0 m");
    expect(formatDuration(20)).toBe("< 1 m");
    expect(formatDuration(45 * 60)).toBe("45 m");
    expect(formatDuration(3 * 3600 + 20 * 60)).toBe("3 j 20 m");
    expect(formatDuration(2 * 3600)).toBe("2 j");
    expect(formatDuration(59 * 60 + 40)).toBe("1 j");
  });

  it("rounds estimates to what they can tell", () => {
    expect(formatEstimate(30)).toBe("< 1 m");
    expect(formatEstimate(7.4 * 60)).toBe("±7 m");
    expect(formatEstimate(23 * 60)).toBe("±25 m");
    expect(formatEstimate(2 * 3600 + 14 * 60)).toBe("±2 j 10 m");
    expect(formatEstimate(6.6 * 3600)).toBe("±7 j");
    expect(formatEstimate(58 * 60)).toBe("±1 j");
  });

  it("names days and months in Indonesian", () => {
    expect(formatDay(new Date(2026, 11, 14))).toBe("Sen, 14 Des");
    expect(formatMonth(2026, 2)).toBe("Mar 2026");
  });

  it("picks nice axis ticks", () => {
    const minutes = [5, 10, 15, 30, 60, 120, 240];
    expect(axisTicks(0, minutes)).toEqual([0, 5]);
    expect(axisTicks(17, minutes)).toEqual([0, 5, 10, 15, 20]);
    expect(axisTicks(42, minutes)).toEqual([0, 15, 30, 45]);
    expect(axisTicks(95, minutes)).toEqual([0, 30, 60, 90, 120]);
    expect(axisTicks(3, [1, 2, 5, 10])).toEqual([0, 1, 2, 3]);
  });
});
