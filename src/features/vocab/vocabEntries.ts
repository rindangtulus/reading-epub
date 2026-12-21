import { invoke } from "@tauri-apps/api/core";
import { resolveBase, type ResolvedBase } from "./dictionary/baseForm";
import { getCachedMany, listSavedWordMeanings } from "./dictionary/dictionaryCache";
import type { DictPayload } from "./dictionary/types";
import { buildVocabCsv, csvFileName } from "./vocabCsv";
import { meaningKey, type VocabBase, type VocabEntry } from "./vocabList";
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
  const entries: VocabEntry[] = words.map((word) => ({
    word,
    books: booksOf.get(word.id) ?? [],
    meanings: meaningsOf.get(`${word.word}\u0000${word.lang}`) ?? new Map(),
  }));

  // Inflected forms: their base words, and (when those stand for the word's own) the base
  // words' definitions from the cache only (one query). No English definitions cached counts as
  // none: an irregular form then shows its base word's.
  const forms = new Map<VocabEntry, ResolvedBase>();
  for (const e of entries) {
    if (e.word.lang !== "en") continue;
    const en = e.meanings.get(meaningKey("dictionaryapi", "en"));
    const form = resolveBase(e.word.word, en ? { status: "found", payload: en } : { status: "not_found" });
    if (form) forms.set(e, form);
  }
  if (!forms.size) return entries;
  const cached = await getCachedMany(
    [...forms.values()].filter((f) => f.mode === "replace").map((f) => f.base),
    { lang: "en", target_lang: "en", source: "dictionaryapi" },
  );
  return entries.map((e) => {
    const form = forms.get(e);
    if (!form) return e;
    const hit = cached.get(form.base);
    const base: VocabBase = {
      word: form.base,
      relation: form.relation,
      mode: form.mode,
      payload: form.mode === "replace" && hit?.status === "found" && hit.payload.kind === "definitions" ? hit.payload : null,
    };
    return { ...e, base };
  });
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
