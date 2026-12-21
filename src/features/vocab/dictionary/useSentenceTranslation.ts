import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dictionary } from "./dictionary";
import { onCacheWritten } from "./dictionaryCache";
import type { SlotState } from "./lookup";
import { useOnline } from "./network";
import { LookupError, type LookupSlot } from "./types";

/** The cache key of a sentence: its text with tidy spaces (case and punctuation kept). */
export const sentenceKey = (sentence: string) => sentence.replace(/\s+/gu, " ").trim();

/** Context sentences can be translated from these languages (to Indonesian). */
export const canTranslateSentence = (lang: string) => lang !== "id" && lang !== "und";

/**
 * "Terjemahkan kalimat konteks" (CLAUDE.md "Tampilan arti"): a context sentence in Indonesian
 * through MyMemory, only when asked (it uses more of the daily quota). Kept in the dictionary
 * cache, so it shows again at once, also offline.
 */
export function useSentenceTranslation(sentence: string, lang: string) {
  const key = useMemo(() => sentenceKey(sentence), [sentence]);
  const slot = useMemo<LookupSlot>(() => ({ label: "ID", source: "mymemory", from: lang, to: "id" }), [lang]);
  const [state, setState] = useState<SlotState | null>(null);
  const online = useOnline();
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    let live = true;
    setState(null);
    if (!key || !canTranslateSentence(lang)) return;
    const read = () =>
      void dictionary.cached(key, slot).then((s) => {
        if (live && s) setState(s);
      });
    read();
    const off = onCacheWritten((k) => {
      if (k.word === key && k.lang === slot.from && k.target_lang === "id" && k.source === "mymemory") read();
    });
    return () => {
      live = false;
      off();
      controller.current?.abort();
    };
  }, [key, lang, slot]);

  const translate = useCallback(() => {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setState({ status: "loading" });
    dictionary.fetchSlot(key, slot, c.signal).then(
      (s) => !c.signal.aborted && setState(s),
      (err: unknown) => {
        if (c.signal.aborted || (err instanceof LookupError && err.kind === "aborted")) return;
        setState({ status: "error", message: err instanceof Error ? err.message : String(err) });
      },
    );
  }, [key, slot]);

  return { state, translate, online, available: canTranslateSentence(lang) };
}
