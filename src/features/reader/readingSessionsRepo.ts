import { getDb } from "../../lib/db";
import type { SessionSnapshot } from "./readingSession";

/** Rows of `reading_sessions` (src-tauri/migrations/0009_reading_sessions.sql). */

const iso = (ms: number) => new Date(ms).toISOString();
const seconds = (ms: number) => Math.round(ms / 1000);

export async function insertSession(bookId: number, s: SessionSnapshot): Promise<number> {
  const db = await getDb();
  const result = await db.execute(
    "INSERT INTO reading_sessions (book_id, started_at, ended_at, active_seconds) VALUES ($1, $2, $3, $4)",
    [bookId, iso(s.startedAt), iso(s.endedAt), seconds(s.activeMs)],
  );
  if (result.lastInsertId == null) throw new Error("Sesi membaca tidak tersimpan.");
  return result.lastInsertId;
}

export async function updateSession(id: number, s: SessionSnapshot): Promise<void> {
  const db = await getDb();
  await db.execute("UPDATE reading_sessions SET ended_at = $2, active_seconds = $3 WHERE id = $1", [
    id,
    iso(s.endedAt),
    seconds(s.activeMs),
  ]);
}
