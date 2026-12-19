import type { ReadingFlow, ReadingSettings } from "./readingSettings";

/** Below this window width, "2 halaman" shows one page (CLAUDE.md). */
export const SPREAD_MIN_WINDOW_WIDTH = 900;

/** Text column width per px of font size: ~70 characters per line at any size. */
const INLINE_SIZE_PER_PX = 40;

/** Attributes of the foliate-js paginator (paginator.js observedAttributes) for the settings. */
export interface PaginatorLayout {
  flow: ReadingFlow;
  /** foliate's `gap`: % of the width, see marginToGap. */
  gap: string;
  maxColumnCount: 1 | 2;
  /** Widest text column, so lines don't get too long in wide windows. */
  maxInlineSize: string;
  /** "2 halaman" was chosen but the window is too narrow for it. */
  spreadSuppressed: boolean;
}

/**
 * foliate's `gap` for a margin of `margin` (0–1 of the width) on each side. Paginated, each side
 * gets half the gap; scrolled, each side gets gap / (1 − gap) (paginator.js #beforeRender).
 */
export function marginToGap(margin: number, flow: ReadingFlow): number {
  return flow === "scrolled" ? margin / (1 + margin) : 2 * margin;
}

/**
 * Pure: the paginator attributes for the settings, at a window width and the width of the area
 * the book is shown in (the window minus the table of contents and the page buttons).
 *
 * foliate shows more than one column only when the area is wider than `max-inline-size`, so for
 * "2 halaman" a column is at most half the area: two pages always show from 900px on.
 */
export function paginatorLayout(
  settings: ReadingSettings,
  windowWidth: number,
  areaWidth: number,
): PaginatorLayout {
  const wantsSpread = settings.pageLayout === "spread";
  const spread = wantsSpread && windowWidth >= SPREAD_MIN_WINDOW_WIDTH;
  const gap = marginToGap(settings.margin / 100, settings.flow);
  let inlineSize = Math.round(settings.fontSize * INLINE_SIZE_PER_PX);
  if (spread && settings.flow === "paginated" && areaWidth > 0) {
    inlineSize = Math.min(inlineSize, Math.floor(areaWidth / 2));
  }
  return {
    flow: settings.flow,
    gap: `${Number((gap * 100).toFixed(4))}%`,
    maxColumnCount: spread ? 2 : 1,
    maxInlineSize: `${inlineSize}px`,
    spreadSuppressed: wantsSpread && !spread,
  };
}
