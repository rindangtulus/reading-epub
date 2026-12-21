import { afterEach, describe, expect, it, vi } from "vitest";
import { freeDictionaryProvider, parseFreeDictionary } from "./freeDictionary";
import type { Fetcher } from "./http";
import { decodeEntities, myMemoryProvider, parseMyMemory, quotaRetryAt } from "./myMemory";
import { LookupError } from "./types";

/** Free Dictionary API answer, shaped like the real one (two entries for one word). */
const HELLO = [
  {
    word: "hello",
    phonetics: [{ text: "/həˈləʊ/", audio: "" }, { text: "/hɛˈloʊ/", audio: "//ssl.gstatic.com/dictionary/static/sounds/20200429/hello--_gb_1.mp3" }],
    meanings: [
      {
        partOfSpeech: "noun",
        definitions: [
          { definition: "\"Hello!\" or an equivalent greeting.", synonyms: ["greeting"] },
          { definition: "A second sense.", example: "She said hello." },
        ],
        synonyms: ["greeting", "salutation"],
      },
      { partOfSpeech: "verb", definitions: [{ definition: "To greet with \"hello\"." }] },
    ],
  },
  {
    word: "hello",
    phonetics: [{ audio: "https://evil.example/hello.mp3" }],
    meanings: [{ partOfSpeech: "noun", definitions: [{ definition: "A third sense." }], synonyms: [] }],
  },
];

const response = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const signal = () => new AbortController().signal;

describe("parseFreeDictionary", () => {
  it("phonetic, allowed audio, definitions grouped by part of speech", () => {
    expect(parseFreeDictionary(HELLO)).toEqual({
      kind: "definitions",
      phonetic: "/həˈləʊ/",
      audio: "https://ssl.gstatic.com/dictionary/static/sounds/20200429/hello--_gb_1.mp3",
      meanings: [
        {
          partOfSpeech: "noun",
          definitions: [
            { definition: "\"Hello!\" or an equivalent greeting." },
            { definition: "A second sense.", example: "She said hello." },
            { definition: "A third sense." },
          ],
          synonyms: ["greeting", "salutation"],
        },
        { partOfSpeech: "verb", definitions: [{ definition: "To greet with \"hello\"." }], synonyms: [] },
      ],
    });
  });

  it("no definitions, or not an answer: null", () => {
    expect(parseFreeDictionary([{ word: "x", meanings: [] }])).toBeNull();
    expect(parseFreeDictionary({ title: "No Definitions Found" })).toBeNull();
    expect(parseFreeDictionary(null)).toBeNull();
  });
});

