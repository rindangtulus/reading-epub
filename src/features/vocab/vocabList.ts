import { foldForSearch } from "../library/listing";
import { RELATION_LABELS, type BaseRelation } from "./dictionary/baseForm";
import { slotsFor } from "./dictionary/sources";
import type { DefinitionsPayload, DictPayload, DictSource, MeaningLanguages } from "./dictionary/types";
import type { VocabStatus, VocabWord } from "./vocabRepo";

/** A saved word as the Vocab page lists it: the books it came from and its cached meanings. */
export interface VocabEntry {
  word: VocabWord;
  /** The books it was saved from, the first one first. */
  books: ReadonlyArray<{ id: number; title: string }>;
  /** Found meanings, by `${source}|${target language}`. */
  meanings: ReadonlyMap<string, DictPayload>;
  /**
   * The English definitions only point to another word ("simple past of go"): that word, and
   * its definitions when they are in the cache (CLAUDE.md "Bentuk turunan kata").
   */
  base?: VocabBase;
}

export interface VocabBase {
  word: string;
  relation: BaseRelation;
  payload: DefinitionsPayload | null;
}

export const meaningKey = (source: DictSource, target: string) => `${source}|${target}`;

/** The first definition of each part of speech, as one line ("noun: …; verb: …"). */
export function definitionsLine(p: DefinitionsPayload, max = Infinity): string {
  return p.meanings
    .filter((m) => m.definitions[0])
    .slice(0, max)
    .map((m) => (m.partOfSpeech ? `${m.partOfSpeech}: ${m.definitions[0].definition}` : m.definitions[0].definition))
    .join("; ");
}

/**
 * The English meaning of an inflected form: "bentuk lampau dari go — verb: To move…" (the base
 * word's definitions, `max` parts of speech), or just the pointer when they are not cached.
 */
export function baseLine(base: VocabBase, max = Infinity): string {
  const head = `${RELATION_LABELS[base.relation]} ${base.word}`;
  const defs = base.payload ? definitionsLine(base.payload, max) : "";
  return defs ? `${head} — ${defs}` : head;
}

const payloadText = (p: DictPayload, base?: VocabBase) =>
  p.kind === "translation" ? p.text : base ? baseLine(base, 1) : definitionsLine(p, 1);

/**
 * The meaning shown in the list: the meanings "Bahasa arti" asks for, in its order (ID, then EN),
 * else any other cached one, else "Catatanku"; null when there is none ("Belum ada arti").
 */
export function shortMeaning(entry: VocabEntry, languages: MeaningLanguages): string | null {
  const wanted = slotsFor(entry.word.lang, languages).map((s) => meaningKey(s.source, s.to));
  for (const key of wanted) {
    const p = entry.meanings.get(key);
    if (p) return payloadText(p, entry.base);
  }
  for (const p of entry.meanings.values()) return payloadText(p, entry.base);
  return entry.word.user_note?.trim() || null;
}

export type VocabSort = "newest" | "az";
export type StatusFilter = VocabStatus | "all";

export interface VocabFilter {
  query: string;
  bookId: number | null;
  status: StatusFilter;
  /** Only the words without any meaning ("Belum ada arti"). */
  noMeaning: boolean;
}

export const NO_FILTER: VocabFilter = { query: "", bookId: null, status: "all", noMeaning: false };

/** Words matching the filter: every query word in the word, "Catatanku" or the meaning shown. */
export function filterVocab(entries: readonly VocabEntry[], f: VocabFilter, languages: MeaningLanguages): VocabEntry[] {
  const words = foldForSearch(f.query).split(/\s+/u).filter(Boolean);
  return entries.filter((e) => {
    if (f.status !== "all" && e.word.status !== f.status) return false;
    if (f.bookId !== null && !e.books.some((b) => b.id === f.bookId)) return false;
    const meaning = shortMeaning(e, languages);
    if (f.noMeaning && meaning !== null) return false;
    if (!words.length) return true;
    const hay = foldForSearch(`${e.word.word} ${e.word.user_note ?? ""} ${meaning ?? ""}`);
    return words.every((w) => hay.includes(w));
  });
}

const collator = new Intl.Collator("id", { sensitivity: "base", numeric: true });

/** Newest first (when saved), or A–Z. */
export function sortVocab(entries: readonly VocabEntry[], sort: VocabSort): VocabEntry[] {
  const out = entries.slice();
  if (sort === "az") out.sort((a, b) => collator.compare(a.word.word, b.word.word) || a.word.id - b.word.id);
  else out.sort((a, b) => b.word.created_at.localeCompare(a.word.created_at) || b.word.id - a.word.id);
  return out;
}

/** The next status of the list's one-click button: Baru → Sedang dipelajari → Hafal → Baru. */
export function nextStatus(s: VocabStatus): VocabStatus {
  return s === "new" ? "learning" : s === "learning" ? "known" : "new";
}

/** "Judul" or "Judul +2 buku". */
export function booksLabel(books: VocabEntry["books"]): string {
  if (!books.length) return "";
  return books.length === 1 ? books[0].title : `${books[0].title} +${books.length - 1} buku`;
}
