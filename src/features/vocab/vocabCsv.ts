import { baseLine, definitionsLine, meaningKey, type VocabEntry } from "./vocabList";
import { VOCAB_STATUS_LABELS } from "./vocabRepo";

/**
 * Vocab as CSV for Anki and other flashcards (CLAUDE.md "Halaman Vocab"): one row per word.
 * RFC 4180 (CRLF, quoted when needed); the Rust side adds the UTF-8 BOM for Excel.
 */
export const CSV_HEADER = ["Kata", "Arti ID", "Arti EN", "Catatanku", "Konteks", "Buku", "Status"] as const;

/**
 * A cell a spreadsheet would run as a formula ("=1+1", "+…", "@…", "-1+2") gets a leading
 * apostrophe. A dash before a space or a letter (dialogue: "- Ayo pergi") is left alone.
 */
export function guardFormula(cell: string): string {
  return /^[=+@\t\r]/u.test(cell) || /^-(?![\s\p{L}])/u.test(cell) ? `'${cell}` : cell;
}

export function csvCell(value: string): string {
  const cell = guardFormula(value);
  return /[",\r\n]|^\s|\s$/u.test(cell) ? `"${cell.replace(/"/gu, '""')}"` : cell;
}

export function toCsv(rows: ReadonlyArray<readonly string[]>): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const lines = (text: string) => text.replace(/\r\n?/gu, "\n");

/** The CSV of these words; `sentences` are each word's contexts (by word id). */
export function buildVocabCsv(entries: readonly VocabEntry[], sentences: ReadonlyMap<number, readonly string[]>): string {
  const rows: string[][] = [CSV_HEADER.slice()];
  for (const e of entries) {
    const w = e.word;
    const id = e.meanings.get(meaningKey("mymemory", "id"));
    const enDefinitions = e.meanings.get(meaningKey("dictionaryapi", "en"));
    const enTranslation = e.meanings.get(meaningKey("mymemory", "en"));
    // An inflected form: its base word's definitions, when they are cached ("Bentuk turunan kata").
    const en =
      enDefinitions?.kind === "definitions"
        ? e.base?.payload
          ? baseLine(e.base)
          : definitionsLine(enDefinitions)
        : enTranslation?.kind === "translation"
          ? enTranslation.text
          : "";
    rows.push([
      w.word,
      id?.kind === "translation" && w.lang !== "id" ? id.text : "",
      en,
      lines(w.user_note?.trim() ?? ""),
      (sentences.get(w.id) ?? []).map((s) => s.trim()).join("\n"),
      e.books.map((b) => b.title).join("; "),
      VOCAB_STATUS_LABELS[w.status],
    ]);
  }
  return toCsv(rows);
}

/** "Vocab - Semua kata.csv", "Vocab - <judul buku>.csv", … */
export function csvFileName(label: string): string {
  return `Vocab - ${label}.csv`;
}
