import { LookupError } from "./types";

/** A request gets this long before the app counts itself offline (CLAUDE.md: 5 seconds). */
export const REQUEST_TIMEOUT_MS = 5000;

/** `fetch` as tauri-plugin-http has it (the only way out of the app, to the allowlist). */
export type Fetcher = (url: string, init: { signal: AbortSignal; method?: string }) => Promise<Response>;

/** The plugin's fetch, loaded when first needed. */
export const pluginFetch: Fetcher = async (url, init) => {
  if (import.meta.env.VITE_TEST_HOOKS === "1") {
    // Test profile only (left out of normal builds): every dictionary request is logged, and
    // `offline = true` makes them fail as if there were no network.
    const w = window as unknown as { __readingEpubDict?: { log: string[]; offline: boolean } };
    const t = (w.__readingEpubDict ??= { log: [], offline: false });
    t.log.push(url);
    if (t.offline) throw new Error("error sending request (test: offline)");
  }
  const { fetch } = await import("@tauri-apps/plugin-http");
  return fetch(url, init);
};

/**
 * GET `url` with a timeout; aborted with `signal`. A request that fails before an answer comes
 * is "offline" (or "timeout"); `signal` aborted is "aborted".
 */
export async function getWithTimeout(
  url: string,
  signal: AbortSignal,
  fetcher: Fetcher,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  if (signal.aborted) throw new LookupError("aborted");
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    return await fetcher(url, { method: "GET", signal: controller.signal });
  } catch (err) {
    if (signal.aborted) throw new LookupError("aborted");
    if (timedOut) throw new LookupError("timeout", "Tidak ada jawaban dalam 5 detik.");
    throw new LookupError("offline", err instanceof Error ? err.message : String(err));
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

/** The JSON of an answer, or null when it isn't JSON. */
export async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}
