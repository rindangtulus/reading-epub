import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { ThemeId } from "../settings/reading/themes";
import {
  HIGHLIGHT_COLOR_LABELS,
  HIGHLIGHT_COLORS,
  swatchColor,
  type HighlightColor,
} from "./highlightColors";
import { countWords, placePopup, type Box } from "./popupPlacement";
import { SELECTION_POPUP_ATTR } from "./useTextSelection";

/** CLAUDE.md: "Simpan kata" only for a selection of up to 4 words. */
export const SAVE_WORD_MAX_WORDS = 4;

interface SelectionPopupProps {
  anchor: Box;
  text: string;
  theme: ThemeId;
  /**
   * Marked among the swatches: the color "Catatan" will use (new text), or the color of the
   * clicked highlight (`activeColor`).
   */
  markedColor: HighlightColor;
  /** The popup is for an existing highlight: its color is the active one. */
  activeColor?: boolean;
  /** False in fixed-layout books: foliate-js draws no highlights there, so only "Salin". */
  canHighlight: boolean;
  /** Shown in the popup when saving failed. */
  error: string | null;
  onColor(color: HighlightColor): void;
  /** "Catatan"; left out to hide it. */
  onNote?(): void;
  /** "Simpan kata" (Vocab); left out to hide it (a fixed-layout book's highlight popup). */
  onSaveWord?(): void;
  onCopy(): Promise<void>;
  /** "Hapus", for an existing highlight. */
  onDelete?(): void;
  /** ARTI (Vocab): the meaning of 1–4 selected words, shown above the buttons. */
  meaning?: ReactNode;
}

const textButton =
  "rounded-md px-2.5 py-1.5 text-body font-medium text-ink transition-colors hover:bg-app " +
  "focus-visible:outline-2 focus-visible:outline-accent";

/**
 * The small popup above selected text (CLAUDE.md "Highlight & Catatan"): five colors, "Catatan",
 * "Simpan kata" (up to 4 words) and "Salin". It never takes the focus or the selection away
 * from the page, and always stays inside the window.
 */
export function SelectionPopup({
  anchor,
  text,
  theme,
  markedColor,
  activeColor = false,
  canHighlight,
  error,
  onColor,
  onNote,
  onSaveWord,
  onCopy,
  onDelete,
  meaning,
}: SelectionPopupProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden", left: 0, top: 0 });
  const [copied, setCopied] = useState(false);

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
  useLayoutEffect(place, [place, error, copied, canHighlight]);
  // The meaning can open up ("Selengkapnya"): placed again when the popup changes size.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(place);
    observer.observe(el);
    return () => observer.disconnect();
  }, [place]);

  const showSaveWord = !!onSaveWord && countWords(text) <= SAVE_WORD_MAX_WORDS;

  return (
    <div
      ref={ref}
      {...{ [SELECTION_POPUP_ATTR]: "" }}
      role="toolbar"
      aria-label="Aksi untuk teks terpilih"
      style={style}
      // Pressing a button must not clear the selection on the page or move the focus.
      onMouseDown={(e) => e.preventDefault()}
      className={
        "fixed z-40 flex flex-col gap-1 rounded-lg border border-line bg-panel p-1.5 text-ink shadow-lg " +
        (meaning ? "min-w-80 max-w-[calc(100vw-16px)]" : "")
      }
    >
      {meaning && (
        <>
          {meaning}
          <span className="h-px bg-line" aria-hidden="true" />
        </>
      )}
      <div className="flex items-center gap-1">
        {canHighlight && (
          <>
            {HIGHLIGHT_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => onColor(color)}
                aria-label={`Highlight ${HIGHLIGHT_COLOR_LABELS[color].toLowerCase()}`}
                aria-pressed={activeColor ? color === markedColor : undefined}
                title={HIGHLIGHT_COLOR_LABELS[color]}
                className="group flex h-8 w-8 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span
                  aria-hidden="true"
                  className={
                    "block h-6 w-6 rounded-full border border-ink/20 transition-transform group-hover:scale-110 " +
                    (color === markedColor ? "ring-2 ring-accent ring-offset-2 ring-offset-panel" : "")
                  }
                  style={{ background: swatchColor(theme, color) }}
                />
              </button>
            ))}
            <span className="mx-1 h-6 w-px bg-line" aria-hidden="true" />
            {onNote && (
              <button
                type="button"
                onClick={onNote}
                className={textButton}
                title={activeColor ? "Buka catatan" : `Catatan (highlight ${HIGHLIGHT_COLOR_LABELS[markedColor].toLowerCase()})`}
              >
                Catatan
              </button>
            )}
          </>
        )}
        {showSaveWord && (
          <button type="button" onClick={onSaveWord} className={textButton} title="Simpan kata ke Vocab (V)">
            Simpan kata
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            void onCopy().then(() => setCopied(true));
          }}
          className={textButton}
        >
          {copied ? "Tersalin" : "Salin"}
        </button>
        {onDelete && (
          <button type="button" onClick={onDelete} className={textButton}>
            Hapus
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="max-w-72 px-1.5 pb-0.5 text-caption text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
