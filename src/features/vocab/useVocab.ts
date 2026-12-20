import type { LoadDetail, View } from "foliate-js/view.js";
import type { Overlayer } from "foliate-js/overlayer.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ThemeId } from "../settings/reading/themes";
import { noteIconAt } from "../highlights/noteMarker";
import { rangeOf, sentenceOfRange, textBlocks } from "./pageText";
import {
  deleteVocab,
  listVocab,
  saveWordContext,
  setVocabNote,
  setVocabStatus,
  type SaveResult,
  type VocabStatus,
  type VocabWord,
} from "./vocabRepo";
import {
  drawVocabUnderline,
  forgetMarks,
  markedWordAt,
  underlineColor,
  VOCAB_MARK_PREFIX,
  type MarkedWord,
  type UnderlineOptions,
} from "./vocabUnderline";
import { findOccurrences, normalizeWord, wordIndex } from "./words";

interface Source {
  events: EventTarget;
  getView(): View | null;
}

/** Text on a page to save as a word. */
export interface WordTarget {
  /** Section index (for the CFI and the chapter). */
  index: number;
  range: Range;
  text: string;
  /** The CFI when it is known already (a clicked highlight); else made from the range. */
  cfi?: string;
}

export type SaveOutcome = SaveResult | "no-word";

/** Shows the pointer cursor over a marked word (the overlayer itself takes no pointer events). */
const HOVER_ATTR = "data-vocab-hover";


/**
 * The saved words of the open book's language (CLAUDE.md "Vocab"): saving a selected word with
 * the place it was found, and its thin dashed underline at every place it occurs on the pages
 * shown (words marked "Hafal" have none). A click on an underlined word calls `onOpenWord`.
 */
