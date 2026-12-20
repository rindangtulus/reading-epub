/** Online dictionaries (CLAUDE.md "Vocab" > "Mencari arti"). */
export type DictSource = "dictionaryapi" | "mymemory";

export interface Definition {
  definition: string;
  example?: string;
}

/** The definitions of one part of speech (noun, verb…). */
export interface Meaning {
  partOfSpeech: string;
  definitions: Definition[];
  synonyms: string[];
}

/** An English dictionary entry (Free Dictionary API). */
export interface DefinitionsPayload {
  kind: "definitions";
  phonetic?: string;
  /** Pronunciation audio, https, on an allowed host (see audio.ts); absent otherwise. */
  audio?: string;
  meanings: Meaning[];
}

/** A translation (MyMemory). */
export interface TranslationPayload {
  kind: "translation";
  text: string;
  /** Other translations offered, best first. */
  alternatives: string[];
}

export type DictPayload = DefinitionsPayload | TranslationPayload;

export type ProviderResult = { status: "found"; payload: DictPayload } | { status: "not_found" };

/** A dictionary the app can ask: replaceable (CLAUDE.md: `DictionaryProvider`). */
export interface DictionaryProvider {
  source: DictSource;
  /** Looks `word` (normalized) up from language `from` into `to`. Throws LookupError. */
  lookup(word: string, from: string, to: string, signal: AbortSignal): Promise<ProviderResult>;
}

export type LookupErrorKind = "offline" | "timeout" | "quota" | "http" | "aborted";

export class LookupError extends Error {
  constructor(
    readonly kind: LookupErrorKind,
    message: string = kind,
    /** For "quota": when the daily quota is back, if the service said. */
    readonly retryAt?: number,
  ) {
    super(message);
    this.name = "LookupError";
  }
}

/** Which meanings are shown (setting "Bahasa arti"). */
export type MeaningLanguages = "both" | "id" | "en";

/** One meaning to look up for a word: shown under its label. */
export interface LookupSlot {
  label: "ID" | "EN";
  source: DictSource;
  /** The word's language. */
  from: string;
  /** The language of the meaning. */
  to: string;
}
