import { afterEach, describe, expect, it, vi } from "vitest";
import { isFresh, NOT_FOUND_RETRY_MS, PAYLOAD_VERSION, rowToResult, type CachedResult } from "./dictionaryCache";
import { createDictionary, type DictionaryDeps } from "./lookup";
import { nextUtcMidnight } from "./network";
import { createRateLimiter } from "./rateLimit";
import { allowedAudioUrl, browserDictionaryUrl, slotsFor } from "./sources";
import { LookupError, type DictionaryProvider, type LookupSlot, type ProviderResult } from "./types";

const NOW = Date.UTC(2026, 11, 21);
const EN_ID: LookupSlot = { label: "ID", source: "mymemory", from: "en", to: "id" };
const found: ProviderResult = { status: "found", payload: { kind: "translation", text: "pendiam", alternatives: [] } };

/** A dictionary with a fake provider, cache and network. */
function setup(opts: { cached?: CachedResult | null; online?: boolean; quota?: boolean; answer?: () => Promise<ProviderResult> } = {}) {
  const lookup = vi.fn<DictionaryProvider["lookup"]>(opts.answer ?? (async () => found));
  const provider: DictionaryProvider = { source: "mymemory", lookup };
  const deps = {
    providers: { mymemory: provider, dictionaryapi: provider },
    cache: { get: vi.fn(async () => opts.cached ?? null), put: vi.fn(async () => {}) },
    network: {
      isOnline: () => opts.online ?? true,
      markOffline: vi.fn(),
      markOnline: vi.fn(),
      quotaExhausted: () => opts.quota ?? false,
      markQuota: vi.fn(),
    },
    limiters: { mymemory: createRateLimiter(0), dictionaryapi: createRateLimiter(0) },
    now: () => NOW,
  } satisfies DictionaryDeps;
  return { dict: createDictionary(deps), deps, lookup };
}
const signal = () => new AbortController().signal;

describe("the cache", () => {
  it("found results are kept for good, 'not found' for 7 days", () => {
    expect(isFresh({ status: "found", payload: found.status === "found" ? found.payload : never(), fetchedAt: 0 }, NOW)).toBe(true);
    expect(isFresh({ status: "not_found", fetchedAt: NOW - NOT_FOUND_RETRY_MS + 1 }, NOW)).toBe(true);
    expect(isFresh({ status: "not_found", fetchedAt: NOW - NOT_FOUND_RETRY_MS }, NOW)).toBe(false);
  });

  it("rows of another payload version or unreadable ones are looked up again", () => {
    const at = "2026-12-20T10:00:00.000Z";
    expect(rowToResult({ status: "found", payload_json: JSON.stringify({ v: PAYLOAD_VERSION, payload: { kind: "translation", text: "a", alternatives: [] } }), fetched_at: at })).toMatchObject({ status: "found" });
    expect(rowToResult({ status: "found", payload_json: JSON.stringify({ v: 0, payload: {} }), fetched_at: at })).toBeNull();
    expect(rowToResult({ status: "found", payload_json: "{", fetched_at: at })).toBeNull();
    expect(rowToResult({ status: "not_found", payload_json: null, fetched_at: at })).toEqual({ status: "not_found", fetchedAt: Date.parse(at) });
  });
});

function never(): never {
  throw new Error("unreachable");
}

