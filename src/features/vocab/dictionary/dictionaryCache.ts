import { getDb } from "../../../lib/db";
import type { DictPayload, DictSource } from "./types";

/** A "not found" is asked again after this long (CLAUDE.md: 7 days). */
export const NOT_FOUND_RETRY_MS = 7 * 24 * 60 * 60 * 1000;

/** Version of the payload shape; rows of another version are looked up again. */
export const PAYLOAD_VERSION = 1;

export interface CacheKey {
  word: string;
  lang: string;
  target_lang: string;
  source: DictSource;
}

export type CachedResult =
  | { status: "found"; payload: DictPayload; fetchedAt: number }
  | { status: "not_found"; fetchedAt: number };

interface Row {
  status: string;
  payload_json: string | null;
  fetched_at: string;
}

/** A row as a result; null when it is unreadable or of another payload version. */
export function rowToResult(row: Row): CachedResult | null {
  const fetchedAt = Date.parse(row.fetched_at);
  if (!Number.isFinite(fetchedAt)) return null;
  if (row.status === "not_found") return { status: "not_found", fetchedAt };
  if (row.status !== "found" || !row.payload_json) return null;
  try {
    const parsed = JSON.parse(row.payload_json) as { v?: number; payload?: DictPayload };
    return parsed.v === PAYLOAD_VERSION && parsed.payload ? { status: "found", payload: parsed.payload, fetchedAt } : null;
  } catch {
    return null;
  }
}

/** Whether a cached result is still good: found ones always, "not found" for 7 days. */
export function isFresh(result: CachedResult, now: number): boolean {
  return result.status === "found" || now - result.fetchedAt < NOT_FOUND_RETRY_MS;
}

type CacheListener = (key: CacheKey) => void;
const listeners = new Set<CacheListener>();

/** Called after every write to the cache (meanings fetched anywhere show everywhere). */
export function onCacheWritten(listener: CacheListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function getCached(key: CacheKey): Promise<CachedResult | null> {
  const db = await getDb();
  const rows = await db.select<Row[]>(
    `SELECT status, payload_json, fetched_at FROM dictionary_cache
     WHERE word = $1 AND lang = $2 AND target_lang = $3 AND source = $4`,
    [key.word, key.lang, key.target_lang, key.source],
  );
  return rows[0] ? rowToResult(rows[0]) : null;
}

export async function putCached(
  key: CacheKey,
  result: { status: "found"; payload: DictPayload } | { status: "not_found" },
): Promise<void> {
  const db = await getDb();
  const json = result.status === "found" ? JSON.stringify({ v: PAYLOAD_VERSION, payload: result.payload }) : null;
  await db.execute(
    `INSERT INTO dictionary_cache (word, lang, target_lang, source, status, payload_json)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (word, lang, target_lang, source) DO UPDATE SET
       status = excluded.status,
       payload_json = excluded.payload_json,
       fetched_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    [key.word, key.lang, key.target_lang, key.source, result.status, json],
  );
  for (const fn of listeners) fn(key);
}

/** At most this many words in one `IN (…)`. */
const IN_CHUNK = 400;

/**
 * The cached results of these words for one language pair and source (the base words of
 * inflected forms, which are not saved words themselves), by word. Unreadable rows are left out.
 */
export async function getCachedMany(
  words: readonly string[],
  pair: Omit<CacheKey, "word">,
): Promise<Map<string, CachedResult>> {
  const out = new Map<string, CachedResult>();
  const unique = [...new Set(words)];
  if (!unique.length) return out;
  const db = await getDb();
  for (let i = 0; i < unique.length; i += IN_CHUNK) {
    const chunk = unique.slice(i, i + IN_CHUNK);
    const marks = chunk.map((_, j) => `$${j + 4}`).join(", ");
    const rows = await db.select<Array<Row & { word: string }>>(
      `SELECT word, status, payload_json, fetched_at FROM dictionary_cache
       WHERE lang = $1 AND target_lang = $2 AND source = $3 AND word IN (${marks})`,
      [pair.lang, pair.target_lang, pair.source, ...chunk],
    );
    for (const r of rows) {
      const result = rowToResult(r);
      if (result) out.set(r.word, result);
    }
  }
  return out;
}

/** A found meaning of a saved word: its language pair, source and payload. */
export interface SavedWordMeaning {
  word: string;
  lang: string;
  target_lang: string;
  source: DictSource;
  payload: DictPayload;
}

/**
 * Found meanings of the saved words (matched by word + language), for the Vocab page and the
 * CSV export. Unreadable rows are left out.
 */
export async function listSavedWordMeanings(): Promise<SavedWordMeaning[]> {
  const db = await getDb();
  const rows = await db.select<Array<Row & { word: string; lang: string; target_lang: string; source: DictSource }>>(
    `SELECT d.word, d.lang, d.target_lang, d.source, d.status, d.payload_json, d.fetched_at
     FROM dictionary_cache d JOIN vocab v ON v.word = d.word AND v.lang = d.lang
     WHERE d.status = 'found'`,
  );
  const out: SavedWordMeaning[] = [];
  for (const r of rows) {
    const result = rowToResult(r);
    if (result?.status === "found") out.push({ word: r.word, lang: r.lang, target_lang: r.target_lang, source: r.source, payload: result.payload });
  }
  return out;
}

/**
 * Saved words' meanings still to look up ("Ambil arti otomatis"): rows of the cache for the
 * saved words, found or not, with when they were fetched.
 */
export async function listSavedWordCache(): Promise<Array<{ word: string; lang: string; target_lang: string; source: DictSource; status: string; fetched_at: string }>> {
  const db = await getDb();
  return db.select(
    `SELECT d.word, d.lang, d.target_lang, d.source, d.status, d.fetched_at
     FROM dictionary_cache d JOIN vocab v ON v.word = d.word AND v.lang = d.lang`,
  );
}