export function useVocab(
  { events, getView }: Source,
  bookId: number,
  /** The book's language (bookLang); null until the book is open. */
  lang: string | null,
  theme: ThemeId,
  /** Setting "Garis bawah kata Vocab di halaman buku". */
  underline: boolean,
  onOpenWord: (word: MarkedWord & { doc: Document }) => void,
) {
  const [words, setWords] = useState<VocabWord[]>([]);
  const onOpenRef = useRef(onOpenWord);
  useEffect(() => {
    onOpenRef.current = onOpenWord;
  });

  useEffect(() => {
    setWords([]);
    if (!lang) return;
    let cancelled = false;
    listVocab(lang)
      .then((rows) => !cancelled && setWords(rows))
      .catch((err: unknown) => console.error("Vocab not loaded", err));
    return () => {
      cancelled = true;
    };
  }, [lang]);

  // What the pages show: the words to underline, by their normalized form.
  const marking = useMemo(() => {
    const shown = underline && lang ? words.filter((w) => w.status !== "known") : [];
    return {
      index: shown.length && lang ? wordIndex(shown.map((w) => w.word), lang) : null,
      ids: new Map(shown.map((w) => [w.word, w.id])),
      color: underlineColor(theme),
    };
  }, [words, lang, theme, underline]);
  const markingRef = useRef(marking);
  /** Keys of the marks drawn in each overlayer (a new one comes with every section shown). */
  const drawn = useRef(new WeakMap<Overlayer, string[]>());

  /** Takes a page's marks off and draws them again as `markingRef` says. */
  const drawPage = useCallback((doc: Document, overlayer: Overlayer) => {
    const old = drawn.current.get(overlayer) ?? [];
    for (const k of old) overlayer.remove(k);
    forgetMarks(doc, old);
    const { index, ids, color } = markingRef.current;
    const keys: string[] = [];
    drawn.current.set(overlayer, keys);
    if (!index) return;
    const vertical = (doc.defaultView?.getComputedStyle(doc.documentElement).writingMode ?? "").startsWith("vertical");
    for (const block of textBlocks(doc)) {
      for (const o of findOccurrences(block.text, index)) {
        const vocabId = ids.get(o.word);
        if (vocabId === undefined) continue;
        const key = `${VOCAB_MARK_PREFIX}${keys.length}`;
        const range = rangeOf(doc, block, o.start, o.end);
        const options: UnderlineOptions = { color, vertical, doc, key, vocabId, range };
        overlayer.add(key, range, drawVocabUnderline, options);
        keys.push(key);
      }
    }
  }, []);

  /** Draws the marks of every page shown now. */
  const drawShown = useCallback(() => {
    for (const c of getView()?.renderer?.getContents?.() ?? []) {
      if (c.overlayer) drawPage(c.doc, c.overlayer);
    }
  }, [getView, drawPage]);

  useEffect(() => {
    markingRef.current = marking;
    drawShown();
  }, [marking, drawShown]);

  useEffect(() => {
    // A section was rendered. Its overlayer is attached right after this event: draw then.
    const onCreateOverlay = (e: Event) => {
      const { index } = (e as CustomEvent<{ index: number }>).detail;
      queueMicrotask(() => {
        const c = getView()?.renderer?.getContents?.().find((x) => x.index === index);
        if (c?.overlayer && !drawn.current.has(c.overlayer)) drawPage(c.doc, c.overlayer);
      });
    };
    // A click on an underlined word opens its card. It runs before foliate-js' own click
    // handling (a capture listener), so a word inside a highlight opens the word, not the
    // highlight. Not after selecting text, on a note icon, or on a link (the link goes first).
    const onLoad = (e: Event) => {
      const { doc } = (e as CustomEvent<LoadDetail>).detail;
      const hit = (ev: MouseEvent) => {
        // Not `instanceof Element`: the target belongs to the book iframe, a different realm.
        const target = ev.target as Partial<Element> | null;
        const onLink = typeof target?.closest === "function" && !!target.closest("a[href]");
        if (onLink || noteIconAt(doc, ev.clientX, ev.clientY)) return null;
        return markedWordAt(doc, ev.clientX, ev.clientY);
      };
      const style = doc.createElement("style");
      style.textContent = `html[${HOVER_ATTR}], html[${HOVER_ATTR}] * { cursor: pointer; }`;
      doc.head?.append(style);
      doc.addEventListener("mousemove", (ev) => doc.documentElement.toggleAttribute(HOVER_ATTR, !!hit(ev)));
      doc.addEventListener(
        "click",
        (ev) => {
          if (ev.button !== 0 || !doc.getSelection()?.isCollapsed) return;
          const word = hit(ev);
          if (!word) return;
          ev.stopPropagation();
          onOpenRef.current({ ...word, doc });
        },
        true,
      );
    };
    events.addEventListener("create-overlay", onCreateOverlay);
    events.addEventListener("load", onLoad);
    return () => {
      events.removeEventListener("create-overlay", onCreateOverlay);
      events.removeEventListener("load", onLoad);
    };
  }, [events, getView, drawPage]);

  const replace = (row: VocabWord) => setWords((ws) => (ws.some((w) => w.id === row.id) ? ws.map((w) => (w.id === row.id ? row : w)) : [...ws, row]));

  /** Saves the text as a word with the place it was found (sentence, chapter, CFI). */
  const saveWord = useCallback(
    async (target: WordTarget, fallbackChapter: string | null): Promise<SaveOutcome> => {
      const view = getView();
      if (!view || !lang) throw new Error("Tidak ada buku yang terbuka.");
      const word = normalizeWord(target.text, lang);
      if (!word) return "no-word";
      const cfi = target.cfi ?? view.getCFI(target.index, target.range);
      let chapter = fallbackChapter;
      try {
        chapter = view.getProgressOf(target.index, target.range)?.tocItem?.label?.trim() || fallbackChapter;
      } catch {
        // keep the chapter of the page shown
      }
      const { word: row, result } = await saveWordContext({
        word,
        lang,
        book_id: bookId,
        cfi,
        sentence: sentenceOfRange(target.range, lang),
        chapter_title: chapter,
      });
      replace(row);
      return result;
    },
    [getView, lang, bookId],
  );

  const setStatus = useCallback(async (id: number, status: VocabStatus) => {
    const row = await setVocabStatus(id, status);
    if (row) replace(row);
  }, []);

  const setNote = useCallback(async (id: number, note: string | null) => {
    const row = await setVocabNote(id, note);
    if (row) replace(row);
  }, []);

  const removeWord = useCallback(async (id: number) => {
    await deleteVocab(id);
    setWords((ws) => ws.filter((w) => w.id !== id));
  }, []);

  return { words, saveWord, setStatus, setNote, removeWord };
}
