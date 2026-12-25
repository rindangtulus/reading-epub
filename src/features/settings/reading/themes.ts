/**
 * Theme palettes (CLAUDE.md "Palet tema"), used by the book pages (buildReaderCSS) and, as CSS
 * variables in src/styles/global.css, by the app UI. themes.test.ts keeps the two in step, and
 * themeContrast.test.ts checks every pair the UI draws against WCAG AA.
 */
export const THEME_IDS = ["light", "dark", "sepia"] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export interface ThemePalette {
  label: string;
  bg: string;
  text: string;
  panel: string;
  border: string;
  muted: string;
  /** Buttons, tabs, links, toggles, sliders, focus rings, progress bars, chart bars. */
  accent: string;
  /** Text and icons on an accent background. */
  onAccent: string;
  /** The selected row or item (List, Grid, Vocab, nav, search results, chosen option). */
  selected: string;
  /** Error messages, "file tidak ditemukan", and the background of buttons that delete. */
  error: string;
  /** Background of selected text, in the UI and in the book (the text keeps its color). */
  selection: string;
  /** For form controls and scrollbars inside the book. */
  colorScheme: "light" | "dark";
}

export const THEMES: Readonly<Record<ThemeId, ThemePalette>> = {
  light: {
    label: "Terang",
    bg: "#FDFAF5",
    text: "#2B211A",
    panel: "#F5EEE3",
    border: "#E3D8C8",
    muted: "#66574A",
    accent: "#85532F",
    onAccent: "#FFFFFF",
    selected: "#EADBC8",
    error: "#A32A1E",
    selection: "#D8B48A",
    colorScheme: "light",
  },
  dark: {
    label: "Gelap",
    bg: "#1E1A17",
    text: "#DDD3C7",
    panel: "#2A2420",
    border: "#40372F",
    muted: "#A89A8B",
    accent: "#D0A070",
    onAccent: "#2A1B10",
    selected: "#3D3027",
    error: "#F0968A",
    selection: "#6A4C32",
    colorScheme: "dark",
  },
  sepia: {
    label: "Sepia",
    bg: "#F4ECD8",
    text: "#4F3B2C",
    panel: "#EDE3D1",
    border: "#D9CAB0",
    muted: "#65513E",
    accent: "#7A4A28",
    onAccent: "#FFFFFF",
    selected: "#E0CFB2",
    error: "#98261B",
    selection: "#D0AE80",
    colorScheme: "light",
  },
};

export const isThemeId = (v: unknown): v is ThemeId => THEME_IDS.includes(v as ThemeId);
