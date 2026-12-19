import { isFontChoice, PUBLISHER_FONT, type FontChoice } from "./readerFonts";
import { isThemeId, type ThemeId } from "./themes";

/**
 * Reading settings of the "Aa" panel (CLAUDE.md "Panel Pengaturan Baca"): global, for every
 * book. Stored as one JSON value in the settings table.
 */
export interface ReadingSettings {
  theme: ThemeId;
  /** "publisher" = "Bawaan buku". */
  font: FontChoice;
}

export const READING_SETTINGS_KEY = "reader.settings";

/** Save delay after a change (CLAUDE.md: debounce ~300 ms). */
export const READING_SETTINGS_SAVE_MS = 300;

export const DEFAULT_READING_SETTINGS: Readonly<ReadingSettings> = {
  theme: "light",
  font: PUBLISHER_FONT,
};

/**
 * A stored value as settings: each field that is missing or invalid (older or newer app
 * version, edited database) falls back to its default on its own.
 */
export function parseReadingSettings(raw: unknown): ReadingSettings {
  const v = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    theme: isThemeId(v.theme) ? v.theme : DEFAULT_READING_SETTINGS.theme,
    font: isFontChoice(v.font) ? v.font : DEFAULT_READING_SETTINGS.font,
  };
}
