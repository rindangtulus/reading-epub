import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { IconClose, IconTrash } from "../../lib/icons";
import { SegmentedControl } from "../../lib/SegmentedControl";
import { normalizeNote } from "../highlights/highlightsRepo";
import { placePopup, type Box } from "../highlights/popupPlacement";
import { useDebouncedSave, type SaveStatus } from "../highlights/useDebouncedSave";
import { BrowserButton, FullMeaning } from "./dictionary/MeaningView";
import { useMeaning } from "./dictionary/useMeaning";
import { WORD_CARD_ATTR } from "./useWordCard";
import { VOCAB_STATUS_LABELS, VOCAB_STATUSES, type VocabStatus, type VocabWord } from "./vocabRepo";

/** Time after the last key press before "Catatanku" is saved (ms). */
export const WORD_NOTE_SAVE_DELAY = 300;

interface WordCardProps {
  anchor: Box;
  word: VocabWord;
  onStatus(status: VocabStatus): Promise<void>;
  /** Saves "Catatanku"; null when it is empty. */
  onSaveNote(note: string | null): Promise<void>;
  onDelete(): Promise<void>;
  onClose(): void;
}

const NOTE_STATUS: Readonly<Record<SaveStatus, string>> = {
  idle: "",
  pending: "",
  saving: "Menyimpan…",
  saved: "Tersimpan",
  error: "Catatan gagal disimpan. Coba lagi.",
};

const STATUS_OPTIONS = VOCAB_STATUSES.map((s) => ({ value: s, label: VOCAB_STATUS_LABELS[s] }));

const smallButton =
  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-body font-medium transition-colors " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent";

/**
 * The card of a saved word (CLAUDE.md "Vocab"), opened by clicking an underlined word: the word,
 * its learning status, "Catatanku" (saved by itself while typing), how many places it was saved
 * from, its meanings from the cache ("Cari arti" asks the dictionaries for the missing ones),
 * "Buka di browser" and "Hapus kata" with a second step to confirm.
 */
export function WordCard({ anchor, word, onStatus, onSaveNote, onDelete, onClose }: WordCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden", left: 0, top: 0 });
  const [text, setText] = useState(word.user_note ?? "");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { status: noteStatus, flush } = useDebouncedSave(normalizeNote(text), onSaveNote, WORD_NOTE_SAVE_DELAY);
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
  const [asked, setAsked] = useState(false);
  const searching = asked && meaning.busy;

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
  useLayoutEffect(place, [place, confirming, error, noteStatus]);
  // Meanings come in after the card is placed: placed again when its size changes.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(place);
    observer.observe(el);
    return () => observer.disconnect();
  }, [place]);

  const close = () => {
    void flush();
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
      style={style}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation(); // the Reader's Esc steps come after this one
        if (confirming) setConfirming(false);
        else close();
      }}
      className="fixed z-40 flex max-h-[calc(100vh-16px)] w-[22rem] max-w-[calc(100vw-16px)] flex-col gap-3 overflow-y-auto rounded-lg border border-line bg-panel p-3 text-ink shadow-lg"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="min-w-0 text-lg font-semibold break-words">{word.word}</h2>
          {word.lang !== "und" && (
            <span className="shrink-0 text-caption font-medium text-muted uppercase" title="Bahasa buku">
              {word.lang}
            </span>
          )}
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

      <label className="flex flex-col gap-1">
        <span className="text-caption font-medium text-muted">Catatanku</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder="Tulis arti atau catatan…"
          className="w-full resize-y rounded-md border border-line bg-app px-2.5 py-2 text-body text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
        />
      </label>

      <div className="flex items-center justify-between gap-2 text-caption text-muted">
        <span className="tabular-nums">{word.contexts} konteks</span>
        <span
          role={noteStatus === "error" ? "alert" : "status"}
          className={noteStatus === "error" ? "text-red-600" : ""}
        >
          {NOTE_STATUS[noteStatus]}
        </span>
      </div>

      {meaning.slots.length > 0 && <FullMeaning slots={meaning.slots} online={meaning.online} />}

      {error && (
        <p role="alert" className="text-caption text-red-600">
          {error}
        </p>
      )}

      {confirming ? (
        <div className="flex flex-col gap-2 rounded-md border border-line bg-app p-2.5">
          <p className="text-body">
            Hapus kata ini beserta {word.contexts} konteks dan catatannya dari semua buku?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirming(false)}
              className={`${smallButton} border border-line hover:bg-panel`}
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => void run(onDelete, "Kata gagal dihapus. Coba lagi.")}
              className={`${smallButton} bg-red-700 text-white hover:bg-red-800`}
            >
              Hapus
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {(meaning.searchable || searching) && (
              <>
                <button
                  type="button"
                  disabled={!meaning.online || searching}
                  onClick={() => {
                    setAsked(true);
                    meaning.search();
                  }}
                  aria-describedby={meaning.online ? undefined : "word-card-offline"}
                  className={`${smallButton} border border-line hover:bg-app disabled:cursor-not-allowed disabled:text-muted`}
                >
                  {searching ? "Mencari…" : "Cari arti"}
                </button>
                {!meaning.online && (
                  <span id="word-card-offline" className="text-caption text-muted">
                    Butuh internet
                  </span>
                )}
              </>
            )}
            {word.lang !== "und" && <BrowserButton word={word.word} lang={word.lang} />}
          </span>
          <button type="button" onClick={() => setConfirming(true)} className={`${smallButton} shrink-0 whitespace-nowrap text-ink hover:bg-app`}>
            <IconTrash width={16} height={16} />
            Hapus kata
          </button>
        </div>
      )}
    </div>
  );
}
