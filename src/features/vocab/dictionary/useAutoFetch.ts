import { useEffect } from "react";
import { onVocabChanged, listAllVocab } from "../vocabRepo";
import { useAutoFetchSetting, useMeaningLanguages } from "../vocabSettings";
import { resolveBase } from "./baseForm";
import { baseTasks, pendingTasks, runAutoFetch, uniqueTasks, type EnglishAnswer } from "./autoFetch";
import { dictionary } from "./dictionary";
import { getCachedMany, listSavedWordCache, listSavedWordMeanings } from "./dictionaryCache";
import { isOnline, loadQuota, quotaExhausted, useOnline } from "./network";
import { MIN_GAP_MS, wait } from "./rateLimit";

/** What failed in this session is not fetched again by itself. */
const failed = new Set<string>();

/**
 * Runs "Ambil arti otomatis saat online" while the setting is on and the app is online: a pass
 * when it starts (app opened, setting switched on, back online) and again after a word is saved.
 * Switching it off or going offline stops it at once.
 */
export function useAutoFetch() {
  const [enabled] = useAutoFetchSetting();
  const [languages] = useMeaningLanguages();
  const online = useOnline();

  useEffect(() => {
    if (!enabled || !online) return;
    const controller = new AbortController();
    let running = false;
    let again = false;
    const pass = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        let first = true;
        let made = 0;
        do {
          if (!first) await wait(MIN_GAP_MS, controller.signal);
          first = false;
          again = false;
          await loadQuota();
          const { end, requests } = await runAutoFetch(
            {
              tasks: async () => {
                const [words, cache, meanings] = await Promise.all([listAllVocab(), listSavedWordCache(), listSavedWordMeanings()]);
                // Inflected forms: their base words come after the saved words.
                const english: EnglishAnswer[] = [
                  ...meanings
                    .filter((m) => m.source === "dictionaryapi" && m.lang === "en")
                    .map((m) => ({ word: m.word, english: { status: "found" as const, payload: m.payload } })),
                  ...cache
                    .filter((r) => r.source === "dictionaryapi" && r.lang === "en" && r.status === "not_found")
                    .map((r) => ({ word: r.word, english: { status: "not_found" as const } })),
                ];
                const bases = english.map((e) => resolveBase(e.word, e.english)?.base).filter((b): b is string => !!b);
                const cachedBases = await getCachedMany(bases, { lang: "en", target_lang: "en", source: "dictionaryapi" });
                const now = Date.now();
                return uniqueTasks([...pendingTasks(words, cache, languages, now), ...baseTasks(english, cachedBases, languages, now)]);
              },
              fetchSlot: (word, slot, signal) => dictionary.fetchSlot(word, slot, signal),
              isOnline: () => isOnline(),
              quotaExhausted: (source) => quotaExhausted(source),
              wait,
            },
            controller.signal,
            failed,
          );
          if (requests) console.info(`Ambil arti otomatis: ${requests} request (${end}).`);
          if (end !== "done") break;
          // Meanings just fetched may point to base words: another pass picks them up.
          made = requests;
        } while ((again || made > 0) && !controller.signal.aborted);
      } catch (err) {
        if (!controller.signal.aborted) console.error("Ambil arti otomatis gagal", err);
      } finally {
        running = false;
      }
    };
    void pass();
    const off = onVocabChanged(() => void pass());
    return () => {
      off();
      controller.abort();
    };
  }, [enabled, online, languages]);
}