describe("createDictionary", () => {
  it("a cached meaning is used as it is; an old 'not found' is not", async () => {
    const { dict } = setup({ cached: { status: "not_found", fetchedAt: NOW - 1000 } });
    expect(await dict.cached("taciturn", EN_ID)).toEqual({ status: "not_found" });
    const old = setup({ cached: { status: "not_found", fetchedAt: NOW - NOT_FOUND_RETRY_MS - 1 } });
    expect(await old.dict.cached("taciturn", EN_ID)).toBeNull();
  });

  it("asks the dictionary and keeps the answer", async () => {
    const { dict, deps, lookup } = setup();
    expect(await dict.fetchSlot("taciturn", EN_ID, signal())).toEqual(found);
    expect(lookup).toHaveBeenCalledWith("taciturn", "en", "id", expect.anything());
    expect(deps.cache.put).toHaveBeenCalledWith({ word: "taciturn", lang: "en", target_lang: "id", source: "mymemory" }, found);
  });

  it("offline or quota used up: no request at all", async () => {
    const offline = setup({ online: false });
    expect(await offline.dict.fetchSlot("a", EN_ID, signal())).toEqual({ status: "offline" });
    const quota = setup({ quota: true });
    expect(await quota.dict.fetchSlot("a", EN_ID, signal())).toEqual({ status: "quota" });
    expect(offline.lookup).not.toHaveBeenCalled();
    expect(quota.lookup).not.toHaveBeenCalled();
  });

  it("no answer marks the app offline; a used-up quota is remembered; neither is cached", async () => {
    const timeout = setup({ answer: async () => Promise.reject(new LookupError("timeout")) });
    expect(await timeout.dict.fetchSlot("a", EN_ID, signal())).toEqual({ status: "offline" });
    expect(timeout.deps.network.markOffline).toHaveBeenCalled();

    const quota = setup({ answer: async () => Promise.reject(new LookupError("quota", "q", NOW + 5000)) });
    expect(await quota.dict.fetchSlot("a", EN_ID, signal())).toEqual({ status: "quota" });
    expect(quota.deps.network.markQuota).toHaveBeenCalledWith("mymemory", NOW + 5000);
    expect(timeout.deps.cache.put).not.toHaveBeenCalled();
    expect(quota.deps.cache.put).not.toHaveBeenCalled();
  });

  it("a cancelled lookup stays cancelled", async () => {
    const { dict } = setup({ answer: async () => Promise.reject(new LookupError("aborted")) });
    await expect(dict.fetchSlot("a", EN_ID, signal())).rejects.toMatchObject({ kind: "aborted" });
  });
});

describe("createRateLimiter", () => {
  afterEach(() => vi.useRealTimers());

  it("at most one request a second; a cancelled one gives its turn away", async () => {
    vi.useFakeTimers({ now: 0 });
    const run = createRateLimiter(1000);
    const starts: number[] = [];
    const req = () => async () => void starts.push(Date.now());
    const a = run(signal(), req());
    const c = new AbortController();
    const b = run(c.signal, req());
    const d = run(signal(), req());
    await vi.advanceTimersByTimeAsync(0);
    c.abort();
    await expect(b).rejects.toMatchObject({ kind: "aborted" });
    await vi.advanceTimersByTimeAsync(3000);
    await Promise.all([a, d]);
    expect(starts).toEqual([0, 1000]);
  });
});

describe("sources", () => {
  it("which meanings each language gets, as 'Bahasa arti' says", () => {
    const pairs = (lang: string, l: "both" | "id" | "en") => slotsFor(lang, l).map((s) => `${s.label}:${s.source}:${s.from}>${s.to}`);
    expect(pairs("en", "both")).toEqual(["ID:mymemory:en>id", "EN:dictionaryapi:en>en"]);
    expect(pairs("en", "id")).toEqual(["ID:mymemory:en>id"]);
    expect(pairs("id", "both")).toEqual(["EN:mymemory:id>en"]);
    expect(pairs("id", "id")).toEqual([]);
    expect(pairs("fr", "both")).toEqual(["ID:mymemory:fr>id", "EN:mymemory:fr>en"]);
    expect(pairs("und", "both")).toEqual([]);
  });

  it("web dictionaries only on the allowed hosts", () => {
    expect(browserDictionaryUrl("kupu-kupu", "id")).toBe("https://kbbi.kemdikbud.go.id/entri/kupu-kupu");
    expect(browserDictionaryUrl("give up", "en")).toBe("https://dictionary.cambridge.org/dictionary/english/give-up");
    expect(browserDictionaryUrl("café", "fr")).toBe("https://en.wiktionary.org/wiki/caf%C3%A9");
  });

  it("pronunciations only from the allowlist, over https", () => {
    expect(allowedAudioUrl("//ssl.gstatic.com/dictionary/static/sounds/x.mp3")).toBe("https://ssl.gstatic.com/dictionary/static/sounds/x.mp3");
    expect(allowedAudioUrl("https://api.dictionaryapi.dev/media/pronunciations/en/hello-uk.mp3")).toBeTruthy();
    expect(allowedAudioUrl("https://ssl.gstatic.com/other/x.mp3")).toBeUndefined();
    expect(allowedAudioUrl("http://api.dictionaryapi.dev/media/x.mp3")).toBeUndefined();
    expect(allowedAudioUrl("https://api.dictionaryapi.dev.evil.example/x.mp3")).toBeUndefined();
    expect(allowedAudioUrl("")).toBeUndefined();
  });

  it("a quota without a stated time is back at midnight UTC", () => {
    expect(nextUtcMidnight(Date.UTC(2026, 11, 21, 15, 30))).toBe(Date.UTC(2026, 11, 22));
  });
});
