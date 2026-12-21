import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMeaningLanguages } from "../vocabSettings";
import { resolveBase, type BaseMode, type BaseRelation } from "./baseForm";
import { dictionary } from "./dictionary";
import { canFetch, type Dictionary, type SlotState } from "./lookup";
import { onCacheWritten } from "./dictionaryCache";
import { loadQuota, useOnline } from "./network";
import { slotsFor } from "./sources";
import { LookupError, type LookupSlot } from "./types";

/** Wait after a selection before asking a dictionary (CLAUDE.md: ~300 ms after letting go). */
export const LOOKUP_DELAY_MS = 300;

/** The base word of an inflected form ("went" → "go") and its English definitions. */
export interface BaseMeaning {
  /** The word looked up ("went"). */
  of: string;
  word: string;
  relation: BaseRelation;
  /** "replace": the base word's definitions are shown; "info": only the "→" line. */
  mode: BaseMode;
  /** The base word's definitions ("replace" only; "info" doesn't load them). */
  state: SlotState;
}

export interface MeaningSlot {
  slot: LookupSlot;
  state: SlotState;
  /** English definitions that only point to another word: that word's (CLAUDE.md "Bentuk turunan kata"). */
  base?: BaseMeaning;
}

interface Options {
  /** Ask the dictionaries by itself when nothing is cached (the selection popup); else only on `search`. */
  auto: boolean;
  /** Show the base word of an inflected form (default). Off for a base word shown itself: one level only. */
  followBase?: boolean;
  delayMs?: number;
}

/**
 * The meanings of a word (normalized) in language `lang`, as the setting "Bahasa arti" asks:
 * from the cache at once, then (with `auto`, or on `search`) from the dictionaries. A new word
 * cancels the requests still running for the last one.
 */
export function useMeaning(word: string | null, lang: string | null, { auto, delayMs = LOOKUP_DELAY_MS, followBase = true }: Options, dict: Dictionary = dictionary) {
  const [languages] = useMeaningLanguages();
  const online = useOnline();
  const slots = useMemo(() => (word && lang ? slotsFor(lang, languages) : []), [word, lang, languages]);
  const [states, setStates] = useState<SlotState[]>([]);
  const statesRef = useRef(states);
  const controller = useRef<AbortController | null>(null);
  // The base word's state, for the word it belongs to ("go" for "went").
  const [baseState, setBaseState] = useState<{ word: string; state: SlotState } | null>(null);
  const baseRef = useRef(baseState);
  // Whether the dictionary was asked for this word's definitions here (then its base may be too).
  const asked = useRef(false);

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
      if (slot.source === "dictionaryapi") asked.current = true;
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
    asked.current = false;
    baseRef.current = null;
    setBaseState(null);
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

  // Definitions that only point to another word: that word's too, from the cache, else from
  // the dictionary when this word's definitions were asked for (one level only; the base's own
  // pointers are not followed).
  const enIndex = slots.findIndex((sl) => sl.source === "dictionaryapi");
  const enState = enIndex >= 0 ? states[enIndex] : undefined;
  const form = useMemo(
    () =>
      followBase && word && (enState?.status === "found" || enState?.status === "not_found")
        ? resolveBase(word, enState)
        : null,
    [followBase, word, enState],
  );
  // Only a base word that stands for the word has its definitions loaded (an "info" one is a line).
  const baseWord = form?.mode === "replace" ? form.base : null;
  const enSlot = enIndex >= 0 ? slots[enIndex] : null;

  const setBase = useCallback((c: AbortController, w: string, state: SlotState) => {
    if (c.signal.aborted) return;
    const next = { word: w, state };
    baseRef.current = next;
    setBaseState(next);
  }, []);

  const fetchBase = useCallback(
    (c: AbortController, w: string, slot: LookupSlot) => {
      setBase(c, w, { status: "loading" });
      dict.fetchSlot(w, slot, c.signal).then(
        (s) => setBase(c, w, s),
        (err: unknown) => {
          if (err instanceof LookupError && err.kind === "aborted") return;
          setBase(c, w, { status: "error", message: err instanceof Error ? err.message : String(err) });
        },
      );
    },
    [dict, setBase],
  );

  useEffect(() => {
    const c = controller.current;
    if (!baseWord || !enSlot || !c) return;
    if (baseRef.current?.word === baseWord) return;
    setBase(c, baseWord, { status: "loading" });
    void dict.cached(baseWord, enSlot).then((s) => {
      if (c.signal.aborted || baseRef.current?.word !== baseWord) return;
      if (s) setBase(c, baseWord, s);
      else if (auto || asked.current) fetchBase(c, baseWord, enSlot);
      else setBase(c, baseWord, { status: "missing" });
    });
  }, [baseWord, enSlot, auto, dict, setBase, fetchBase]);

  // The base word's definitions fetched elsewhere show here too.
  useEffect(() => {
    if (!baseWord || !enSlot) return;
    return onCacheWritten((key) => {
      const c = controller.current;
      if (!c || key.word !== baseWord || key.lang !== enSlot.from || key.target_lang !== enSlot.to || key.source !== enSlot.source) return;
      if (baseRef.current?.word !== baseWord || baseRef.current.state.status === "loading") return;
      void dict.cached(baseWord, enSlot).then((s) => s && setBase(c, baseWord, s));
    });
  }, [baseWord, enSlot, dict, setBase]);

  /** "Cari arti": asks for every meaning not known yet (not found ones wait their 7 days). */
  const search = useCallback(() => {
    const c = controller.current;
    if (!c || !word) return;
    statesRef.current.forEach((s, i) => {
      if (canFetch(s) || s.status === "quota") fetchInto(c, word, i, slots[i]);
    });
    const b = baseRef.current;
    if (b && enSlot && canFetch(b.state)) fetchBase(c, b.word, enSlot);
  }, [word, slots, enSlot, fetchInto, fetchBase]);

  const views: MeaningSlot[] = slots.map((slot, i) => {
    const state = states[i] ?? { status: "loading" };
    if (i !== enIndex || !form || !word) return { slot, state };
    // Until the base's state is read, it is loading (not the pointer shown for a moment).
    const b: SlotState =
      form.mode === "info" ? { status: "missing" } : baseState?.word === form.base ? baseState.state : { status: "loading" };
    return { slot, state, base: { of: word, word: form.base, relation: form.relation, mode: form.mode, state: b } };
  });
  const loadsBase = (v: MeaningSlot) => v.base?.mode === "replace";
  const searchable = views.some((v) => canFetch(v.state) || (loadsBase(v) && canFetch(v.base!.state)));
  const busy = views.some((v) => v.state.status === "loading" || (loadsBase(v) && v.base!.state.status === "loading"));
  return { slots: views, search, searchable, busy, online };
}
