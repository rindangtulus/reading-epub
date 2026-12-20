import { getWithTimeout, pluginFetch, readJson, type Fetcher } from "./http";
import { allowedAudioUrl } from "./sources";
import { LookupError, type DefinitionsPayload, type DictionaryProvider, type Meaning } from "./types";

const API = "https://api.dictionaryapi.dev/api/v2/entries/en/";

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/**
 * The entries of a Free Dictionary API answer in the app's shape: the first phonetic text and
 * allowed audio, and the definitions of all entries grouped by part of speech (in the order
 * they come), each with its example; synonyms of a part of speech and of its definitions,
 * without repeats. Null when there is no definition at all.
 */
export function parseFreeDictionary(json: unknown): DefinitionsPayload | null {
  const entries = arr(json).map(obj);
  let phonetic: string | undefined;
  let audio: string | undefined;
  const byPos = new Map<string, Meaning>();
  for (const e of entries) {
    phonetic ??= str(e.phonetic);
    for (const p of arr(e.phonetics).map(obj)) {
      phonetic ??= str(p.text);
      audio ??= allowedAudioUrl(str(p.audio));
    }
    for (const m of arr(e.meanings).map(obj)) {
      const pos = str(m.partOfSpeech) ?? "";
      const meaning = byPos.get(pos) ?? { partOfSpeech: pos, definitions: [], synonyms: [] };
      byPos.set(pos, meaning);
      const synonyms = new Set(meaning.synonyms);
      for (const s of arr(m.synonyms)) if (str(s)) synonyms.add(str(s)!);
      for (const d of arr(m.definitions).map(obj)) {
        const definition = str(d.definition);
        if (!definition) continue;
        const example = str(d.example);
        meaning.definitions.push(example ? { definition, example } : { definition });
        for (const s of arr(d.synonyms)) if (str(s)) synonyms.add(str(s)!);
      }
      meaning.synonyms = [...synonyms];
    }
  }
  const meanings = [...byPos.values()].filter((m) => m.definitions.length);
  if (!meanings.length) return null;
  return { kind: "definitions", ...(phonetic && { phonetic }), ...(audio && { audio }), meanings };
}

/** English definitions: Free Dictionary API (no key). 404 = the word isn't there. */
export function freeDictionaryProvider(fetcher: Fetcher = pluginFetch): DictionaryProvider {
  return {
    source: "dictionaryapi",
    async lookup(word, from, _to, signal) {
      if (from !== "en") return { status: "not_found" };
      const res = await getWithTimeout(API + encodeURIComponent(word), signal, fetcher);
      if (res.status === 404) return { status: "not_found" };
      if (res.status === 429) throw new LookupError("http", "Terlalu banyak permintaan. Coba lagi sebentar.");
      if (!res.ok) throw new LookupError("http", `HTTP ${res.status}`);
      const payload = parseFreeDictionary(await readJson(res));
      return payload ? { status: "found", payload } : { status: "not_found" };
    },
  };
}
