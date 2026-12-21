import { invoke } from "@tauri-apps/api/core";
import { listSavedWordMeanings } from "./dictionary/dictionaryCache";
import type { DictPayload } from "./dictionary/types";
import { buildVocabCsv, csvFileName } from "./vocabCsv";
import { meaningKey, type VocabEntry } from "./vocabList";
import { listAllVocab, listWordBooks, listWordSentences } from "./vocabRepo";

/** Every saved word with its books and cached meanings (three queries, joined here). */
export async function loadVocabEntries(): Promise<VocabEntry[]> {
  const [words, books, meanings] = await Promise.all([listAllVocab(), listWordBooks(), listSavedWordMeanings()]);
  const booksOf = new Map<number, Array<{ id: number; title: string }>>();
  for (const b of books) {
    const list = booksOf.get(b.vocab_id) ?? [];
    list.push({ id: b.book_id, title: b.title });
    booksOf.set(b.vocab_id, list);
  }
  const meaningsOf = new Map<string, Map<string, DictPayload>>();
  for (const m of meanings) {
    const key = `${m.word}\u0000${m.lang}`;
    const map = meaningsOf.get(key) ?? new Map<string, DictPayload>();
    map.set(meaningKey(m.source, m.target_lang), m.payload);
    meaningsOf.set(key, map);
  }
  return words.map((word) => ({
    word,
    books: booksOf.get(word.id) ?? [],
    meanings: meaningsOf.get(`${word.word}\u0000${word.lang}`) ?? new Map(),
  }));
}

/**
 * "Ekspor CSV": asks where to save (the Rust side opens the Save dialog and adds the BOM) and
 * writes these words; the path, or null when cancelled.
 */
export async function exportVocabCsv(entries: readonly VocabEntry[], label: string): Promise<string | null> {
  const ids = new Set(entries.map((e) => e.word.id));
  const sentences = new Map<number, string[]>();
  for (const s of await listWordSentences()) {
    if (!ids.has(s.vocab_id)) continue;
    const list = sentences.get(s.vocab_id) ?? [];
    list.push(s.sentence);
    sentences.set(s.vocab_id, list);
  }
  const csv = buildVocabCsv(entries, sentences);
  return invoke<string | null>("export_csv", { defaultName: csvFileName(label), content: csv });
}
