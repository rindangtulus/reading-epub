import { getWithTimeout, pluginFetch, readJson, type Fetcher } from "./http";
import { LookupError, type DictionaryProvider, type TranslationPayload } from "./types";

const API = "https://api.mymemory.translated.net/get";

/** Most other translations kept. */
const MAX_ALTERNATIVES = 4;

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** MyMemory answers with HTML entities now and then ("don&#39;t"). */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

const QUOTA_TEXT = /YOU USED ALL AVAILABLE FREE TRANSLATIONS/iu;

/** "NEXT AVAILABLE IN 10 HOURS 05 MINUTES 40 SECONDS" → when that is, from `now`. */
export function quotaRetryAt(text: string, now: number): number | undefined {
  const m = /NEXT AVAILABLE IN\s+(?:(\d+)\s*HOURS?)?\s*(?:(\d+)\s*MINUTES?)?\s*(?:(\d+)\s*SECONDS?)?/iu.exec(text);
  if (!m || !(m[1] || m[2] || m[3])) return undefined;
  const seconds = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return now + seconds * 1000;
}

const STOP = /(?<=\p{L})[.!?。]+$/u;

/**
 * Tidied text. A translation of a word loses the full stop a sentence memory gave it
 * ("terjatuh."); a sentence (which has one itself) keeps it.
 */
const cleanFor = (source: string) => {
  const keepStop = /[.!?。…"”’)]$/u.test(source.trim());
  return (t: unknown) => {
    if (typeof t !== "string") return "";
    const text = decodeEntities(t).replace(/\s+/gu, " ").trim();
    return keepStop ? text : text.replace(STOP, "");
  };
};
const same = (a: string, b: string) =>
  a.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "") === b.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** "MENYERAH" for "give up": the memory's shouting is lowered when the word itself isn't. */
const caseLike = (t: string, word: string) =>
  t === t.toLocaleUpperCase() && t !== t.toLocaleLowerCase() && word !== word.toLocaleUpperCase() ? t.toLocaleLowerCase() : t;

export type MyMemoryOutcome = { status: "found"; payload: TranslationPayload } | { status: "not_found" } | { status: "quota"; retryAt?: number };

/**
 * A MyMemory answer for `word`: the translation and a few others offered; "not_found" when it
 * only gives the word back (or nothing, or the language pair is not supported); "quota" when the
 * free daily quota is used up.
 */
export function parseMyMemory(json: unknown, word: string, now = Date.now()): MyMemoryOutcome {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const data = (o.responseData && typeof o.responseData === "object" ? o.responseData : {}) as Record<string, unknown>;
  const clean = cleanFor(word);
  const mainText = caseLike(clean(data.translatedText), word);
  const status = Number(o.responseStatus);
  const details = typeof o.responseDetails === "string" ? o.responseDetails : "";
  if (o.quotaFinished === true || status === 429 || QUOTA_TEXT.test(mainText) || QUOTA_TEXT.test(details)) {
    return { status: "quota", retryAt: quotaRetryAt(`${mainText} ${details}`, now) };
  }
  if (Number.isFinite(status) && status !== 200) return { status: "not_found" };
  // Other translations: only those of this very word (the memory also offers whole sentences
  // that contain it), best first.
  const matches = Array.isArray(o.matches) ? (o.matches as Array<Record<string, unknown>>) : [];
  const ofWord = matches
    .filter((m) => typeof m.segment === "string" && same(m.segment, word))
    .sort((a, b) => Number(b.match ?? 0) - Number(a.match ?? 0))
    .map((m) => caseLike(clean(m.translation), word))
    .filter((t) => t && !same(t, word));
  // The main translation is now and then empty (or the word given back) while the memory has one.
  const text = mainText && !same(mainText, word) ? mainText : ofWord[0];
  if (!text) return { status: "not_found" };
  const alternatives: string[] = [];
  for (const t of ofWord) {
    if (same(t, text) || alternatives.some((x) => same(x, t))) continue;
    alternatives.push(t);
    if (alternatives.length >= MAX_ALTERNATIVES) break;
  }
  return { status: "found", payload: { kind: "translation", text, alternatives } };
}

/**
 * Translations: MyMemory (no key, a free daily quota). No e-mail address is sent with the
 * requests (it would raise the quota, but tells the service who asks).
 */
export function myMemoryProvider(fetcher: Fetcher = pluginFetch): DictionaryProvider {
  return {
    source: "mymemory",
    async lookup(word, from, to, signal) {
      const url = `${API}?q=${encodeURIComponent(word)}&langpair=${encodeURIComponent(from)}|${encodeURIComponent(to)}`;
      const res = await getWithTimeout(url, signal, fetcher);
      const json = await readJson(res);
      if (!res.ok && res.status !== 429 && json === null) throw new LookupError("http", `HTTP ${res.status}`);
      const outcome = parseMyMemory(json ?? { responseStatus: res.status }, word);
      if (outcome.status === "quota") throw new LookupError("quota", "Kuota terjemahan harian habis.", outcome.retryAt);
      return outcome;
    },
  };
}
