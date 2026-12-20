import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { swatchColor, type HighlightColor } from "../highlights/highlightColors";
import { formatProgress } from "../library/listing";
import type { ThemeId } from "../settings/reading/themes";
import type { ChapterMark } from "./useBookMarkers";

interface ProgressBarProps {
  /** Where the reader is, 0–1; null before the book is open. */
  fraction: number | null;
  chapters: readonly ChapterMark[];
  highlights: readonly { id: number; fraction: number; color: HighlightColor }[];
  bookmarks: readonly { id: number; fraction: number }[];
  showChapters: boolean;
  showHighlights: boolean;
  theme: ThemeId;
  onSeek(fraction: number): void;
}

/** The chapter a place in the book belongs to: the last one starting at or before it. */
export function chapterAt(chapters: readonly ChapterMark[], fraction: number): string {
  let label = "";
  let at = -1;
  for (const c of chapters) {
    if (c.fraction <= fraction + 1e-9 && c.fraction >= at) {
      label = c.label;
      at = c.fraction;
    }
  }
  return label;
}

/** A keyboard step of the slider; null for keys it leaves alone. */
export function keyStep(key: string, from: number): number | null {
  const steps: Record<string, number> = { ArrowLeft: -0.01, ArrowDown: -0.01, ArrowRight: 0.01, ArrowUp: 0.01, PageDown: -0.1, PageUp: 0.1 };
  if (key === "Home") return 0;
  if (key === "End") return 1;
  const d = steps[key];
  return d === undefined ? null : Math.min(1, Math.max(0, Math.round((from + d) * 100) / 100));
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * The progress bar in the Reader's footer (CLAUDE.md "Daftar pengaturan"): how far the reader
 * is, a line where each chapter starts, a dot for each highlight and a ribbon for each bookmark.
 * Hover shows the chapter and percentage there; a click, or a drag let go, goes there. With the
 * keyboard it is a slider: arrows 1%, PageUp/PageDown 10%, Home/End.
 */
export function ProgressBar({
  fraction, chapters, highlights, bookmarks, showChapters, showHighlights, theme, onSeek,
}: ProgressBarProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ fraction: number; x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  /** The last keyboard target: quick presses step on from it, not from the page still loading. */
  const keyTarget = useRef<{ fraction: number; at: number } | null>(null);

  const at = (e: PointerEvent<HTMLDivElement>) => {
    const box = barRef.current!.getBoundingClientRect();
    const x = Math.min(box.width, Math.max(0, e.clientX - box.left));
    return { fraction: box.width ? x / box.width : 0, x, width: box.width };
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || fraction === null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    setDragging(true);
    setHover(at(e));
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (fraction === null) return;
    setHover(at(e));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    const target = at(e);
    onSeek(target.fraction);
    if (e.pointerType !== "mouse") setHover(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (fraction === null || e.altKey || e.ctrlKey || e.metaKey) return;
    const recent = keyTarget.current && performance.now() - keyTarget.current.at < 1500 ? keyTarget.current.fraction : null;
    const next = keyStep(e.key, recent ?? fraction);
    if (next === null) return;
    // Handled here: the arrows don't also turn the page.
    e.preventDefault();
    keyTarget.current = { fraction: next, at: performance.now() };
    onSeek(next);
  };

  const shown = dragging && hover ? hover.fraction : fraction;
  const valueText =
    fraction === null ? "" : [formatProgress(fraction), chapterAt(chapters, fraction)].filter(Boolean).join(" · ");
  const tip = hover ? [chapterAt(chapters, hover.fraction), formatProgress(hover.fraction)].filter(Boolean).join(" · ") : "";
  // Keep the tooltip inside the bar's width (it is centered on the pointer).
  const tipLeft = hover ? Math.min(Math.max(hover.x, 70), Math.max(70, hover.width - 70)) : 0;

  const ticks = useMemo(
    () => (showChapters ? chapters.filter((c) => c.fraction > 0.001 && c.fraction < 0.999) : []),
    [chapters, showChapters],
  );
  const pct = (f: number) => `${clamp01(f) * 100}%`;

  return (
    <div
      ref={barRef}
      role="slider"
      tabIndex={fraction === null ? -1 : 0}
      aria-label="Posisi di buku"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={fraction === null ? undefined : Number.parseInt(formatProgress(fraction), 10)}
      aria-valuetext={valueText}
      aria-disabled={fraction === null || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        setDragging(false);
        setHover(null);
      }}
      onPointerLeave={() => {
        if (!dragging) setHover(null);
      }}
      onKeyDown={onKeyDown}
      className={
        "group relative h-full min-w-0 flex-1 touch-none select-none outline-none " +
        (fraction === null ? "" : "cursor-pointer")
      }
    >
      {/* track and how far the reader is */}
      <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-line transition-[height] group-hover:h-1.5 group-focus-visible:h-1.5">
        {shown !== null && <div className="h-full bg-accent" style={{ width: pct(shown) }} />}
      </div>
      {/* the focus ring of the slider */}
      <div className="pointer-events-none absolute -inset-x-1 inset-y-1.5 rounded-md group-focus-visible:outline-2 group-focus-visible:outline-accent" />

      {ticks.map((c, i) => (
        <span
          key={`c${i}`}
          aria-hidden="true"
          className={
            "pointer-events-none absolute top-1/2 w-px -translate-x-1/2 -translate-y-1/2 bg-ink/45 " +
            (c.depth === 0 ? "h-3" : "h-2")
          }
          style={{ left: pct(c.fraction) }}
        />
      ))}
      {showHighlights &&
        highlights.map((h) => (
          <span
            key={`h${h.id}`}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-ink/30"
            style={{ left: pct(h.fraction), background: swatchColor(theme, h.color) }}
          />
        ))}
      {bookmarks.map((b) => (
        <svg
          key={`b${b.id}`}
          aria-hidden="true"
          viewBox="0 0 8 10"
          width={8}
          height={10}
          className="pointer-events-none absolute -translate-x-1/2 text-ink/70"
          style={{ left: pct(b.fraction), top: "calc(50% - 13px)" }}
        >
          <path d="M0 0h8v10L4 7.2 0 10z" fill="currentColor" />
        </svg>
      ))}

      {shown !== null && (
        <span
          aria-hidden="true"
          className={
            "pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-app bg-accent shadow transition-opacity " +
            (dragging ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100")
          }
          style={{ left: pct(shown) }}
        />
      )}

      {hover && tip && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-full z-30 mb-1 max-w-[18rem] -translate-x-1/2 truncate rounded-md bg-ink px-2 py-1 text-caption whitespace-nowrap text-app shadow-lg tabular-nums"
          style={{ left: tipLeft }}
        >
          {tip}
        </span>
      )}
    </div>
  );
}
