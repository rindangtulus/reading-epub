import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMeaningLanguages } from "../vocabSettings";
import { dictionary } from "./dictionary";
import { canFetch, type Dictionary, type SlotState } from "./lookup";
import { onCacheWritten } from "./dictionaryCache";
import { loadQuota, useOnline } from "./network";
import { slotsFor } from "./sources";
import { LookupError, type LookupSlot } from "./types";

/** Wait after a selection before asking a dictionary (CLAUDE.md: ~300 ms after letting go). */
export const LOOKUP_DELAY_MS = 300;

export interface MeaningSlot {
  slot: LookupSlot;
  state: SlotState;
}

interface Options {
  /** Ask the dictionaries by itself when nothing is cached (the selection popup); else only on `search`. */
  auto: boolean;
  delayMs?: number;
}

/**
 * The meanings of a word (normalized) in language `lang`, as the setting "Bahasa arti" asks:
 * from the cache at once, then (with `auto`, or on `search`) from the dictionaries. A new word
 * cancels the requests still running for the last one.
 */
export function useMeaning(word: string | null, lang: string | null, { auto, delayMs = LOOKUP_DELAY_MS }: Options, dict: Dictionary = dictionary) {
  const [languages] = useMeaningLanguages();
  const online = useOnline();
  const slots = useMemo(() => (word && lang ? slotsFor(lang, languages) : []), [word, lang, languages]);
  const [states, setStates] = useState<SlotState[]>([]);
  const statesRef = useRef(states);
  const controller = useRef<AbortController | null>(null);

  const setAt = useCallback((c: AbortController, i: number, s: SlotState) => {
    if (c.signal.aborted) return;
    setStates((prev) => {
      const next = [...prev];
      next[i] = s;
      statesRef.current = next;
      return next;
    });
  }, []);

  const fetchInto = useCallback(
    (c: AbortController, w: string, i: number, slot: LookupSlot) => {
      setAt(c, i, { status: "loading" });
      dict.fetchSlot(w, slot, c.signal).then(
        (s) => setAt(c, i, s),
        (err: unknown) => {
          if (err instanceof LookupError && err.kind === "aborted") return;
          setAt(c, i, { status: "error", message: err instanceof Error ? err.message : String(err) });
        },
      );
    },
    [dict, setAt],
  );

  // Coming back online asks again for what could not be fetched (when asking by itself).
  const retryKey = auto ? online : null;
  useEffect(() => {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    const initial: SlotState[] = slots.map(() => ({ status: "loading" }));
    statesRef.current = initial;
    setStates(initial);
    if (!word || !slots.length) return () => c.abort();
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      await loadQuota();
      const cached = await Promise.all(slots.map((s) => dict.cached(word, s)));
      if (c.signal.aborted) return;
      const todo: number[] = [];
      cached.forEach((s, i) => {
        if (s) setAt(c, i, s);
        else if (auto) todo.push(i);
        else setAt(c, i, { status: "missing" });
      });
      if (todo.length) timer = setTimeout(() => todo.forEach((i) => fetchInto(c, word, i, slots[i])), delayMs);
    })();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [word, slots, auto, delayMs, dict, setAt, fetchInto, retryKey]);

  // Meanings fetched elsewhere (another view, "Ambil arti otomatis") show here as they come in.
  useEffect(() => {
    if (!word || !slots.length) return;
    return onCacheWritten((key) => {
      const i = slots.findIndex((sl) => key.word === word && key.lang === sl.from && key.target_lang === sl.to && key.source === sl.source);
      const c = controller.current;
      if (i < 0 || !c || statesRef.current[i]?.status === "loading") return;
      void dict.cached(word, slots[i]).then((s) => s && setAt(c, i, s));
    });
  }, [word, slots, dict, setAt]);

  /** "Cari arti": asks for every meaning not known yet (not found ones wait their 7 days). */
  const search = useCallback(() => {
    const c = controller.current;
    if (!c || !word) return;
    statesRef.current.forEach((s, i) => {
      if (canFetch(s) || s.status === "quota") fetchInto(c, word, i, slots[i]);
    });
  }, [word, slots, fetchInto]);

  const views: MeaningSlot[] = slots.map((slot, i) => ({ slot, state: states[i] ?? { status: "loading" } }));
  const searchable = views.some((v) => canFetch(v.state));
  const busy = views.some((v) => v.state.status === "loading");
  return { slots: views, search, searchable, busy, online };
}
