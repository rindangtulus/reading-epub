import { getDb } from "../../lib/db";
import type { FinishRow, SessionRow, SpeedData } from "./stats";

/** Reading per book (CLAUDE.md "Statistik membaca"). */
export interface BookReadingTotals extends SpeedData {
  book_id: number;
  /** Active seconds, all sessions. */
  seconds: number;
  sessions: number;
  /** ISO 8601 UTC end of the last session. */
  last_read_at: string;
}

const TOTALS_SQL = `SELECT book_id,
  SUM(active_seconds) AS seconds,
  COUNT(*) AS sessions,
  MAX(ended_at) AS last_read_at,
  COALESCE(SUM(CASE WHEN read_chars > 0 THEN active_seconds END), 0) AS speedSeconds,
  COALESCE(SUM(read_chars), 0) AS speedChars
FROM reading_sessions WHERE active_seconds > 0`;

/** Totals per book that has sessions. */
export async function listBookTotals(): Promise<BookReadingTotals[]> {
  const db = await getDb();
  return db.select<BookReadingTotals[]>(`${TOTALS_SQL} GROUP BY book_id`);
}

/** One book's totals (null without sessions), and the speed data over all books. */
export async function bookTotalsAndSpeed(bookId: number): Promise<{ book: BookReadingTotals | null; all: SpeedData }> {
  const db = await getDb();
  const [book, all] = await Promise.all([
    db.select<BookReadingTotals[]>(`${TOTALS_SQL} AND book_id = $1 GROUP BY book_id`, [bookId]),
    db.select<SpeedData[]>(
      `SELECT COALESCE(SUM(CASE WHEN read_chars > 0 THEN active_seconds END), 0) AS speedSeconds,
              COALESCE(SUM(read_chars), 0) AS speedChars
       FROM reading_sessions`,
    ),
  ]);
  return { book: book[0] ?? null, all: all[0] ?? { speedSeconds: 0, speedChars: 0 } };
}

export async function listSessions(): Promise<SessionRow[]> {
  const db = await getDb();
  return db.select<SessionRow[]>(
    "SELECT book_id, started_at, active_seconds, read_chars FROM reading_sessions WHERE active_seconds > 0",
  );
}

export async function listFinishes(): Promise<FinishRow[]> {
  const db = await getDb();
  return db.select<FinishRow[]>("SELECT book_id, finished_at FROM book_finishes");
}
