import { useEffect, useMemo, useRef, useState } from "react";
import { IconClose } from "../../lib/icons";
import { SegmentedControl } from "../../lib/SegmentedControl";
import { formatRelative } from "../library/listing";
import { audioOf, FullMeaning, PronounceButton, STATUS_TEXT } from "./dictionary/MeaningView";
import { useMeaning } from "./dictionary/useMeaning";
import { useSentenceTranslation } from "./dictionary/useSentenceTranslation";
import { STATUS_OPTIONS } from "./WordCard";
import type { VocabEntry } from "./vocabList";
import { deleteVocab, listContexts, onVocabChanged, setVocabNote, setVocabStatus, type VocabContext } from "./vocabRepo";
import { BaseWordView, DeleteWord, MeaningActions, NoteField, wordButton } from "./wordParts";
import { findOccurrences, wordIndex } from "./words";
import { formatCount } from "../../lib/format";

interface VocabDetailProps {
  entry: VocabEntry;
  onClose(): void;
  /** A context was clicked: open the Reader there. */
  onOpenContext(context: VocabContext): void;
  /** "Lihat kata dasar" of a base word saved in Vocab too: its details open (true); else false. */
  onOpenSaved(word: string, lang: string): boolean;
}

const dateFormat = new Intl.DateTimeFormat("id", { dateStyle: "medium" });

/**
 * A saved word in full (CLAUDE.md "Halaman Vocab"), beside the list: "Dengarkan", status,
 * "Catatanku", every meaning in the cache with "Cari arti" and "Buka di browser", every place it
 * was saved from (click: the Reader at that place; "Terjemahkan" per sentence) and "Hapus kata".
 */
export function VocabDetail({ entry, onClose, onOpenContext, onOpenSaved }: VocabDetailProps) {
  const word = entry.word;
  const meaning = useMeaning(word.word, word.lang === "und" ? null : word.lang, { auto: false });
  const [baseWord, setBaseWord] = useState<string | null>(null);
  const asideRef = useRef<HTMLElement>(null);
  const closeBase = () => {
    setBaseWord(null);
    asideRef.current?.focus();
  };
  const [contexts, setContexts] = useState<VocabContext[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const flushNote = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      listContexts(word.id).then(
        (rows) => live && setContexts(rows),
        (err: unknown) => console.error("Contexts not loaded", err),
      );
    void load();
    const off = onVocabChanged(() => void load());
    return () => {
      live = false;
      off();
    };
  }, [word.id]);

  // Another word: no half-confirmed delete carried over.
  useEffect(() => {
    setConfirming(false);
    setError(null);
  }, [word.id]);

  const run = async (action: () => Promise<unknown>, message: string) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      console.error(err);
      setError(message);
    }
  };

  return (
    <aside
      ref={asideRef}
      tabIndex={-1}
      aria-label={`Detail kata: ${word.word}`}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        if (confirming) setConfirming(false);
        else if (baseWord) closeBase();
        else {
          void flushNote.current?.();
          onClose();
        }
      }}
      className="flex h-full w-[26rem] max-w-[45vw] shrink-0 flex-col border-l outline-none border-line bg-panel"
    >
      <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h2 className="min-w-0 text-title break-words">{word.word}</h2>
          {word.lang !== "und" && (
            <span className="text-caption font-medium text-muted uppercase" title="Bahasa buku">
              {word.lang}
            </span>
          )}
          <span className="self-center">
            <PronounceButton word={word.word} lang={word.lang} audio={audioOf(meaning.slots)} />
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            void flushNote.current?.();
            onClose();
          }}
          aria-label="Tutup detail kata"
          title="Tutup (Esc)"
          className="-m-1 shrink-0 rounded-md p-1 text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          <IconClose width={18} height={18} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-3">
        <SegmentedControl
          label="Status belajar"
          options={STATUS_OPTIONS}
          value={word.status}
          onChange={(s) => {
            if (s !== word.status) void run(() => setVocabStatus(word.id, s), "Status gagal diganti. Coba lagi.");
          }}
        />

        <NoteField
          key={word.id}
          note={word.user_note}
          onSave={async (note) => {
            await setVocabNote(word.id, note);
          }}
          flushRef={flushNote}
        />

        <section aria-label="Arti" className="flex flex-col gap-3">
          {baseWord ? (
            <BaseWordView word={baseWord} from={word.word} onBack={closeBase} />
          ) : (
            <>
              {meaning.slots.length > 0 && (
                <FullMeaning
                  slots={meaning.slots}
                  onShowBase={(base) => {
                    if (!onOpenSaved(base, "en")) setBaseWord(base);
                  }}
                />
              )}
              <MeaningActions word={word.word} lang={word.lang} meaning={meaning} />
            </>
          )}
        </section>

        <section aria-label="Konteks" className="flex flex-col gap-2">
          <h3 className="text-caption font-medium text-muted">
            Konteks{contexts ? ` (${formatCount(contexts.length)})` : ""}
          </h3>
          {contexts?.length === 0 && <p className="text-caption text-muted">Tidak ada konteks (bukunya sudah dihapus dari Library).</p>}
          <ul className="flex flex-col gap-2">
            {contexts?.map((c) => (
              <ContextItem key={c.id} context={c} word={word.word} lang={word.lang} onOpen={() => onOpenContext(c)} />
            ))}
          </ul>
        </section>

        {error && (
          <p role="alert" className="text-caption text-error">
            {error}
          </p>
        )}

        <div className="mt-auto border-t border-line pt-3">
          <DeleteWord
            contexts={word.contexts}
            confirming={confirming}
            onConfirming={setConfirming}
            onDelete={() => void run(() => deleteVocab(word.id).then(onClose), "Kata gagal dihapus. Coba lagi.")}
          />
        </div>
      </div>
    </aside>
  );
}

