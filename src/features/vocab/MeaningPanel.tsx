import { useState } from "react";
import { audioOf, BrowserButton, CompactMeaning, FullMeaning, hasMore, PronounceButton } from "./dictionary/MeaningView";
import { useMeaning } from "./dictionary/useMeaning";
import { VOCAB_STATUS_LABELS, type VocabWord } from "./vocabRepo";
import { normalizeWord } from "./words";

interface MeaningPanelProps {
  /** The selected text (1–4 words). */
  text: string;
  /** The book's language (bookLang). */
  lang: string;
  /** The word as saved in Vocab, if it is. */
  saved?: VocabWord;
}

const linkButton =
  "rounded px-1.5 py-0.5 text-caption font-medium text-ink underline decoration-line underline-offset-2 hover:bg-app focus-visible:outline-2 focus-visible:outline-accent";

/**
 * ARTI in the selection popup (CLAUDE.md "Arti langsung saat menyeleksi kata"): the meaning of
 * the selected words without saving them, from the cache at once, then from the dictionaries.
 * Its size is fixed while it fills in; "Selengkapnya" opens everything.
 */
export function MeaningPanel({ text, lang, saved }: MeaningPanelProps) {
  const word = normalizeWord(text, lang);
  const { slots } = useMeaning(word || null, lang === "und" ? null : lang, { auto: true });
  const [expanded, setExpanded] = useState(false);
  const more = hasMore(slots);

  return (
    // w-0 + min-w-full: as wide as the buttons below, never wider.
    <section aria-label="Arti" aria-busy={slots.some((s) => s.state.status === "loading")} className="flex w-0 min-w-full flex-col gap-1.5 px-1.5 pt-1 pb-1.5">
      <div className="flex h-5 items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <span className="text-[11px] font-semibold tracking-wider text-muted uppercase">Arti</span>
          {word && <PronounceButton word={word} lang={lang} audio={audioOf(slots)} />}
          {saved && (
            <span className="truncate rounded-full bg-app px-2 text-caption text-muted" title="Status di Vocab">
              {VOCAB_STATUS_LABELS[saved.status]}
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {(more || expanded) && (
            <button type="button" className={linkButton} aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
              {expanded ? "Ringkas" : "Selengkapnya"}
            </button>
          )}
          {word && lang !== "und" && <BrowserButton word={word} lang={lang} label={lang === "id" ? "KBBI" : "Kamus web"} />}
        </span>
      </div>

      {saved?.user_note && (
        <p className="line-clamp-2 text-body leading-5">
          <span className="text-caption font-medium text-muted">Catatanku: </span>
          {saved.user_note}
        </p>
      )}

      {lang === "und" ? (
        <p className="text-caption text-muted">Bahasa buku tidak diketahui, jadi arti tidak dicari.</p>
      ) : !slots.length ? (
        <p className="text-caption text-muted">Tidak ada arti untuk pilihan "Bahasa arti" sekarang (Pengaturan › Vocab).</p>
      ) : expanded ? (
        <div className="max-h-[40vh] overflow-y-auto pr-1">
          <FullMeaning slots={slots} />
        </div>
      ) : (
        <CompactMeaning slots={slots} />
      )}
    </section>
  );
}
