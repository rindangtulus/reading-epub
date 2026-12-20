import { isFresh, type CacheKey, type CachedResult } from "./dictionaryCache";
import { LookupError, type DictPayload, type DictSource, type DictionaryProvider, type LookupSlot } from "./types";

/** What is known of one meaning of a word, as shown. */
export type SlotState =
  | { status: "loading" }
  | { status: "found"; payload: DictPayload }
  | { status: "not_found" }
  /** Nothing cached, and nothing asked (no lookup was wanted). */
  | { status: "missing" }
  | { status: "offline" }
  | { status: "quota" }
  | { status: "error"; message: string };

export interface DictionaryDeps {
  providers: Record<DictSource, DictionaryProvider>;
  cache: {
    get(key: CacheKey): Promise<CachedResult | null>;
    put(key: CacheKey, result: { status: "found"; payload: DictPayload } | { status: "not_found" }): Promise<void>;
  };
  network: {
    isOnline(): boolean;
    markOffline(): void;
    markOnline(): void;
    quotaExhausted(source: DictSource): boolean;
    markQuota(source: DictSource, until?: number): void;
  };
  /** One per dictionary: at most 1 request per second (rateLimit.ts). */
  limiters: Record<DictSource, <T>(signal: AbortSignal, request: () => Promise<T>) => Promise<T>>;
  now(): number;
}

export const keyOf = (word: string, slot: LookupSlot): CacheKey => ({
  word,
  lang: slot.from,
  target_lang: slot.to,
  source: slot.source,
});

/**
 * Looking words up: the cache first (instant, also offline), then the dictionary when asked.
 * Found meanings are kept for good, "not found" for 7 days; failures are not kept.
 */
export function createDictionary(deps: DictionaryDeps) {
  /** The cached meaning, if still good; null when the dictionary has to be asked. */
  async function cached(word: string, slot: LookupSlot): Promise<SlotState | null> {
    let hit: CachedResult | null = null;
    try {
      hit = await deps.cache.get(keyOf(word, slot));
    } catch (err) {
      console.error("Dictionary cache not read", err);
    }
    if (!hit || !isFresh(hit, deps.now())) return null;
    return hit.status === "found" ? { status: "found", payload: hit.payload } : { status: "not_found" };
  }

  /** Asks the dictionary (never twice a second), and keeps what it says. */
  async function fetchSlot(word: string, slot: LookupSlot, signal: AbortSignal): Promise<SlotState> {
    const { network } = deps;
    if (!network.isOnline()) return { status: "offline" };
    if (network.quotaExhausted(slot.source)) return { status: "quota" };
    const provider = deps.providers[slot.source];
    try {
      const result = await deps.limiters[slot.source](signal, () => provider.lookup(word, slot.from, slot.to, signal));
      network.markOnline();
      await deps.cache.put(keyOf(word, slot), result).catch((err: unknown) => console.error("Dictionary cache not written", err));
      return result.status === "found" ? { status: "found", payload: result.payload } : { status: "not_found" };
    } catch (err) {
      if (!(err instanceof LookupError)) return { status: "error", message: err instanceof Error ? err.message : String(err) };
      switch (err.kind) {
        case "aborted":
          throw err;
        case "offline":
        case "timeout":
          network.markOffline();
          return { status: "offline" };
        case "quota":
          network.markOnline();
          network.markQuota(slot.source, err.retryAt);
          return { status: "quota" };
        default:
          network.markOnline();
          return { status: "error", message: err.message };
      }
    }
  }

  return { cached, fetchSlot };
}

export type Dictionary = ReturnType<typeof createDictionary>;

/** A meaning that "Cari arti" can still try to get (not found ones wait their 7 days). */
export const canFetch = (s: SlotState) => s.status === "missing" || s.status === "offline" || s.status === "error";
