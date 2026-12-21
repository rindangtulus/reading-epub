import { describe, expect, it, vi } from "vitest";
import { NOT_FOUND_RETRY_MS } from "./dictionaryCache";
import { baseTasks, pendingTasks, runAutoFetch, uniqueTasks, type AutoFetchDeps, type AutoFetchTask } from "./autoFetch";
import type { DictPayload } from "./types";
import type { SlotState } from "./lookup";
import { LookupError, type LookupSlot } from "./types";

const NOW = Date.UTC(2026, 11, 21);
const iso = (ms: number) => new Date(ms).toISOString();
const ID: LookupSlot = { label: "ID", source: "mymemory", from: "en", to: "id" };
const EN: LookupSlot = { label: "EN", source: "dictionaryapi", from: "en", to: "en" };

describe("pendingTasks", () => {
  const words = [
    { word: "old", lang: "en", created_at: "2026-12-01" },
    { word: "new", lang: "en", created_at: "2026-12-20" },
    { word: "known", lang: "en", created_at: "2026-12-10" },
    { word: "stale", lang: "en", created_at: "2026-12-05" },
    { word: "halaman", lang: "id", created_at: "2026-12-02" },
    { word: "x", lang: "und", created_at: "2026-12-03" },
  ];
  const cache = [
    { word: "known", lang: "en", target_lang: "id", source: "mymemory" as const, status: "found", fetched_at: iso(NOW - 1) },
    { word: "old", lang: "en", target_lang: "id", source: "mymemory" as const, status: "not_found", fetched_at: iso(NOW - 1000) },
    { word: "stale", lang: "en", target_lang: "en", source: "dictionaryapi" as const, status: "not_found", fetched_at: iso(NOW - NOT_FOUND_RETRY_MS - 1) },
  ];

  it("words without a found meaning, newest first; fresh 'not found' and other languages skipped", () => {
    const list = pendingTasks(words, cache, "both", NOW).map((t) => `${t.word}:${t.slot.label}`);
    expect(list).toEqual(["new:ID", "new:EN", "stale:ID", "stale:EN", "halaman:EN", "old:EN"]);
  });

  it("only what 'Bahasa arti' asks for", () => {
    expect(pendingTasks(words, cache, "en", NOW).map((t) => `${t.word}:${t.slot.label}`)).toEqual([
      "new:EN",
      "known:EN",
      "stale:EN",
      "halaman:EN",
      "old:EN",
    ]);
  });
});

function setup(tasks: AutoFetchTask[], answers: Record<string, SlotState> = {}, opts: { quotaAfter?: number } = {}) {
  let online = true;
  let quota = false;
  const asked: string[] = [];
  const waits: number[] = [];
  const deps: AutoFetchDeps = {
    tasks: async () => tasks,
    fetchSlot: vi.fn(async (word: string, slot: LookupSlot) => {
      asked.push(`${word}:${slot.label}`);
      const a = answers[`${word}:${slot.label}`] ?? { status: "not_found" };
      if (a.status === "quota") quota = true;
      if (a.status === "offline") online = false;
      return a;
    }),
    isOnline: () => online,
    quotaExhausted: (source) => source === "mymemory" && quota,
    wait: vi.fn(async (ms: number) => void waits.push(ms)),
  };
  return { deps, asked, waits, goOffline: () => (online = false), opts };
}

const T = (word: string, slot: LookupSlot): AutoFetchTask => ({ word, slot });

describe("runAutoFetch", () => {
  it("one at a time, a second apart in all", async () => {
    const { deps, asked, waits } = setup([T("a", ID), T("a", EN), T("b", ID)]);
    expect(await runAutoFetch(deps, new AbortController().signal, new Set())).toEqual({ end: "done", requests: 3 });
    expect(asked).toEqual(["a:ID", "a:EN", "b:ID"]);
    expect(waits).toEqual([1000, 1000]);
  });

  it("the quota used up: MyMemory is skipped, the rest goes on", async () => {
    const { deps, asked } = setup([T("a", ID), T("a", EN), T("b", ID), T("b", EN)], { "a:ID": { status: "quota" } });
    await runAutoFetch(deps, new AbortController().signal, new Set());
    expect(asked).toEqual(["a:ID", "a:EN", "b:EN"]);
  });

  it("offline: stops at once", async () => {
    const { deps, asked } = setup([T("a", ID), T("b", ID), T("c", ID)], { "b:ID": { status: "offline" } });
    expect(await runAutoFetch(deps, new AbortController().signal, new Set())).toEqual({ end: "offline", requests: 2 });
    expect(asked).toEqual(["a:ID", "b:ID"]);
  });

  it("switched off (aborted): stops; what failed is not retried in the session", async () => {
    const c = new AbortController();
    const { deps, asked } = setup([T("a", ID), T("b", ID)], { "a:ID": { status: "error", message: "x" } });
    deps.wait = async (_ms, signal) => {
      c.abort();
      if (signal.aborted) throw new LookupError("aborted");
    };
    const failed = new Set<string>();
    expect(await runAutoFetch(deps, c.signal, failed)).toEqual({ end: "aborted", requests: 1 });
    expect(asked).toEqual(["a:ID"]);
    expect(failed.size).toBe(1);

    const again = setup([T("a", ID), T("b", ID)]);
    await runAutoFetch(again.deps, new AbortController().signal, failed);
    expect(again.asked).toEqual(["b:ID"]);
  });
});

describe("baseTasks", () => {
  const pointer = (d: string): DictPayload => ({
    kind: "definitions",
    meanings: [{ partOfSpeech: "verb", definitions: [{ definition: d }], synonyms: [] }],
  });
  const found = (word: string, d: string) => ({ word, english: { status: "found" as const, payload: pointer(d) } });
  const english = [
    found("went", "simple past of go"),
    found("goes", "third-person singular simple present indicative form of go"),
    found("mice", "plural of mouse"),
    found("better", "comparative form of good"),
    found("taciturn", "Silent; reserved."),
  ];

  it("lists each base word not cached yet, once", () => {
    const cached = new Map([
      ["mouse", { status: "found" as const, payload: pointer("A rodent."), fetchedAt: NOW }],
      ["good", { status: "not_found" as const, fetchedAt: NOW - NOT_FOUND_RETRY_MS - 1 }],
    ]);
    expect(baseTasks(english, cached, "both", NOW)).toEqual([
      { word: "go", slot: EN },
      { word: "good", slot: EN },
    ]);
  });

  it("irregular forms: only those the dictionary doesn't know (the others are a note only)", () => {
    const answers = [
      found("left", "Remaining; the opposite of right."),
      { word: "children", english: { status: "not_found" as const } },
      { word: "running", english: { status: "not_found" as const } },
    ];
    expect(baseTasks(answers, new Map(), "both", NOW)).toEqual([{ word: "child", slot: EN }]);
  });

  it("nothing when English meanings are not wanted", () => {
    expect(baseTasks(english, new Map(), "id", NOW)).toEqual([]);
  });

  it("a base word that is a saved word too is fetched once", () => {
    expect(uniqueTasks([{ word: "go", slot: EN }, { word: "go", slot: ID }, { word: "go", slot: EN }])).toEqual([
      { word: "go", slot: EN },
      { word: "go", slot: ID },
    ]);
  });
});
