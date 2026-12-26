import { englishDefinitions, meaningKey, type VocabEntry } from "./vocabList";
import { VOCAB_STATUS_LABELS } from "./vocabRepo";

/**
 * Vocab as CSV for Anki and other flashcards (CLAUDE.md "Halaman Vocab"): one row per word.
 * RFC 4180 (CRLF, quoted when needed); the Rust side adds the UTF-8 BOM for Excel.
 */
export const CSV_HEADER = ["Kata", "Arti ID", "Arti EN", "Catatanku", "Konteks", "Buku", "Status"] as const;

/**
 * Dialogue ("- Ayo pergi!", "- Ia berbisik (pelan)"): a dash, spaces, then a word, with nothing
 * a spreadsheet needs to run something: no "|" (DDE, `-cmd|' /C calc'!A0`) and no function call
 * (a name right before "(", `- HYPERLINK(…)`).
 */
const isDialogue = (cell: string) =>
  /^- +\p{L}/u.test(cell) && !cell.includes("|") && !/[\p{L}\p{N}_.]\(/u.test(cell);

/**
 * A cell a spreadsheet could run as a formula gets a leading apostrophe: one starting with "=",
 * "+", "@", a tab or CR, and every one starting with "-" except dialogue (isDialogue), which
 * stays exactly as written.
 */
export function guardFormula(cell: string): string {
  const risky = /^[=+@\t\r]/u.test(cell) || (cell.startsWith("-") && !isDialogue(cell));
  return risky ? `'${cell}` : cell;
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
    const enTranslation = e.meanings.get(meaningKey("mymemory", "en"));
    // An inflected form: its base word's definitions when they stand for its own ("Bentuk turunan kata").
    const en = englishDefinitions(e) ?? (enTranslation?.kind === "translation" ? enTranslation.text : "");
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
