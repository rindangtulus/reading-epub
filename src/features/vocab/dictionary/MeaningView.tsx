import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { IconExternal, IconVolume } from "../../../lib/icons";
import { AUDIO_MISSING, canPlayAudio, playPronunciation } from "./dictionary";
import { useOnline } from "./network";
import { speakLocally, useLocalVoice } from "./speech";
import { LookupError } from "./types";
import type { SlotState } from "./lookup";
import { browserDictionaryName, browserDictionaryUrl } from "./sources";
import type { DefinitionsPayload, Meaning } from "./types";
import { ownDefinitions, RELATION_LABELS } from "./baseForm";
import type { BaseMeaning, MeaningSlot } from "./useMeaning";
import { formatCount } from "../../../lib/format";

/** Definitions shown per part of speech before "Lihat semua" (CLAUDE.md "Tampilan arti"). */
export const DEFINITIONS_PER_POS = 3;
/** Synonyms shown as chips, at most. */
const MAX_SYNONYMS = 8;

export const STATUS_TEXT: Readonly<Record<Exclude<SlotState["status"], "found" | "loading">, string>> = {
  not_found: "Arti tidak ditemukan",
  missing: "Belum ada arti",
  offline: "Offline: arti belum tersedia",
  quota: "Kuota terjemahan harian habis",
  error: "Arti gagal dimuat. Coba lagi nanti.",
};

/** The base word's state, when its definitions are not there (the word's own are). */
const BASE_STATUS_TEXT: Readonly<Record<Exclude<SlotState["status"], "found" | "loading">, string>> = {
  not_found: "Arti kata dasar tidak ditemukan",
  missing: "Arti kata dasar belum ada",
  offline: "Offline: arti kata dasar belum tersedia",
  quota: "Kuota habis: arti kata dasar belum tersedia",
  error: "Arti kata dasar gagal dimuat. Coba lagi nanti.",
};

const smallButton =
  "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-caption font-medium text-muted transition-colors " +
  "hover:bg-app hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50";

export function LangLabel({ label }: { label: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-5 w-7 shrink-0 items-center justify-center rounded border border-line text-label font-semibold tracking-label text-muted"
    >
      {label}
    </span>
  );
}

/** The dictionary's pronunciation among the meanings, if any. */
export function audioOf(slots: readonly MeaningSlot[]): string | undefined {
  for (const { state } of slots) if (state.status === "found" && state.payload.kind === "definitions" && state.payload.audio) return state.payload.audio;
  return undefined;
}

/**
 * "Dengarkan": the dictionary's pronunciation when there is one that plays, else (missing,
 * broken or offline) the computer's own voice for the language (CLAUDE.md "Pengucapan
 * cadangan"). Neither: no button.
 */
export function PronounceButton({ word, lang, audio }: { word: string; lang: string; audio?: string }) {
  useOnline(); // re-checked when the app goes online or offline
  const hasVoice = useLocalVoice(lang === "und" ? null : lang);
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  // Re-rendered when the dictionary's audio turns out missing (the button may go away).
  const [, setChecked] = useState(0);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const dictionaryAudio = canPlayAudio(audio);
  if (!dictionaryAudio && !hasVoice) return null;

  const play = async (signal: AbortSignal) => {
    if (dictionaryAudio && audio) {
      try {
        await playPronunciation(audio, signal);
        return;
      } catch (err) {
        if (signal.aborted) throw err;
        setChecked((n) => n + 1);
        if (!hasVoice) throw err;
      }
    }
    await speakLocally(word, lang);
  };

  return (
    <button
      type="button"
      className={smallButton}
      disabled={state === "busy"}
      aria-label={`Dengarkan pengucapan “${word}”`}
      title={state === "error" ? "Pengucapan gagal diputar" : dictionaryAudio ? "Dengarkan pengucapan" : "Dengarkan pengucapan (suara perangkat)"}
      onClick={() => {
        controller.current?.abort();
        const c = new AbortController();
        controller.current = c;
        setState("busy");
        play(c.signal).then(
          () => !c.signal.aborted && setState("idle"),
          (err: unknown) => {
            if (c.signal.aborted) return;
            if (!(err instanceof LookupError && err.message === AUDIO_MISSING)) console.error(err);
            setState("error");
          },
        );
      }}
    >
      <IconVolume width={16} height={16} className={state === "error" ? "text-error" : undefined} />
    </button>
  );
}