describe("freeDictionaryProvider", () => {
  afterEach(() => vi.useRealTimers());

  it("asks the English entry; 404 is not found", async () => {
    const fetcher = vi.fn<Fetcher>(async (url) => (url.endsWith("/hello") ? response(200, HELLO) : response(404, { title: "No Definitions Found" })));
    const p = freeDictionaryProvider(fetcher);
    expect((await p.lookup("hello", "en", "en", signal())).status).toBe("found");
    expect(await p.lookup("qwzx", "en", "en", signal())).toEqual({ status: "not_found" });
    expect(fetcher.mock.calls[0][0]).toBe("https://api.dictionaryapi.dev/api/v2/entries/en/hello");
  });

  it("only English: other languages are not asked", async () => {
    const fetcher = vi.fn<Fetcher>();
    expect(await freeDictionaryProvider(fetcher).lookup("kata", "id", "en", signal())).toEqual({ status: "not_found" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("no answer: offline; 5 seconds: timeout; cancelled: aborted", async () => {
    const fail = freeDictionaryProvider(async () => {
      throw new Error("error sending request");
    });
    await expect(fail.lookup("a", "en", "en", signal())).rejects.toMatchObject({ kind: "offline" });

    vi.useFakeTimers();
    const hang: Fetcher = (_url, init) =>
      new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("Request cancelled"))));
    const slow = freeDictionaryProvider(hang).lookup("a", "en", "en", signal());
    const check = expect(slow).rejects.toMatchObject({ kind: "timeout" });
    await vi.advanceTimersByTimeAsync(5000);
    await check;

    const c = new AbortController();
    const cancelled = freeDictionaryProvider(hang).lookup("a", "en", "en", c.signal);
    c.abort();
    await expect(cancelled).rejects.toMatchObject({ kind: "aborted" });
  });

  it("429 and other errors are not 'not found'", async () => {
    await expect(freeDictionaryProvider(async () => response(429, {})).lookup("a", "en", "en", signal())).rejects.toBeInstanceOf(LookupError);
    await expect(freeDictionaryProvider(async () => response(500, {})).lookup("a", "en", "en", signal())).rejects.toMatchObject({ kind: "http" });
  });
});

const mm = (translatedText: string, extra: Record<string, unknown> = {}) => ({
  responseData: { translatedText, match: 1 },
  quotaFinished: false,
  responseDetails: "",
  responseStatus: 200,
  matches: [],
  ...extra,
});

describe("parseMyMemory", () => {
  it("the translation and a few others, entities decoded", () => {
    const json = mm("halo", {
      matches: [
        { segment: "hello", translation: "hello", match: 0.9 },
        { segment: "Hello", translation: "Halo", match: 0.99 },
        { segment: "hello", translation: "hai.", match: 0.8 },
        { segment: "hello", translation: "salam &amp; sapa", match: 0.7 },
        { segment: "Hello, how are you?", translation: "Halo, apa kabar?", match: 0.75 },
      ],
    });
    expect(parseMyMemory(json, "hello")).toEqual({
      status: "found",
      payload: { kind: "translation", text: "halo", alternatives: ["hai", "salam & sapa"] },
    });
    expect(parseMyMemory(mm("MENYERAH"), "give up")).toMatchObject({ payload: { text: "menyerah" } });
    expect(parseMyMemory(mm("NASA"), "NASA")).toEqual({ status: "not_found" });
    expect(decodeEntities("don&#39;t &quot;x&quot; &#x41;")).toBe('don\'t "x" A');
  });

  it("a sentence keeps its full stop; a word loses the one a memory gave it", () => {
    expect(parseMyMemory(mm("Dia pendiam."), "He was taciturn.")).toMatchObject({ payload: { text: "Dia pendiam." } });
    expect(parseMyMemory(mm("terjatuh."), "fell")).toMatchObject({ payload: { text: "terjatuh" } });
  });

  it("an empty main translation: the memory's translation of the word", () => {
    // Shaped like MyMemory's real answer for "rain" (en|id).
    const json = mm("", {
      matches: [
        { segment: "rain", translation: "", match: 1 },
        { segment: "rain", translation: "hujan", match: 1 },
        { segment: "The rain stopped.", translation: "Hujan berhenti.", match: 0.7 },
      ],
    });
    expect(parseMyMemory(json, "rain")).toEqual({ status: "found", payload: { kind: "translation", text: "hujan", alternatives: [] } });
  });

  it("the word given back, nothing, or an unsupported pair: not found", () => {
    expect(parseMyMemory(mm("Taciturn"), "taciturn")).toEqual({ status: "not_found" });
    expect(parseMyMemory(mm(""), "x")).toEqual({ status: "not_found" });
    expect(parseMyMemory(mm("'XX' IS AN INVALID SOURCE LANGUAGE", { responseStatus: "403" }), "x")).toEqual({ status: "not_found" });
  });

  it("the daily quota used up, with when it comes back", () => {
    const now = Date.UTC(2026, 11, 21, 12);
    const text = "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY. NEXT AVAILABLE IN  10 HOURS 05 MINUTES 40 SECONDS";
    expect(parseMyMemory(mm(text, { responseStatus: 429 }), "x", now)).toEqual({ status: "quota", retryAt: now + (10 * 3600 + 5 * 60 + 40) * 1000 });
    expect(parseMyMemory(mm("halo", { quotaFinished: true }), "x", now)).toEqual({ status: "quota", retryAt: undefined });
    expect(quotaRetryAt("no time here", now)).toBeUndefined();
  });
});

describe("myMemoryProvider", () => {
  it("asks for the language pair, without an e-mail address; quota is an error", async () => {
    const fetcher = vi.fn<Fetcher>(async () => response(200, mm("pendiam")));
    expect(await myMemoryProvider(fetcher).lookup("give up", "en", "id", signal())).toEqual({
      status: "found",
      payload: { kind: "translation", text: "pendiam", alternatives: [] },
    });
    const url = fetcher.mock.calls[0][0];
    expect(url).toBe("https://api.mymemory.translated.net/get?q=give%20up&langpair=en|id");
    expect(url).not.toContain("de=");

    const quota = myMemoryProvider(async () => response(200, mm("MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY.", { responseStatus: 429 })));
    await expect(quota.lookup("a", "en", "id", signal())).rejects.toMatchObject({ kind: "quota" });
  });
});
