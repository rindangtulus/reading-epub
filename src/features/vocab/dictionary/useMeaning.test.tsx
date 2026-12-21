// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Dictionary, SlotState } from "./lookup";
import type { DictPayload, LookupSlot } from "./types";
import { useMeaning } from "./useMeaning";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../vocabSettings", () => ({ useMeaningLanguages: () => ["both", () => {}] }));
vi.mock("./network", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./network")>()),
  loadQuota: async () => {},
  useOnline: () => true,
}));

const defs = (...d: string[]): DictPayload => ({
  kind: "definitions",
  meanings: [{ partOfSpeech: "verb", definitions: d.map((definition) => ({ definition })), synonyms: [] }],
});
const WENT = defs("simple past of go");
const GO = defs("To move from one place to another.");

/** A dictionary over a fake cache: what `online` holds is what a request would get. */
function fakeDictionary(cache: Map<string, DictPayload>, online: Map<string, DictPayload>) {
  const key = (w: string, s: LookupSlot) => `${w}|${s.source}|${s.to}`;
  const requests: string[] = [];
  const found = (p: DictPayload | undefined): SlotState => (p ? { status: "found", payload: p } : { status: "not_found" });
  const dict: Dictionary = {
    cached: async (w, s) => (cache.has(key(w, s)) ? found(cache.get(key(w, s))) : null),
    fetchSlot: async (w, s) => {
      requests.push(key(w, s));
      const p = online.get(key(w, s));
      if (p) cache.set(key(w, s), p);
      return found(p);
    },
  };
  return { dict, requests };
}

let host: HTMLDivElement;
let root: Root;
let result: ReturnType<typeof useMeaning>;
beforeEach(() => {
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => act(() => root.unmount()));

function Probe(props: { word: string; auto: boolean; dict: Dictionary }) {
  result = useMeaning(props.word, "en", { auto: props.auto, delayMs: 0 }, props.dict);
  return null;
}

const settle = () => act(async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
});
const en = () => result.slots.find((s) => s.slot.label === "EN")!;

describe("useMeaning: base words", () => {
  it("shows the base word's definitions from the cache, without asking anything", async () => {
    const cache = new Map([
      ["went|dictionaryapi|en", WENT],
      ["went|mymemory|id", { kind: "translation", text: "pergi", alternatives: [] } as DictPayload],
      ["go|dictionaryapi|en", GO],
    ]);
    const { dict, requests } = fakeDictionary(cache, new Map());
    await act(async () => root.render(<Probe word="went" auto={false} dict={dict} />));
    await settle();
    expect(en().base).toEqual({ of: "went", word: "go", relation: "past", mode: "replace", state: { status: "found", payload: GO } });
    // The Indonesian meaning stays the word's own.
    expect(result.slots[0].state).toMatchObject({ status: "found", payload: { text: "pergi" } });
    expect(requests).toEqual([]);
  });

  it("a card (not asking by itself) waits for Cari arti to fetch the base word", async () => {
    const cache = new Map([["went|dictionaryapi|en", WENT]]);
    const { dict, requests } = fakeDictionary(cache, new Map([["go|dictionaryapi|en", GO]]));
    await act(async () => root.render(<Probe word="went" auto={false} dict={dict} />));
    await settle();
    expect(en().base?.state).toEqual({ status: "missing" });
    expect(result.searchable).toBe(true);
    await act(async () => result.search());
    await settle();
    expect(requests).toContain("go|dictionaryapi|en");
    expect(en().base?.state).toEqual({ status: "found", payload: GO });
  });

  it("asking by itself follows one level only", async () => {
    // The base word points further ("go" → "goo"): not followed.
    const goPointer = defs("Alternative form of goo.");
    const { dict, requests } = fakeDictionary(
      new Map(),
      new Map([
        ["went|dictionaryapi|en", WENT],
        ["go|dictionaryapi|en", goPointer],
      ]),
    );
    await act(async () => root.render(<Probe word="went" auto dict={dict} />));
    await settle();
    expect(requests.filter((r) => r.includes("dictionaryapi"))).toEqual(["went|dictionaryapi|en", "go|dictionaryapi|en"]);
    expect(en().base).toMatchObject({ word: "go", state: { status: "found", payload: goPointer } });
  });

  it("a word with definitions of its own has no base", async () => {
    const { dict } = fakeDictionary(new Map([["go|dictionaryapi|en", GO]]), new Map());
    await act(async () => root.render(<Probe word="go" auto={false} dict={dict} />));
    await settle();
    expect(en().base).toBeUndefined();
  });
});

describe("useMeaning: irregular forms", () => {
  it("a form with definitions of its own: a note only, nothing more loaded or asked", async () => {
    // What the dictionary gives for "went": the definitions of "go", without a pointer.
    const cache = new Map([["went|dictionaryapi|en", GO]]);
    const { dict, requests } = fakeDictionary(cache, new Map([["go|dictionaryapi|en", GO]]));
    await act(async () => root.render(<Probe word="went" auto dict={dict} />));
    await settle();
    expect(en().state).toEqual({ status: "found", payload: GO });
    expect(en().base).toMatchObject({ word: "go", relation: "past", mode: "info" });
    expect(requests.filter((r) => r.includes("dictionaryapi"))).toEqual([]);
  });

  it("a form the dictionary doesn't know: the base word's definitions, from the cache", async () => {
    const CHILD = defs("A young person.");
    const { dict, requests } = fakeDictionary(new Map([["child|dictionaryapi|en", CHILD]]), new Map());
    const notFound = { ...dict, cached: async (w: string, s: LookupSlot) => (w === "children" && s.source === "dictionaryapi" ? ({ status: "not_found" } as SlotState) : dict.cached(w, s)) };
    await act(async () => root.render(<Probe word="children" auto={false} dict={notFound} />));
    await settle();
    expect(en().base).toEqual({ of: "children", word: "child", relation: "plural", mode: "replace", state: { status: "found", payload: CHILD } });
    expect(requests).toEqual([]);
  });
});
