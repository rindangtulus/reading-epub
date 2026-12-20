import { useSetting } from "../../lib/settings";

/** Setting "Garis bawah kata Vocab di halaman buku" (CLAUDE.md "Pengaturan Aplikasi"). */
export const VOCAB_UNDERLINE_KEY = "vocab.underline";

const isBoolean = (v: unknown): v is boolean => typeof v === "boolean";

/** Whether saved words are underlined on the book's pages (default on). */
export function useVocabUnderline() {
  return useSetting(VOCAB_UNDERLINE_KEY, true, isBoolean);
}
