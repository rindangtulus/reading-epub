/**
 * Words as Vocab keeps them (CLAUDE.md "Vocab"), as plain-text functions: the normalized form of
 * a saved word, the book's language, the sentence a word was found in, and where saved words
 * occur in a piece of text.
 */

/** Longest context sentence kept (characters, before "…"). */
export const MAX_SENTENCE = 300;

/** Invisible characters a book may put inside words: soft hyphen, zero-width space/joiners. */
const INVISIBLE = /[\u00ad\u200b-\u200d\u2060\ufeff]/gu;
/** Anything at the ends of a word that is not a letter or a digit (marks stay after a letter). */
const EDGE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu;

function lower(text: string, lang: string): string {
  try {
    return text.toLocaleLowerCase(lang === "und" ? undefined : lang);
  } catch {
    return text.toLowerCase(); // a language tag the browser doesn't take
  }
}

/**
 * The form a word is saved and matched in: NFC, lower case in the book's language, typographic
 * apostrophes and hyphens as plain ones, white space collapsed, and no punctuation at either
 * end ("“Don’t,” " → "don't"). Accents stay: "café" and "cafe" are different words.
 */
export function normalizeWord(text: string, lang: string): string {
  const plain = text
    .normalize("NFC")
    .replace(INVISIBLE, "")
    .replace(/[\u2019\u02bc\u2018]/gu, "'")
    .replace(/[\u2010\u2011]/gu, "-")
    .replace(/\s+/gu, " ")
    .trim()
    .replace(EDGE, "");
  return lower(plain, lang);
}

/**
 * The language a book's words are kept under: the primary subtag of its first language
 * ("en-GB" → "en"), or "und" when the book doesn't say.
 */
export function bookLang(language: string | readonly string[] | null | undefined): string {
  const first = (Array.isArray(language) ? language[0] : language) as string | undefined;
  const tag = first?.trim();
  if (!tag) return "und";
  try {
    const [canonical] = Intl.getCanonicalLocales(tag);
    return canonical.split("-")[0].toLowerCase();
  } catch {
    const primary = tag.split(/[-_]/u)[0].toLowerCase();
    return /^[a-z]{2,3}$/u.test(primary) ? primary : "und";
  }
}

function segmenter(lang: string, granularity: "word" | "sentence"): Intl.Segmenter {
  try {
    return new Intl.Segmenter(lang === "und" ? undefined : lang, { granularity });
  } catch {
    return new Intl.Segmenter(undefined, { granularity });
  }
}

/**
 * The sentence of `text` that holds `[start, end)` (all of the sentences it spans), white space
 * collapsed. A sentence longer than `max` is cut around the word, with "…" where it was cut.
 */
export function sentenceAround(text: string, start: number, end: number, lang: string, max = MAX_SENTENCE): string {
  let from = 0;
  let to = text.length;
  // Line breaks in a book's source are only white space (a sentence would end at each one).
  // Every white space character becomes one space, so offsets stay the same.
  for (const s of segmenter(lang, "sentence").segment(text.replace(/\s/gu, " "))) {
    const sEnd = s.index + s.segment.length;
    if (sEnd <= start) from = sEnd;
    if (s.index >= end) {
      to = s.index;
      break;
    }
  }
  // Collapse white space, keeping track of where the word ends up.
  const part = text.slice(from, to).replace(INVISIBLE, "");
  const before = part.slice(0, Math.max(0, start - from)).replace(/\s+/gu, " ").trimStart();
  const word = text.slice(start, end).replace(INVISIBLE, "").replace(/\s+/gu, " ");
  const after = part.slice(Math.max(0, end - from)).replace(/\s+/gu, " ").trimEnd();
  const sentence = before + word + after;
  if (sentence.length <= max) return sentence;
  // Too long: keep the word, with as much on each side as fits.
  const room = Math.max(0, max - word.length);
  let left = Math.min(before.length, Math.ceil(room / 2));
  const right = Math.min(after.length, room - left);
  left = Math.min(before.length, room - right);
  const head = before.slice(before.length - left);
  const tail = after.slice(0, right);
  return (
    (left < before.length ? "…" + head.trimStart() : head) + word + (right < after.length ? tail.trimEnd() + "…" : tail)
  );
}

/** A saved word found in a piece of text: characters `[start, end)`. */
export interface Occurrence {
  start: number;
  end: number;
  /** The saved word it is (normalized). */
  word: string;
}

/**
 * The saved words of a language, ready for finding them in text: each by its first word, with
 * how many words the longest one has.
 */
export interface WordIndex {
  lang: string;
  words: ReadonlySet<string>;
  firstWords: ReadonlySet<string>;
  maxWords: number;
}

/** Words or phrases in a book: the tokens Intl.Segmenter calls words. */
function wordTokens(text: string, lang: string): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  for (const s of segmenter(lang, "word").segment(text)) {
    if (s.isWordLike) out.push({ start: s.index, end: s.index + s.segment.length });
  }
  return out;
}

export function wordIndex(words: Iterable<string>, lang: string): WordIndex {
  const set = new Set<string>();
  const firstWords = new Set<string>();
  let maxWords = 0;
  for (const w of words) {
    if (!w) continue;
    set.add(w);
    const tokens = wordTokens(w, lang);
    if (!tokens.length) continue;
    firstWords.add(w.slice(tokens[0].start, tokens[0].end));
    maxWords = Math.max(maxWords, tokens.length);
  }
  return { lang, words: set, firstWords, maxWords };
}

/**
 * Every place in `text` where a saved word or phrase stands as whole words: case does not count,
 * accents do. A phrase matches only with nothing but its own characters between its words
 * ("give up", "kupu-kupu"; not "give, up"). The longest match wins; matches never overlap.
 */
export function findOccurrences(text: string, index: WordIndex): Occurrence[] {
  if (!index.words.size || !text) return [];
  const tokens = wordTokens(text, index.lang);
  const out: Occurrence[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const first = normalizeWord(text.slice(tokens[i].start, tokens[i].end), index.lang);
    if (!index.firstWords.has(first)) continue;
    const last = Math.min(tokens.length, i + index.maxWords);
    for (let j = last - 1; j >= i; j--) {
      const start = tokens[i].start;
      const end = tokens[j].end;
      const candidate = j === i ? first : normalizeWord(text.slice(start, end), index.lang);
      if (index.words.has(candidate)) {
        out.push({ start, end, word: candidate });
        i = j;
        break;
      }
    }
  }
  return out;
}
