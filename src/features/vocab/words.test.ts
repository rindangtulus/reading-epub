import { describe, expect, it } from "vitest";
import { bookLang, findOccurrences, normalizeWord, sentenceAround, wordIndex } from "./words";

describe("normalizeWord", () => {
  it("lower case, no punctuation at the ends, white space collapsed", () => {
    expect(normalizeWord("  “Don’t,” ", "en")).toBe("don't");
    expect(normalizeWord("Hello!", "en")).toBe("hello");
    expect(normalizeWord("(give\n  UP)", "en")).toBe("give up");
    expect(normalizeWord("kupu‑kupu.", "id")).toBe("kupu-kupu");
    expect(normalizeWord("...", "en")).toBe("");
  });

  it("keeps accents, in NFC", () => {
    expect(normalizeWord("Café", "fr")).toBe("café");
    expect(normalizeWord("Cafe\u0301", "fr")).toBe("café");
    expect(normalizeWord("Café", "fr")).not.toBe(normalizeWord("Cafe", "fr"));
  });

  it("drops soft hyphens and lowers in the book's language", () => {
    expect(normalizeWord("hyphen\u00adated", "en")).toBe("hyphenated");
    expect(normalizeWord("İSTANBUL", "tr")).toBe("istanbul");
    expect(normalizeWord("Word", "not a tag!")).toBe("word");
  });
});

describe("bookLang", () => {
  it("the primary subtag of the first language", () => {
    expect(bookLang("en-GB")).toBe("en");
    expect(bookLang(["id", "en"])).toBe("id");
    expect(bookLang("EN_us")).toBe("en");
    expect(bookLang("")).toBe("und");
    expect(bookLang(undefined)).toBe("und");
    expect(bookLang("???")).toBe("und");
  });
});

describe("sentenceAround", () => {
  const text = "First one here. The quick brown fox jumps.  Last one!";
  const at = (word: string) => [text.indexOf(word), text.indexOf(word) + word.length] as const;

  it("the sentence holding the word", () => {
    expect(sentenceAround(text, ...at("brown"), "en")).toBe("The quick brown fox jumps.");
    expect(sentenceAround(text, ...at("First"), "en")).toBe("First one here.");
    expect(sentenceAround(text, ...at("Last"), "en")).toBe("Last one!");
  });

  it("all sentences a selection spans, white space collapsed", () => {
    expect(sentenceAround(text, text.indexOf("here"), text.indexOf("quick") + 5, "en")).toBe(
      "First one here. The quick brown fox jumps.",
    );
    expect(sentenceAround("A  long\n line here.", 3, 7, "en")).toBe("A long line here.");
  });

  it("a long sentence is cut around the word", () => {
    const long = `${"a ".repeat(200)}needle ${"b ".repeat(200)}end.`;
    const s = sentenceAround(long, long.indexOf("needle"), long.indexOf("needle") + 6, "en", 40);
    expect(s).toContain("needle");
    expect(s.startsWith("…")).toBe(true);
    expect(s.endsWith("…")).toBe(true);
    expect(s.length).toBeLessThanOrEqual(42);
  });
});

describe("findOccurrences", () => {
  const find = (text: string, words: string[], lang = "en") =>
    findOccurrences(text, wordIndex(words, lang)).map((o) => text.slice(o.start, o.end));

  it("whole words only, any case, accents count", () => {
    expect(find("Fox, foxes and FOX. A firefox.", ["fox"])).toEqual(["Fox", "FOX"]);
    expect(find("Un café et un cafe.", ["café"], "fr")).toEqual(["café"]);
  });

  it("phrases, the longest first, never across punctuation", () => {
    expect(find("They give up. Never give, up. Give   up now.", ["give up", "give"])).toEqual([
      "give up",
      "give",
      "Give   up",
    ]);
    expect(find("Ada kupu-kupu dan kupu.", ["kupu-kupu"], "id")).toEqual(["kupu-kupu"]);
    expect(find("Don’t stop. Don't.", ["don't"])).toEqual(["Don’t", "Don't"]);
  });

  it("nothing saved, nothing found", () => {
    expect(find("Some text.", [])).toEqual([]);
  });
});
