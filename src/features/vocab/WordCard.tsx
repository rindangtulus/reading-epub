import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { IconClose } from "../../lib/icons";
import { SegmentedControl } from "../../lib/SegmentedControl";
import { placePopup, type Box } from "../highlights/popupPlacement";
import { audioOf, FullMeaning, PronounceButton } from "./dictionary/MeaningView";
import { useMeaning } from "./dictionary/useMeaning";
import { WORD_CARD_ATTR } from "./useWordCard";
import { VOCAB_STATUS_LABELS, VOCAB_STATUSES, type VocabStatus, type VocabWord } from "./vocabRepo";
import { BaseWordView, DeleteWord, MeaningActions, NoteField } from "./wordParts";
import { formatCount } from "../../lib/format";

interface WordCardProps {
  anchor: Box;
  word: VocabWord;
  onStatus(status: VocabStatus): Promise<void>;
  /** Saves "Catatanku"; null when it is empty. */
  onSaveNote(note: string | null): Promise<void>;
  onDelete(): Promise<void>;
  onClose(): void;
}

export const STATUS_OPTIONS = VOCAB_STATUSES.map((s) => ({ value: s, label: VOCAB_STATUS_LABELS[s] }));

/**
 * The card of a saved word (CLAUDE.md "Vocab"), opened by clicking an underlined word: the word
 * with "Dengarkan", its learning status, "Catatanku" (saved by itself while typing), how many
 * places it was saved from, its meanings from the cache ("Cari arti" asks the dictionaries for
 * the missing ones), "Buka di browser" and "Hapus kata" with a second step to confirm.
 */
export function WordCard({ anchor, word, onStatus, onSaveNote, onDelete, onClose }: WordCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden", left: 0, top: 0 });
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // "Lihat kata dasar": the base word shown in place of the meanings.
  const [baseWord, setBaseWord] = useState<string | null>(null);
  const flushNote = useRef<(() => Promise<void>) | null>(null);
  // What had the focus when the card opened (the book page): it gets it back when the card
  // closes with the focus inside, rather than the focus falling back to the top of the window.
  const [opener] = useState(() => document.activeElement);
  useEffect(
    () => () => {
      const lost = document.activeElement === document.body || document.activeElement === null;
      if (lost && opener instanceof HTMLElement && opener.isConnected) opener.focus();
    },
    [opener],
  );

  // Meanings kept from earlier lookups show at once; the dictionaries are asked on "Cari arti".
  const meaning = useMeaning(word.word, word.lang === "und" ? null : word.lang, { auto: false });

  const place = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const { left, top } = placePopup(
      anchor,
      { width: el.offsetWidth, height: el.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    );
    setStyle((old) => (old.left === left && old.top === top && old.visibility !== "hidden" ? old : { left, top }));
  }, [anchor]);
  useLayoutEffect(place, [place, confirming, error, baseWord]);
  // Meanings come in after the card is placed: placed again when its size changes.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(place);
    observer.observe(el);
    return () => observer.disconnect();
  }, [place]);

  const close = () => {
    void flushNote.current?.();
    onClose();
  };

  const run = async (action: () => Promise<void>, message: string) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      console.error(err);
      setError(message);
    }
  };

  return (
    <div
      ref={ref}
      {...{ [WORD_CARD_ATTR]: "" }}
      role="dialog"
      aria-label={`Kata Vocab: ${word.word}`}
      tabIndex={-1}
      style={style}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation(); // the Reader's Esc steps come after this one
        if (confirming) setConfirming(false);
        else if (baseWord) {
          setBaseWord(null);
          ref.current?.focus();
        } else close();
      }}
      className="fixed z-40 flex outline-none max-h-[calc(100vh-16px)] w-[22rem] max-w-[calc(100vw-16px)] flex-col gap-3 overflow-y-auto rounded-lg border border-line bg-panel p-3 text-ink shadow-lg"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="min-w-0 text-title break-words">{word.word}</h2>
          {word.lang !== "und" && (
            <span className="shrink-0 text-caption font-medium text-muted uppercase" title="Bahasa buku">
              {word.lang}
            </span>
          )}
          <span className="shrink-0 self-center">
            <PronounceButton word={word.word} lang={word.lang} audio={audioOf(meaning.slots)} />
          </span>
        </div>
        <button
          type="button"
          onClick={close}
          aria-label="Tutup kartu kata"
          title="Tutup (Esc)"
          className="-m-1 shrink-0 rounded-md p-1 text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          <IconClose width={18} height={18} />
        </button>
      </div>

      <SegmentedControl
        label="Status belajar"
        options={STATUS_OPTIONS}
        value={word.status}
        onChange={(s) => {
          if (s !== word.status) void run(() => onStatus(s), "Status gagal diganti. Coba lagi.");
        }}
      />

      <NoteField note={word.user_note} onSave={onSaveNote} aside={`${formatCount(word.contexts)} konteks`} flushRef={flushNote} />

      {baseWord ? (
        <BaseWordView
          word={baseWord}
          from={word.word}
          onBack={() => {
            setBaseWord(null);
            ref.current?.focus();
          }}
        />
      ) : (
        meaning.slots.length > 0 && <FullMeaning slots={meaning.slots} onShowBase={setBaseWord} />
      )}

      {error && (
        <p role="alert" className="text-caption text-error">
          {error}
        </p>
      )}

      {confirming ? (
        <DeleteWord
          contexts={word.contexts}
          confirming
          onConfirming={setConfirming}
          onDelete={() => void run(onDelete, "Kata gagal dihapus. Coba lagi.")}
        />
      ) : (
        <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
          {baseWord ? <span /> : <MeaningActions word={word.word} lang={word.lang} meaning={meaning} />}
          <DeleteWord contexts={word.contexts} confirming={false} onConfirming={setConfirming} onDelete={() => {}} />
        </div>
      )}
    </div>
  );
}
