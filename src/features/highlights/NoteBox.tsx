import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { normalizeNote } from "./highlightsRepo";
import { placePopup, type Box } from "./popupPlacement";
import { useDebouncedSave, type SaveStatus } from "./useDebouncedSave";
import { NOTE_BOX_ATTR } from "./useNoteBox";

/** Time after the last key press before the note is saved. */
export const NOTE_SAVE_DELAY = 500;

interface NoteBoxProps {
  anchor: Box;
  /** The highlighted text, shown above the note. */
  quote: string;
  initialNote: string | null;
  /** Saves the note; null when it is empty (no note). */
  onSave(note: string | null): Promise<void>;
  onClose(): void;
}

const STATUS_TEXT: Readonly<Record<SaveStatus, string>> = {
  idle: "",
  pending: "",
  saving: "Menyimpan…",
  saved: "Tersimpan",
  error: "Catatan gagal disimpan. Coba lagi.",
};

/**
 * The note of a highlight (CLAUDE.md "Highlight & Catatan"): a text box next to it, saved by
 * itself while typing and when it closes. Esc, Ctrl/⌘ + Enter or "Selesai" close it.
 */
export function NoteBox({ anchor, quote, initialNote, onSave, onClose }: NoteBoxProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(initialNote ?? "");
  // Transparent (not hidden) until placed: the text field must be able to take the focus at once.
  const [style, setStyle] = useState<CSSProperties>({ opacity: 0, left: 0, top: 0 });
  const note = normalizeNote(text);
  const { status, flush } = useDebouncedSave(note, onSave, NOTE_SAVE_DELAY);
  // What had the focus before (e.g. "Catatan" in the sidebar's list): it gets it back when the
  // box closes from the keyboard, rather than the focus falling back to the top of the window.
  const [opener] = useState(() => document.activeElement);
  useEffect(
    () => () => {
      const lost = document.activeElement === document.body || document.activeElement === null;
      if (lost && opener instanceof HTMLElement && opener.isConnected) opener.focus();
    },
    [opener],
  );

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { left, top } = placePopup(
      anchor,
      { width: el.offsetWidth, height: el.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    );
    setStyle({ left, top });
  }, [anchor, status]);

  const done = () => {
    void flush();
    onClose();
  };

  return (
    <div
      ref={ref}
      {...{ [NOTE_BOX_ATTR]: "" }}
      role="dialog"
      aria-label="Catatan highlight"
      style={style}
      onKeyDown={(e) => {
        if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          e.stopPropagation(); // the Reader's Esc steps (leaving full screen…) come after this one
          done();
        }
      }}
      className="fixed z-40 flex w-80 max-w-[calc(100vw-16px)] flex-col gap-2 rounded-lg border border-line bg-panel p-3 text-ink shadow-lg"
    >
      <p className="line-clamp-2 border-l-2 border-line pl-2 text-caption text-muted">{quote}</p>
      <textarea
        // The box opens to write: the cursor goes after the text.
        autoFocus
        onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        aria-label="Catatan"
        placeholder="Tulis catatan…"
        className="w-full resize-y rounded-md border border-line bg-app px-2.5 py-2 text-body text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
      />
      <div className="flex items-center justify-between gap-2">
        <p
          role={status === "error" ? "alert" : "status"}
          className={"min-h-5 text-caption " + (status === "error" ? "text-red-600" : "text-muted")}
        >
          {STATUS_TEXT[status]}
        </p>
        <button
          type="button"
          onClick={done}
          className="rounded-md bg-accent px-3 py-1.5 text-body font-medium text-on-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Selesai
        </button>
      </div>
    </div>
  );
}
