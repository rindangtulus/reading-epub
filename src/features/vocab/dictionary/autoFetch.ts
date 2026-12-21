import { resolveBase } from "./baseForm";
import { isFresh, type CachedResult } from "./dictionaryCache";
import type { SlotState } from "./lookup";
import { MIN_GAP_MS } from "./rateLimit";
import { slotsFor } from "./sources";
import { LookupError, type DictPayload, type DictSource, type LookupSlot, type MeaningLanguages } from "./types";

/**
 * "Ambil arti otomatis saat online" (CLAUDE.md "Mencari arti"): the meanings of saved words that
 * have none from a dictionary yet are fetched one at a time, at most one request a second in
 * all. It stops when the app goes offline, skips MyMemory once its daily quota is used up, and
 * doesn't retry in the same session what failed.
 */
export interface AutoFetchTask {
  word: string;
  slot: LookupSlot;
}

export const taskKey = (t: AutoFetchTask) => `${t.word}\u0000${t.slot.from}\u0000${t.slot.to}\u0000${t.slot.source}`;

interface SavedWord {
  word: string;
  lang: string;
  created_at: string;
}

interface CacheRow {
  word: string;
  lang: string;
  target_lang: string;
  source: DictSource;
  status: string;
  fetched_at: string;
}

/**
 * What is left to fetch: for each saved word (newest first) with no meaning found yet among the
 * meanings "Bahasa arti" asks for, those not in the cache or whose "not found" is older than 7
 * days.
 */
export function pendingTasks(
  words: readonly SavedWord[],
  cache: readonly CacheRow[],
  languages: MeaningLanguages,
  now: number,
): AutoFetchTask[] {
  const cached = new Map<string, CacheRow>();
  for (const r of cache) cached.set(`${r.word}\u0000${r.lang}\u0000${r.target_lang}\u0000${r.source}`, r);
  const tasks: AutoFetchTask[] = [];
  const newest = [...words].sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const w of newest) {
    const slots = slotsFor(w.lang, languages);
    const rows = slots.map((slot) => cached.get(taskKey({ word: w.word, slot })));
    if (rows.some((r) => r?.status === "found")) continue;
    slots.forEach((slot, i) => {
      const r = rows[i];
      const fresh = r && isFresh({ status: "not_found", fetchedAt: Date.parse(r.fetched_at) }, now);
      if (!fresh) tasks.push({ word: w.word, slot });
    });
  }
  return tasks;
}

/** What the English dictionary said of a saved English word. */
export interface EnglishAnswer {
  word: string;
  english: { status: "found"; payload: DictPayload } | { status: "not_found" };
}

/**
 * The base words still to fetch (CLAUDE.md "Bentuk turunan kata"): of the saved English words
 * whose definitions only point to another word, or irregular forms the dictionary doesn't know,
 * the base word's definitions when they are not in the cache (or a "not found" older than 7
 * days). Not for irregular forms with definitions of their own (only a note). One level only,
 * each base word once.
 */
export function baseTasks(
  english: readonly EnglishAnswer[],
  cachedBases: ReadonlyMap<string, CachedResult>,
  languages: MeaningLanguages,
  now: number,
): AutoFetchTask[] {
  const slot = slotsFor("en", languages).find((s) => s.source === "dictionaryapi");
  if (!slot) return [];
  const tasks: AutoFetchTask[] = [];
  const seen = new Set<string>();
  for (const e of english) {
    const form = resolveBase(e.word, e.english);
    if (form?.mode !== "replace") continue;
    const base = form.base;
    if (seen.has(base)) continue;
    seen.add(base);
    const hit = cachedBases.get(base);
    if (!hit || !isFresh(hit, now)) tasks.push({ word: base, slot });
  }
  return tasks;
}

/** Tasks without the ones already listed (a base word may be a saved word too). */
export function uniqueTasks(tasks: readonly AutoFetchTask[]): AutoFetchTask[] {
  const seen = new Set<string>();
  return tasks.filter((t) => {
    const key = taskKey(t);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export interface AutoFetchDeps {
  tasks(): Promise<AutoFetchTask[]>;
  fetchSlot(word: string, slot: LookupSlot, signal: AbortSignal): Promise<SlotState>;
  isOnline(): boolean;
  quotaExhausted(source: DictSource): boolean;
  wait(ms: number, signal: AbortSignal): Promise<void>;
}

export type AutoFetchEnd = "done" | "offline" | "aborted";

/** One pass over what is left; `failed` (kept by the caller for the session) is skipped and grows. */
export async function runAutoFetch(
  deps: AutoFetchDeps,
  signal: AbortSignal,
  failed: Set<string>,
): Promise<{ end: AutoFetchEnd; requests: number }> {
  let requests = 0;
  try {
    for (const task of await deps.tasks()) {
      if (signal.aborted) return { end: "aborted", requests };
      if (!deps.isOnline()) return { end: "offline", requests };
      const key = taskKey(task);
      if (failed.has(key) || deps.quotaExhausted(task.slot.source)) continue;
      // At most one request a second, all dictionaries together.
      if (requests > 0) await deps.wait(MIN_GAP_MS, signal);
      requests++;
      const result = await deps.fetchSlot(task.word, task.slot, signal);
      if (result.status === "offline") return { end: "offline", requests };
      if (result.status === "error") failed.add(key);
    }
    return { end: signal.aborted ? "aborted" : "done", requests };
  } catch (err) {
    if (signal.aborted || (err instanceof LookupError && err.kind === "aborted")) return { end: "aborted", requests };
    throw err;
  }
}