/** "Buka di browser": the word in the web dictionary for its language (KBBI, Cambridge, Wiktionary). */
export function BrowserButton({ word, lang, label }: { word: string; lang: string; label?: string }) {
  const name = browserDictionaryName(lang);
  return (
    <button
      type="button"
      className={smallButton}
      title={`Buka di browser: ${name}`}
      onClick={() => {
        void import("@tauri-apps/plugin-opener")
          .then(({ openUrl }) => openUrl(browserDictionaryUrl(word, lang)))
          .catch((err: unknown) => console.error("Browser not opened", err));
      }}
    >
      <IconExternal width={14} height={14} />
      {label ?? (lang === "id" ? "KBBI" : "Buka di browser")}
    </button>
  );
}

const Skeleton = ({ lines }: { lines: number }) => (
  <span className="flex w-full flex-col justify-center gap-1.5" aria-hidden="true" style={{ height: lines * 20 }}>
    {Array.from({ length: lines }, (_, i) => (
      <span key={i} className={`block h-3 animate-pulse rounded bg-line motion-reduce:animate-none ${i ? "w-2/3" : "w-11/12"}`} />
    ))}
  </span>
);

const Message = ({ state }: { state: SlotState }) =>
  state.status === "found" || state.status === "loading" ? null : (
    <span className="text-caption text-muted" title={state.status === "error" ? state.message : undefined}>
      {STATUS_TEXT[state.status]}
    </span>
  );

/** The message every meaning shares ("Belum ada arti" for all), said once; else null. */
function sharedStatus(slots: readonly MeaningSlot[]): SlotState | null {
  const first = slots[0]?.state;
  if (!first || !["missing", "offline", "not_found", "error"].includes(first.status)) return null;
  if (slots.some((m) => m.base)) return null;
  return slots.every((m) => m.state.status === first.status) ? first : null;
}

/** Lines a compact row takes: a definition gets a line for its heading and two for the text. */
const rowLines = (m: MeaningSlot) => (m.slot.source === "dictionaryapi" ? 3 : 1);

/** The first definition, with its part of speech. */
function firstDefinition(p: DefinitionsPayload): { pos: string; text: string } | null {
  for (const m of p.meanings) if (m.definitions[0]) return { pos: m.partOfSpeech, text: m.definitions[0].definition };
  return null;
}

/** Whether "Selengkapnya" would show more than the compact rows. */
export function hasMore(slots: readonly MeaningSlot[]): boolean {
  return slots.some(({ state: s, base }) => {
    if (base) return true;
    if (s.status !== "found") return false;
    if (s.payload.kind === "translation") return s.payload.alternatives.length > 0;
    const defs = s.payload.meanings.reduce((n, m) => n + m.definitions.length, 0);
    return defs > 1 || s.payload.meanings.some((m) => m.synonyms.length || m.definitions.some((d) => d.example));
  });
}

/**
 * The compact meaning in the selection popup: per meaning one row of a fixed height (loading,
 * found or a message), so the popup doesn't jump while it fills in. When every row has the same
 * message, it is said once.
 */
