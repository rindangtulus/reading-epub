import { getCached, putCached } from "./dictionaryCache";
import { freeDictionaryProvider } from "./freeDictionary";
import { getWithTimeout, pluginFetch } from "./http";
import { createDictionary } from "./lookup";
import { myMemoryProvider } from "./myMemory";
import { isOnline, markOffline, markOnline, markQuota, quotaExhausted } from "./network";
import { createRateLimiter } from "./rateLimit";
import { allowedAudioUrl } from "./sources";
import { LookupError } from "./types";

const limiters = { dictionaryapi: createRateLimiter(), mymemory: createRateLimiter() };

/** The app's dictionaries: Free Dictionary API and MyMemory, over tauri-plugin-http. */
export const dictionary = createDictionary({
  providers: { dictionaryapi: freeDictionaryProvider(), mymemory: myMemoryProvider() },
  cache: { get: getCached, put: putCached },
  network: { isOnline: () => isOnline(), markOffline: () => markOffline(), markOnline, quotaExhausted: (s) => quotaExhausted(s), markQuota: (s, u) => markQuota(s, u) },
  limiters,
  now: Date.now,
});

/** Pronunciations downloaded in this session: played again without asking again. */
const audioBlobs = new Map<string, string>();
/** Pronunciations that turned out missing (the host answers with a page, not a sound). */
const audioMissing = new Set<string>();

export const AUDIO_MISSING = "Audio tidak tersedia.";

/**
 * Whether the dictionary's pronunciation at `url` can be played: allowed, not found missing, and
 * downloaded already or the app is online.
 */
export function canPlayAudio(url: string | undefined): boolean {
  const allowed = url ? allowedAudioUrl(url) : undefined;
  if (!allowed || audioMissing.has(allowed)) return false;
  return audioBlobs.has(allowed) || isOnline();
}

/**
 * Plays a pronunciation: downloaded through tauri-plugin-http (only from the allowlist) as a
 * blob, then played from a blob: URL (the CSP allows media from blob: only). One that is missing
 * is not asked for again in this session.
 */
export async function playPronunciation(url: string, signal: AbortSignal): Promise<void> {
  const allowed = allowedAudioUrl(url);
  if (!allowed || audioMissing.has(allowed)) throw new LookupError("http", AUDIO_MISSING);
  let blobUrl = audioBlobs.get(allowed);
  if (!blobUrl) {
    if (!isOnline()) throw new LookupError("offline", "Butuh internet.");
    const download = async () => {
      const res = await getWithTimeout(allowed, signal, pluginFetch);
      const type = res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
      if (!res.ok || !type.startsWith("audio/")) {
        await res.body?.cancel().catch(() => {});
        audioMissing.add(allowed);
        throw new LookupError("http", AUDIO_MISSING);
      }
      const blob = await res.blob();
      return blob.type ? blob : new Blob([blob], { type });
    };
    // Audio from the Free Dictionary API counts as a request to it.
    const blob = allowed.startsWith("https://api.dictionaryapi.dev/")
      ? await limiters.dictionaryapi(signal, download)
      : await download();
    markOnline();
    blobUrl = URL.createObjectURL(blob);
    audioBlobs.set(allowed, blobUrl);
  }
  await new Audio(blobUrl).play();
}
