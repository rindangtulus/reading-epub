import type { LookupSlot, MeaningLanguages } from "./types";

/**
 * The meanings looked up for a word of language `lang` (CLAUDE.md "Vocab"):
 * - English: ID = MyMemory en→id, EN = Free Dictionary definitions.
 * - Indonesian: no ID (same language); EN = MyMemory id→en (and KBBI in the browser).
 * - Other languages: ID = MyMemory xx→id, EN = MyMemory xx→en.
 * - Unknown language ("und"): nothing.
 * Then only those the setting "Bahasa arti" asks for.
 */
export function slotsFor(lang: string, languages: MeaningLanguages): LookupSlot[] {
  let slots: LookupSlot[];
  if (lang === "und" || !lang) slots = [];
  else if (lang === "en")
    slots = [
      { label: "ID", source: "mymemory", from: "en", to: "id" },
      { label: "EN", source: "dictionaryapi", from: "en", to: "en" },
    ];
  else if (lang === "id") slots = [{ label: "EN", source: "mymemory", from: "id", to: "en" }];
  else
    slots = [
      { label: "ID", source: "mymemory", from: lang, to: "id" },
      { label: "EN", source: "mymemory", from: lang, to: "en" },
    ];
  return slots.filter((s) => languages === "both" || s.label.toLowerCase() === languages);
}

/**
 * The web dictionary for a word ("Buka di browser", through tauri-plugin-opener; only these
 * hosts are allowed): KBBI for Indonesian, Cambridge for English, Wiktionary otherwise.
 */
export function browserDictionaryUrl(word: string, lang: string): string {
  if (lang === "id") return `https://kbbi.kemdikbud.go.id/entri/${encodeURIComponent(word)}`;
  if (lang === "en") return `https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(word.replace(/\s+/gu, "-"))}`;
  return `https://en.wiktionary.org/wiki/${encodeURIComponent(word.replace(/\s+/gu, "_"))}`;
}

/** The name of that web dictionary, for the button's tooltip. */
export function browserDictionaryName(lang: string): string {
  return lang === "id" ? "KBBI" : lang === "en" ? "Cambridge Dictionary" : "Wiktionary";
}

/** Where pronunciation audio may come from (the http allowlist of the app). */
const AUDIO_PREFIXES = ["https://api.dictionaryapi.dev/", "https://ssl.gstatic.com/dictionary/static/sounds/"];

/**
 * A pronunciation URL as the app may download it: `//host/…` gets `https:`; anything not on the
 * allowlist (or not https) is dropped, and the audio button is not shown.
 */
export function allowedAudioUrl(url: string | null | undefined): string | undefined {
  const raw = url?.trim();
  if (!raw) return undefined;
  const full = raw.startsWith("//") ? `https:${raw}` : raw;
  let parsed: URL;
  try {
    parsed = new URL(full);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return undefined;
  const href = parsed.href;
  return AUDIO_PREFIXES.some((p) => href.startsWith(p)) ? href : undefined;
}