export function CompactMeaning({ slots }: { slots: readonly MeaningSlot[] }) {
  const totalLines = slots.reduce((n, m) => n + rowLines(m), 0);
  const shared = slots.length > 1 ? sharedStatus(slots) : null;
  if (shared) {
    return (
      <div className="flex items-center" style={{ height: totalLines * 20 + (slots.length - 1) * 6 }}>
        <Message state={shared} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      {slots.map((m) => {
        const lines = rowLines(m);
        const s = m.state;
        let body: ReactNode;
        if (s.status === "loading") body = <Skeleton lines={lines} />;
        else if (s.status === "not_found" && m.base) body = <CompactBase base={m.base} />;
        else if (s.status !== "found") body = <Message state={s} />;
        else if (s.payload.kind === "translation")
          body = (
            <span className="block truncate font-semibold" title={s.payload.text}>
              {s.payload.text}
            </span>
          );
        else if (m.base) body = m.base.mode === "replace" ? <CompactBase base={m.base} /> : <CompactInfo base={m.base} payload={s.payload} />;
        else {
          const d = firstDefinition(s.payload);
          body = (
            <span className="flex flex-col">
              <span className="flex h-5 items-center gap-1.5 text-caption text-muted">
                {d && <em>{d.pos}</em>}
                {s.payload.phonetic && <span className="truncate">{s.payload.phonetic}</span>}
              </span>
              <span className="line-clamp-2">{d?.text}</span>
            </span>
          );
        }
        const style: CSSProperties = { height: lines * 20 };
        return (
          <div key={m.slot.label} className="flex gap-2 text-body leading-5">
            <LangLabel label={m.slot.label} />
            <div className="flex min-w-0 flex-1 items-start overflow-hidden" style={style}>
              {body}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** "went → bentuk lampau dari **go**". */
function ReferenceLine({ base, children }: { base: BaseMeaning; children?: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-caption text-muted">
      <span className="min-w-0 truncate">
        {base.of} → {RELATION_LABELS[base.relation]} <b className="font-semibold text-ink">{base.word}</b>
      </span>
      {children}
    </span>
  );
}

const BaseMessage = ({ state }: { state: SlotState }) =>
  state.status === "found" || state.status === "loading" ? null : (
    <span className="text-caption text-muted" title={state.status === "error" ? state.message : undefined}>
      {BASE_STATUS_TEXT[state.status]}
    </span>
  );

/** An irregular form with definitions of its own: the "→" line, then its own first definition. */
function CompactInfo({ base, payload }: { base: BaseMeaning; payload: DefinitionsPayload }) {
  const d = firstDefinition(payload);
  return (
    <span className="flex w-full min-w-0 flex-col">
      <span className="flex h-5 items-center">
        <ReferenceLine base={base} />
      </span>
      <span className="line-clamp-2">
        {d?.pos && <em className="text-caption text-muted">{d.pos} </em>}
        {d?.text}
      </span>
    </span>
  );
}

/** The popup's English row of an inflected form: the pointer, then the base word's first definition. */
function CompactBase({ base }: { base: BaseMeaning }) {
  const s = base.state;
  const d = s.status === "found" && s.payload.kind === "definitions" ? firstDefinition(s.payload) : null;
  return (
    <span className="flex w-full min-w-0 flex-col">
      <span className="flex h-5 items-center">
        <ReferenceLine base={base} />
      </span>
      {s.status === "loading" ? (
        <Skeleton lines={2} />
      ) : d ? (
        <span className="line-clamp-2">
          {d.pos && <em className="text-caption text-muted">{d.pos} </em>}
          {d.text}
        </span>
      ) : (
        <BaseMessage state={s} />
      )}
    </span>
  );
}

function PartOfSpeech({ meaning, expanded = false }: { meaning: Meaning; expanded?: boolean }) {
  const [all, setAll] = useState(expanded);
  const shown = all ? meaning.definitions : meaning.definitions.slice(0, DEFINITIONS_PER_POS);
  const hidden = meaning.definitions.length - shown.length;
  return (
    <div className="flex flex-col gap-1">
      {meaning.partOfSpeech && <p className="text-caption font-medium text-muted italic">{meaning.partOfSpeech}</p>}
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-body">
        {shown.map((d, i) => (
          <li key={i}>
            {d.definition}
            {d.example && <span className="block text-muted italic">“{d.example}”</span>}
          </li>
        ))}
      </ol>
      {hidden > 0 && (
        <button type="button" className={`${smallButton} self-start`} onClick={() => setAll(true)}>
          Lihat semua ({formatCount(meaning.definitions.length)})
        </button>
      )}
      {meaning.synonyms.length > 0 && (
        <ul className="flex flex-wrap gap-1" aria-label="Sinonim">
          {meaning.synonyms.slice(0, MAX_SYNONYMS).map((s) => (
            <li key={s} className="rounded-full border border-line px-2 py-0.5 text-caption text-muted">
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The whole meaning (word card, "Selengkapnya"): translations big and bold, then the English
 * definitions grouped by part of speech, 3 each before "Lihat semua", examples in italics,
 * synonyms as chips. A meaning that failed says so; the others still show.
 */
export function FullMeaning({
  slots,
  expanded = false,
  onShowBase,
}: {
  slots: readonly MeaningSlot[];
  /** Every definition at once ("Lihat kata dasar" shows a base word whole). */
  expanded?: boolean;
  /** "Lihat kata dasar" (word card, Vocab details). */
  onShowBase?: (word: string) => void;
}) {
  const shared = sharedStatus(slots);
  if (shared) {
    return shared.status === "missing" ? (
      <p>
        <span className="rounded-full border border-line px-2 py-0.5 text-caption text-muted">{STATUS_TEXT.missing}</span>
      </p>
    ) : (
      <Message state={shared} />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {slots.map(({ slot, state: s, base }) => (
        <section key={slot.label} className="flex gap-2" aria-label={slot.label === "ID" ? "Arti Indonesia" : "Arti Inggris"}>
          <LangLabel label={slot.label} />
          <div className="flex min-w-0 flex-1 flex-col gap-2 leading-5">
            {s.status === "loading" ? (
              <Skeleton lines={slot.source === "dictionaryapi" ? 3 : 1} />
            ) : s.status === "not_found" && base ? (
              <BaseDefinitions base={base} own={null} onShowBase={onShowBase} />
            ) : s.status !== "found" ? (
              <Message state={s} />
            ) : s.payload.kind === "translation" ? (
              <>
                <p className="text-title break-words">{s.payload.text}</p>
                {s.payload.alternatives.length > 0 && (
                  <p className="text-caption text-muted">Juga: {s.payload.alternatives.join(", ")}</p>
                )}
              </>
            ) : (
              <>
                {s.payload.phonetic && <p className="flex items-center gap-1.5 text-caption text-muted">{s.payload.phonetic}</p>}
                {base?.mode === "replace" ? (
                  <BaseDefinitions base={base} own={ownDefinitions(s.payload)} onShowBase={onShowBase} />
                ) : (
                  <>
                    {base && <BaseReference base={base} onShowBase={onShowBase} />}
                    {s.payload.meanings.map((m) => (
                      <PartOfSpeech key={m.partOfSpeech} meaning={m} expanded={expanded} />
                    ))}
                  </>
                )}
              </>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

/**
 * An inflected form (CLAUDE.md "Bentuk turunan kata"): "went → bentuk lampau dari go", the base
 * word's definitions, then what the word means on its own, if anything ("Arti lain went").
 */
function BaseDefinitions({
  base,
  own,
  onShowBase,
}: {
  base: BaseMeaning;
  own: DefinitionsPayload | null;
  onShowBase?: (word: string) => void;
}) {
  const s = base.state;
  return (
    <>
      <BaseReference base={base} onShowBase={onShowBase} />
      {s.status === "loading" ? (
        <Skeleton lines={3} />
      ) : s.status === "found" && s.payload.kind === "definitions" ? (
        s.payload.meanings.map((m) => <PartOfSpeech key={m.partOfSpeech} meaning={m} />)
      ) : (
        <BaseMessage state={s} />
      )}
      {own && (
        <div className="flex flex-col gap-2 border-t border-line pt-2">
          <p className="text-caption font-medium text-muted">Arti lain “{base.of}”</p>
          {own.meanings.map((m) => (
            <PartOfSpeech key={m.partOfSpeech} meaning={m} />
          ))}
        </div>
      )}
    </>
  );
}

/** The "→" line with "Lihat kata dasar" (word card, Vocab details). */
function BaseReference({ base, onShowBase }: { base: BaseMeaning; onShowBase?: (word: string) => void }) {
  return (
    <ReferenceLine base={base}>
      {onShowBase && (
        <button type="button" className={smallButton} onClick={() => onShowBase(base.word)}>
          Lihat kata dasar
        </button>
      )}
    </ReferenceLine>
  );
}