/** The sentence with the saved word in bold. */
function Sentence({ text, word, lang }: { text: string; word: string; lang: string }) {
  const parts = useMemo(() => {
    const found = findOccurrences(text, wordIndex([word], lang));
    const out: Array<{ text: string; mark: boolean }> = [];
    let at = 0;
    for (const o of found) {
      if (o.start > at) out.push({ text: text.slice(at, o.start), mark: false });
      out.push({ text: text.slice(o.start, o.end), mark: true });
      at = o.end;
    }
    if (at < text.length) out.push({ text: text.slice(at), mark: false });
    return out;
  }, [text, word, lang]);
  return (
    <>
      {parts.map((p, i) =>
        p.mark ? (
          <strong key={i} className="font-semibold">
            {p.text}
          </strong>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

function ContextItem({ context, word, lang, onOpen }: { context: VocabContext; word: string; lang: string; onOpen(): void }) {
  const translation = useSentenceTranslation(context.sentence, lang);
  const t = translation.state;
  const meta = [context.book_title, context.chapter_title, dateFormat.format(new Date(context.created_at))].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-col gap-1.5 rounded-md border border-line bg-app px-3 py-2">
      <button
        type="button"
        onClick={onOpen}
        title="Buka di Reader, di tempat ini"
        className="flex flex-col gap-1 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="text-body leading-6">
          <Sentence text={context.sentence} word={word} lang={lang} />
        </span>
        <span className="text-caption text-muted" title={formatRelative(context.created_at)}>
          {meta}
        </span>
      </button>
      {translation.available && (
        <div className="flex flex-col gap-1">
          {t?.status === "found" && t.payload.kind === "translation" ? (
            <p lang="id" className="border-l-2 border-line pl-2 text-body text-muted italic">
              {t.payload.text}
            </p>
          ) : t?.status === "loading" ? (
            <span className="h-4 w-3/4 animate-pulse rounded bg-line motion-reduce:animate-none" aria-label="Menerjemahkan…" />
          ) : (
            <span className="flex flex-wrap items-center gap-x-2">
              <button
                type="button"
                disabled={!translation.online}
                onClick={translation.translate}
                title={translation.online ? "Terjemahkan kalimat ini ke bahasa Indonesia (memakai kuota MyMemory)" : "Butuh internet"}
                className={`${wordButton} -ml-1 px-1.5 py-0.5 text-caption text-ink hover:bg-panel disabled:cursor-not-allowed disabled:text-muted`}
              >
                Terjemahkan
              </button>
              {!translation.online && <span className="text-caption text-muted">Butuh internet</span>}
              {t && t.status !== "found" && (
                <span className="text-caption text-muted">
                  {t.status === "not_found" ? "Terjemahan tidak ditemukan" : STATUS_TEXT[t.status]}
                </span>
              )}
            </span>
          )}
        </div>
      )}
    </li>
  );
}
