import { describe, expect, it } from "vitest";
import type { DictPayload } from "./dictionary/types";
import { buildVocabCsv, csvCell, guardFormula, toCsv } from "./vocabCsv";
import { baseLine, booksLabel, filterVocab, meaningKey, nextStatus, NO_FILTER, shortMeaning, sortVocab, type VocabEntry } from "./vocabList";
import type { VocabWord } from "./vocabRepo";

const word = (id: number, w: string, extra: Partial<VocabWord> = {}): VocabWord => ({
  id,
  word: w,
  lang: "en",
  status: "new",
  user_note: null,
  created_at: `2026-12-${String(id).padStart(2, "0")}T10:00:00.000Z`,
  updated_at: "",
  contexts: 1,
  ...extra,
});

const tr = (text: string): DictPayload => ({ kind: "translation", text, alternatives: [] });
const defs: DictPayload = {
  kind: "definitions",
  phonetic: "/x/",
  meanings: [
    { partOfSpeech: "adjective", definitions: [{ definition: "Silent." }, { definition: "Reserved." }], synonyms: [] },
    { partOfSpeech: "noun", definitions: [{ definition: "A quiet one." }], synonyms: [] },
  ],
};

const entry = (w: VocabWord, meanings: Array<[string, DictPayload]> = [], books = [{ id: 1, title: "Buku A" }]): VocabEntry => ({
  word: w,
  books,
  meanings: new Map(meanings),
});

const taciturn = entry(word(1, "taciturn"), [
  [meaningKey("mymemory", "id"), tr("pendiam")],
  [meaningKey("dictionaryapi", "en"), defs],
]);
const cafe = entry(word(2, "café", { status: "known", user_note: "kedai kopi" }), [], [{ id: 2, title: "Buku B" }]);
const bare = entry(word(3, "give up", { status: "learning" }), [], [
  { id: 1, title: "Buku A" },
  { id: 2, title: "Buku B" },
]);
const indo = entry(word(4, "halaman", { lang: "id" }), [[meaningKey("mymemory", "en"), tr("page")]]);

describe("shortMeaning", () => {
  it("follows 'Bahasa arti', then any meaning, then Catatanku", () => {
    expect(shortMeaning(taciturn, "both")).toBe("pendiam");
    expect(shortMeaning(taciturn, "en")).toBe("adjective: Silent.");
    expect(shortMeaning(indo, "id")).toBe("page");
    expect(shortMeaning(cafe, "both")).toBe("kedai kopi");
    expect(shortMeaning(bare, "both")).toBeNull();
  });
});

describe("filterVocab / sortVocab", () => {
  const all = [taciturn, cafe, bare, indo];
  const ids = (list: VocabEntry[]) => list.map((e) => e.word.id);

  it("by status, book, 'Belum ada arti' and words (accents folded)", () => {
    expect(ids(filterVocab(all, { ...NO_FILTER, status: "known" }, "both"))).toEqual([2]);
    expect(ids(filterVocab(all, { ...NO_FILTER, bookId: 2 }, "both"))).toEqual([2, 3]);
    expect(ids(filterVocab(all, { ...NO_FILTER, noMeaning: true }, "both"))).toEqual([3]);
    expect(ids(filterVocab(all, { ...NO_FILTER, query: "cafe" }, "both"))).toEqual([2]);
    expect(ids(filterVocab(all, { ...NO_FILTER, query: "PENDIAM" }, "both"))).toEqual([1]);
    expect(ids(filterVocab(all, { ...NO_FILTER, query: "kopi kedai" }, "both"))).toEqual([2]);
  });

  it("newest first, or A–Z", () => {
    expect(ids(sortVocab(all, "newest"))).toEqual([4, 3, 2, 1]);
    expect(ids(sortVocab(all, "az"))).toEqual([2, 3, 4, 1]);
  });

  it("status in one click, and the books label", () => {
    expect([nextStatus("new"), nextStatus("learning"), nextStatus("known")]).toEqual(["learning", "known", "new"]);
    expect(booksLabel(bare.books)).toBe("Buku A +1 buku");
    expect(booksLabel([])).toBe("");
  });
});

