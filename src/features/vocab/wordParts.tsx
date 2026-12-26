import { useEffect, useId, useState } from "react";
import { IconArrowLeft, IconTrash } from "../../lib/icons";
import { normalizeNote } from "../highlights/highlightsRepo";
import { useDebouncedSave, type SaveStatus } from "../highlights/useDebouncedSave";
import { audioOf, BrowserButton, FullMeaning, PronounceButton } from "./dictionary/MeaningView";
import { useMeaning } from "./dictionary/useMeaning";
import { formatCount } from "../../lib/format";

/** Time after the last key press before "Catatanku" is saved (ms). */
export const WORD_NOTE_SAVE_DELAY = 300;

const NOTE_STATUS: Readonly<Record<SaveStatus, string>> = {
  idle: "",
  pending: "",
  saving: "Menyimpan…",
  saved: "Tersimpan",
  error: "Catatan gagal disimpan. Coba lagi.",
};

export const wordButton =
  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-body font-medium transition-colors " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent";

/**
 * "Catatanku" (the single `vocab.user_note`, CLAUDE.md "Data"): saved by itself while typing.
 * `flushRef` gets a function that saves at once (before the view closes).
 */
export function NoteField({
  note,
  onSave,
  aside,
  rows = 3,
  flushRef,
}: {
  note: string | null;
  onSave(note: string | null): Promise<void>;
  /** Shown left of the save status (the word card's "N konteks"). */
  aside?: React.ReactNode;
  rows?: number;
  flushRef?: React.RefObject<(() => Promise<void>) | null>;
}) {
  const [text, setText] = useState(note ?? "");
  const { status, flush } = useDebouncedSave(normalizeNote(text), onSave, WORD_NOTE_SAVE_DELAY);
  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = flush;
    return () => {
      flushRef.current = null; // the hook itself saves what is pending when it unmounts
    };
  }, [flush, flushRef]);
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        <span className="text-caption font-medium text-muted">Catatanku</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={rows}
          placeholder="Tulis arti atau catatan…"
          className="w-full resize-y rounded-md border border-line bg-app px-2.5 py-2 text-body text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
        />
      </label>
      <div className="flex min-h-5 items-center justify-between gap-2 text-caption text-muted">
        <span className="tabular-nums">{aside}</span>
        <span role={status === "error" ? "alert" : "status"} className={status === "error" ? "text-error" : ""}>
          {NOTE_STATUS[status]}
        </span>
      </div>
    </div>
  );
}

/** "Cari arti" (disabled offline, "Butuh internet") and "Buka di browser". */
export function MeaningActions({ word, lang, meaning }: { word: string; lang: string; meaning: ReturnType<typeof useMeaning> }) {
  const [asked, setAsked] = useState(false);
  const searching = asked && meaning.busy;
  const offlineId = useId();
  return (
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
            aria-describedby={meaning.online ? undefined : offlineId}
            className={`${wordButton} border border-line hover:bg-app disabled:cursor-not-allowed disabled:text-muted`}
          >
            {searching ? "Mencari…" : "Cari arti"}
          </button>
          {!meaning.online && (
            <span id={offlineId} className="text-caption text-muted">
              Butuh internet
            </span>
          )}
        </>
      )}
      {lang !== "und" && <BrowserButton word={word} lang={lang} />}
    </span>
  );
}

/** "Hapus kata" with a second step to confirm (Esc / "Batal" go back). */
export function DeleteWord({
  contexts,
  confirming,
  onConfirming,
  onDelete,
}: {
  contexts: number;
  confirming: boolean;
  onConfirming(on: boolean): void;
  onDelete(): void;
}) {
  if (!confirming) {
    return (
      <button type="button" onClick={() => onConfirming(true)} className={`${wordButton} shrink-0 whitespace-nowrap text-ink hover:bg-app`}>
        <IconTrash width={16} height={16} />
        Hapus kata
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line bg-app p-2.5">
      <p className="text-body">Hapus kata ini beserta {formatCount(contexts)} konteks dan catatannya dari semua buku?</p>
      <div className="flex justify-end gap-2">
        <button type="button" autoFocus onClick={() => onConfirming(false)} className={`${wordButton} border border-line hover:bg-panel`}>
          Batal
        </button>
        <button type="button" onClick={onDelete} className={`${wordButton} bg-error text-app hover:bg-error/90`}>
          Hapus
        </button>
      </div>
    </div>
  );
}

/**
 * "Lihat kata dasar": the base word of an inflected form whole (every definition, its own
 * pronunciation, "Cari arti" and "Buka di browser"), with a way back to the word ("← went").
 * Its own pointers to other words are not followed (one level only).
 */
export function BaseWordView({ word, from, onBack }: { word: string; from: string; onBack(): void }) {
  const meaning = useMeaning(word, "en", { auto: false, followBase: false });
  return (
    <section aria-label={`Kata dasar: ${word}`} className="flex flex-col gap-3">
      <button
        type="button"
        onClick={onBack}
        // The button that opened this view is gone: the focus stays in the card (Esc goes back).
        autoFocus
        aria-label={`Kembali ke ${from}`}
        className="-ml-1 inline-flex items-center gap-1 self-start rounded px-1 py-0.5 text-caption font-medium text-muted hover:bg-app hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        <IconArrowLeft width={14} height={14} />
        {from}
      </button>
      <div className="flex min-w-0 items-baseline gap-2">
        <h3 className="min-w-0 text-title break-words">{word}</h3>
        <span className="shrink-0 text-caption font-medium text-muted uppercase">en</span>
        <span className="shrink-0 self-center">
          <PronounceButton word={word} lang="en" audio={audioOf(meaning.slots)} />
        </span>
      </div>
      {meaning.slots.length > 0 && <FullMeaning slots={meaning.slots} expanded />}
      <MeaningActions word={word} lang="en" meaning={meaning} />
    </section>
  );
}
