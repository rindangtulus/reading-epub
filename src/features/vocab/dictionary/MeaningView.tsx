import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { IconExternal, IconVolume } from "../../../lib/icons";
import { AUDIO_MISSING, playPronunciation } from "./dictionary";
import { LookupError } from "./types";
import type { SlotState } from "./lookup";
import { browserDictionaryName, browserDictionaryUrl } from "./sources";
import type { DefinitionsPayload, Meaning } from "./types";
import type { MeaningSlot } from "./useMeaning";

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

const smallButton =
  "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-caption font-medium text-muted transition-colors " +
  "hover:bg-app hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50";

export function LangLabel({ label }: { label: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-5 w-7 shrink-0 items-center justify-center rounded border border-line text-[10px] font-semibold tracking-wide text-muted"
    >
      {label}
    </span>
  );
}

/** Plays a pronunciation (downloaded on the first press, through tauri-plugin-http). */
export function AudioButton({ url, online }: { url: string; online: boolean }) {
  const [state, setState] = useState<"idle" | "loading" | "error" | "missing">("idle");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  return (
    <button
      type="button"
      className={smallButton}
      disabled={state === "loading" || state === "missing"}
      aria-label={state === "missing" ? "Audio pengucapan tidak tersedia" : "Dengarkan pengucapan"}
      title={
        state === "missing" ? AUDIO_MISSING : state === "error" ? (online ? "Audio gagal diputar" : "Butuh internet") : "Dengarkan pengucapan"
      }
      onClick={() => {
        controller.current?.abort();
        const c = new AbortController();
        controller.current = c;
        setState("loading");
        playPronunciation(url, c.signal).then(
          () => !c.signal.aborted && setState("idle"),
          (err: unknown) => {
            if (c.signal.aborted) return;
            if (err instanceof LookupError && err.message === AUDIO_MISSING) return setState("missing");
            console.error(err);
            setState("error");
          },
        );
      }}
    >
      <IconVolume width={16} height={16} className={state === "error" ? "text-red-600" : undefined} />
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
  return slots.some(({ state: s }) => {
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
export function CompactMeaning({ slots, online }: { slots: readonly MeaningSlot[]; online: boolean }) {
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
        else if (s.status !== "found") body = <Message state={s} />;
        else if (s.payload.kind === "translation")
          body = (
            <span className="block truncate font-semibold" title={s.payload.text}>
              {s.payload.text}
            </span>
          );
        else {
          const d = firstDefinition(s.payload);
          body = (
            <span className="flex flex-col">
              <span className="flex h-5 items-center gap-1.5 text-caption text-muted">
                {d && <em>{d.pos}</em>}
                {s.payload.phonetic && <span className="truncate">{s.payload.phonetic}</span>}
                {s.payload.audio && <AudioButton url={s.payload.audio} online={online} />}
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

function PartOfSpeech({ meaning }: { meaning: Meaning }) {
  const [all, setAll] = useState(false);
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
          Lihat semua ({meaning.definitions.length})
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
export function FullMeaning({ slots, online }: { slots: readonly MeaningSlot[]; online: boolean }) {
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
      {slots.map(({ slot, state: s }) => (
        <section key={slot.label} className="flex gap-2" aria-label={slot.label === "ID" ? "Arti Indonesia" : "Arti Inggris"}>
          <LangLabel label={slot.label} />
          <div className="flex min-w-0 flex-1 flex-col gap-2 leading-5">
            {s.status === "loading" ? (
              <Skeleton lines={slot.source === "dictionaryapi" ? 3 : 1} />
            ) : s.status !== "found" ? (
              <Message state={s} />
            ) : s.payload.kind === "translation" ? (
              <>
                <p className="text-lg leading-6 font-semibold break-words">{s.payload.text}</p>
                {s.payload.alternatives.length > 0 && (
                  <p className="text-caption text-muted">Juga: {s.payload.alternatives.join(", ")}</p>
                )}
              </>
            ) : (
              <>
                {(s.payload.phonetic || s.payload.audio) && (
                  <p className="flex items-center gap-1.5 text-caption text-muted">
                    {s.payload.phonetic}
                    {s.payload.audio && <AudioButton url={s.payload.audio} online={online} />}
                  </p>
                )}
                {s.payload.meanings.map((m) => (
                  <PartOfSpeech key={m.partOfSpeech} meaning={m} />
                ))}
              </>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