describe("CSV", () => {
  it("quotes what needs quoting, CRLF rows", () => {
    expect(toCsv([["a", "b,c", 'd "e"', "f\ng"]])).toBe('a,"b,c","d ""e""","f\ng"\r\n');
    expect(csvCell(" x")).toBe('" x"');
  });

  it("formulas are not run by a spreadsheet; dialogue dashes stay", () => {
    expect(guardFormula("=1+1")).toBe("'=1+1");
    expect(guardFormula("+62 812")).toBe("'+62 812");
    expect(guardFormula("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(guardFormula("-1+2")).toBe("'-1+2");
    expect(guardFormula("-=x")).toBe("'-=x");
    expect(guardFormula("kata")).toBe("kata");
  });

  it("guards every cell starting with a dash except dialogue", () => {
    // DDE and function calls, with or without a space after the dash
    expect(guardFormula("-cmd|' /C calc'!A0")).toBe("'-cmd|' /C calc'!A0");
    expect(guardFormula("- cmd|' /C calc'!A0")).toBe("'- cmd|' /C calc'!A0");
    expect(guardFormula('- HYPERLINK("http://a.test","x")')).toBe(`'- HYPERLINK("http://a.test","x")`);
    expect(guardFormula("- x LOG10(5)")).toBe("'- x LOG10(5)");
    expect(guardFormula("-abc")).toBe("'-abc");
    expect(guardFormula("-nya")).toBe("'-nya");
    expect(guardFormula("-\tcmd")).toBe("'-\tcmd");
    expect(guardFormula("-")).toBe("'-");
    // dialogue stays exactly as written
    for (const line of ["- Ayo pergi", "- Ayo pergi!", "- Ia berbisik (pelan).", "-  Ya, tentu.", "- Éclair, katanya."]) {
      expect(guardFormula(line)).toBe(line);
    }
    // other dashes are not "-"
    expect(guardFormula("— Ayo pergi")).toBe("— Ayo pergi");
    expect(guardFormula("– cmd|x")).toBe("– cmd|x");
  });

  it("one row per word: ID, EN, Catatanku, contexts, books, status", () => {
    const csv = buildVocabCsv(
      [taciturn, cafe, indo],
      new Map([
        [1, ["He was taciturn.", "So taciturn, \"they\" said."]],
        [4, ["Buka halaman itu."]],
      ]),
    );
    expect(csv.split("\r\n")).toEqual([
      "Kata,Arti ID,Arti EN,Catatanku,Konteks,Buku,Status",
      'taciturn,pendiam,adjective: Silent.; noun: A quiet one.,,"He was taciturn.\nSo taciturn, ""they"" said.",Buku A,Baru',
      "café,,,kedai kopi,,Buku B,Hafal",
      "halaman,,page,,Buka halaman itu.,Buku A,Baru",
      "",
    ]);
  });
});

describe("inflected forms (base words)", () => {
  const went: DictPayload = {
    kind: "definitions",
    meanings: [{ partOfSpeech: "verb", definitions: [{ definition: "simple past of go" }], synonyms: [] }],
  };
  const go = {
    kind: "definitions" as const,
    meanings: [
      { partOfSpeech: "verb", definitions: [{ definition: "To move." }, { definition: "To leave." }], synonyms: [] },
      { partOfSpeech: "noun", definitions: [{ definition: "A turn." }], synonyms: [] },
    ],
  };
  const withBase = (payload: typeof go | null): VocabEntry => ({
    ...entry(word(1, "went"), [
      [meaningKey("mymemory", "id"), tr("pergi")],
      [meaningKey("dictionaryapi", "en"), went],
    ]),
    base: { word: "go", relation: "past", mode: "replace", payload },
  });

  it("the English meaning is the base word's, with the pointer", () => {
    expect(baseLine(withBase(go).base!)).toBe("bentuk lampau dari go — verb: To move.; noun: A turn.");
    expect(baseLine(withBase(null).base!)).toBe("bentuk lampau dari go");
    expect(shortMeaning(withBase(go), "en")).toBe("bentuk lampau dari go — verb: To move.");
    // The Indonesian meaning stays the word's own.
    expect(shortMeaning(withBase(go), "both")).toBe("pergi");
  });

  it("CSV: Arti EN from the base word when cached, else the word's own", () => {
    const rows = (e: VocabEntry) => buildVocabCsv([e], new Map()).split("\r\n")[1];
    expect(rows(withBase(go))).toBe("went,pergi,bentuk lampau dari go — verb: To move.; noun: A turn.,,,Buku A,Baru");
    expect(rows(withBase(null))).toBe("went,pergi,verb: simple past of go,,,Buku A,Baru");
  });
});

describe("irregular forms with meanings of their own", () => {
  const ownGo: DictPayload = {
    kind: "definitions",
    meanings: [{ partOfSpeech: "verb", definitions: [{ definition: "To move." }], synonyms: [] }],
  };
  const went: VocabEntry = {
    ...entry(word(1, "went"), [[meaningKey("dictionaryapi", "en"), ownGo]]),
    base: { word: "go", relation: "past", mode: "info", payload: null },
  };

  it("the word's own definitions, with the base word noted in front", () => {
    expect(shortMeaning(went, "en")).toBe("(bentuk lampau dari go) verb: To move.");
    expect(buildVocabCsv([went], new Map()).split("\r\n")[1]).toBe("went,,(bentuk lampau dari go) verb: To move.,,,Buku A,Baru");
  });

  it("a form without English definitions: the base word's from the cache, else no meaning", () => {
    const child = {
      kind: "definitions" as const,
      meanings: [{ partOfSpeech: "noun", definitions: [{ definition: "A young person." }], synonyms: [] }],
    };
    const children = (payload: typeof child | null): VocabEntry => ({
      ...entry(word(2, "children")),
      base: { word: "child", relation: "plural", mode: "replace", payload },
    });
    expect(shortMeaning(children(child), "both")).toBe("bentuk jamak dari child — noun: A young person.");
    expect(shortMeaning(children(null), "both")).toBeNull();
  });
});
