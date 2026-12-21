import { useSetting } from "../../lib/settings";
import type { MeaningLanguages } from "./dictionary/types";

/** Setting "Garis bawah kata Vocab di halaman buku" (CLAUDE.md "Pengaturan Aplikasi"). */
export const VOCAB_UNDERLINE_KEY = "vocab.underline";
/** Setting "Arti saat menyeleksi kata". */
export const MEANING_ON_SELECT_KEY = "vocab.meaningOnSelect";
/** Setting "Ambil arti otomatis saat online". */
export const AUTO_FETCH_KEY = "vocab.autoFetch";
/** Setting "Bahasa arti". */
export const MEANING_LANGUAGES_KEY = "vocab.meaningLanguages";

const isBoolean = (v: unknown): v is boolean => typeof v === "boolean";
export const isMeaningLanguages = (v: unknown): v is MeaningLanguages => v === "both" || v === "id" || v === "en";

export const MEANING_LANGUAGE_OPTIONS: ReadonlyArray<{ value: MeaningLanguages; label: string; title: string }> = [
  { value: "both", label: "ID + EN", title: "Indonesia + Inggris" },
  { value: "id", label: "ID saja", title: "Indonesia saja" },
  { value: "en", label: "EN saja", title: "Inggris saja" },
];

/** Whether saved words are underlined on the book's pages (default on). */
export function useVocabUnderline() {
  return useSetting(VOCAB_UNDERLINE_KEY, true, isBoolean);
}

/** Whether selecting 1–4 words shows their meaning in the popup (default on). */
export function useMeaningOnSelect() {
  return useSetting(MEANING_ON_SELECT_KEY, true, isBoolean);
}

/** Which meanings are shown: Indonesian and English (default), or one of them. */
export function useMeaningLanguages() {
  return useSetting<MeaningLanguages>(MEANING_LANGUAGES_KEY, "both", isMeaningLanguages);
}

/** Whether saved words without a meaning get one by themselves when online (default off). */
export function useAutoFetchSetting() {
  return useSetting(AUTO_FETCH_KEY, false, isBoolean);
}
