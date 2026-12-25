import { snapToStep, type StepRange } from "../../../lib/stepValue";
import { isFontChoice, PUBLISHER_FONT, type FontChoice } from "./readerFonts";
import { isThemeId, type ThemeId } from "./themes";

export type TextAlign = "publisher" | "left" | "justify" | "right";
export type PageLayout = "single" | "spread";
export type ReadingFlow = "paginated" | "scrolled";
export type TimeLeftScope = "chapter" | "book";

/**
 * Reading settings of the "Aa" panel (CLAUDE.md "Panel Pengaturan Baca"): global, for every
 * book. Stored as one JSON value in the settings table.
 */
export interface ReadingSettings {
  theme: ThemeId;
  /** "publisher" = "Bawaan buku". */
  font: FontChoice;
  /** px */
  fontSize: number;
  /** unitless multiple of the font size */
  lineHeight: number;
  /** Page margin on each side, % of the width. */
  margin: number;
  /** em between paragraphs; 0 = "Bawaan buku". */
  paragraphSpacing: number;
  /** em first-line indent; null = "Bawaan buku". */
  indent: number | null;
  textAlign: TextAlign;
  hyphenation: boolean;
  pageLayout: PageLayout;
  flow: ReadingFlow;
  /** Full screen: a small progress percentage in the corner while the footer is hidden. */
  cornerProgress: boolean;
  /** Progress bar in the footer: a line where each chapter starts. */
  chapterMarkers: boolean;
  /** Progress bar in the footer: a colored dot for each highlight. */
  highlightMarkers: boolean;
  /** Footer: estimated reading time left (from the reading speed), like Kindle. */
  timeLeft: boolean;
  /** …to the end of the chapter or of the book. */
  timeLeftScope: TimeLeftScope;
}

/** Ranges and steps of the number settings (CLAUDE.md "Daftar pengaturan"). */
export const RANGES = {
  fontSize: { min: 12, max: 36, step: 1 },
  lineHeight: { min: 1, max: 2.4, step: 0.1 },
  margin: { min: 0, max: 20, step: 1 },
  paragraphSpacing: { min: 0, max: 2, step: 0.25 },
  indent: { min: 0, max: 3, step: 0.5 },
} as const satisfies Record<string, StepRange>;

export const READING_SETTINGS_KEY = "reader.settings";

/** Save delay after a change (CLAUDE.md: debounce ~300 ms). */
export const READING_SETTINGS_SAVE_MS = 300;

export const DEFAULT_READING_SETTINGS: Readonly<ReadingSettings> = {
  theme: "light",
  font: PUBLISHER_FONT,
  fontSize: 18,
  lineHeight: 1.5,
  margin: 6,
  paragraphSpacing: 0,
  indent: null,
  textAlign: "justify",
  hyphenation: true,
  pageLayout: "single",
  flow: "paginated",
  cornerProgress: true,
  chapterMarkers: true,
  highlightMarkers: true,
  timeLeft: false,
  timeLeftScope: "chapter",
};

const oneOf =
  <T extends string>(values: readonly T[]) =>
  (v: unknown): v is T =>
    values.includes(v as T);
const isTextAlign = oneOf<TextAlign>(["publisher", "left", "justify", "right"]);
const isPageLayout = oneOf<PageLayout>(["single", "spread"]);
const isFlow = oneOf<ReadingFlow>(["paginated", "scrolled"]);
const isTimeLeftScope = oneOf<TimeLeftScope>(["chapter", "book"]);

const number = (v: unknown, range: StepRange, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? snapToStep(v, range) : fallback;

/**
 * A stored value as settings: each field that is missing or invalid (older or newer app
 * version, edited database) falls back to its default on its own; numbers are clamped to their
 * range and step.
 */
export function parseReadingSettings(raw: unknown): ReadingSettings {
  const v = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_READING_SETTINGS;
  return {
    theme: isThemeId(v.theme) ? v.theme : d.theme,
    font: isFontChoice(v.font) ? v.font : d.font,
    fontSize: number(v.fontSize, RANGES.fontSize, d.fontSize),
    lineHeight: number(v.lineHeight, RANGES.lineHeight, d.lineHeight),
    margin: number(v.margin, RANGES.margin, d.margin),
    paragraphSpacing: number(v.paragraphSpacing, RANGES.paragraphSpacing, d.paragraphSpacing),
    indent: typeof v.indent === "number" && Number.isFinite(v.indent) ? snapToStep(v.indent, RANGES.indent) : d.indent,
    textAlign: isTextAlign(v.textAlign) ? v.textAlign : d.textAlign,
    hyphenation: typeof v.hyphenation === "boolean" ? v.hyphenation : d.hyphenation,
    pageLayout: isPageLayout(v.pageLayout) ? v.pageLayout : d.pageLayout,
    flow: isFlow(v.flow) ? v.flow : d.flow,
    cornerProgress: typeof v.cornerProgress === "boolean" ? v.cornerProgress : d.cornerProgress,
    chapterMarkers: typeof v.chapterMarkers === "boolean" ? v.chapterMarkers : d.chapterMarkers,
    highlightMarkers: typeof v.highlightMarkers === "boolean" ? v.highlightMarkers : d.highlightMarkers,
    timeLeft: typeof v.timeLeft === "boolean" ? v.timeLeft : d.timeLeft,
    timeLeftScope: isTimeLeftScope(v.timeLeftScope) ? v.timeLeftScope : d.timeLeftScope,
  };
}
