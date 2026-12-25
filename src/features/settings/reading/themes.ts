/**
 * Theme palettes (CLAUDE.md "Palet tema"), used by the book pages (buildReaderCSS) and, as CSS
 * variables in src/styles/global.css, by the app UI. themes.test.ts keeps the two in step.
 *
 * Two deliberate differences from the table in CLAUDE.md, for WCAG AA contrast (4.5:1):
 * - Sepia `muted` is #75614D instead of #8A7560 (3.7:1 → 5.0:1 on the background);
 * - `onAccent`, the text on accent-colored buttons, is dark #0B2A36 instead of white
 *   (2.2–2.7:1 → 5.6–6.7:1).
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
  accent: string;
  onAccent: string;
  /** Bars of the Statistik charts: ≥ 3:1 against `bg` (the light accent is only 2.7:1). */
  chart: string;
  /** For form controls and scrollbars inside the book. */
  colorScheme: "light" | "dark";
}

export const THEMES: Readonly<Record<ThemeId, ThemePalette>> = {
  light: {
    label: "Terang",
    bg: "#FFFFFF",
    text: "#1A1A1A",
    panel: "#F5F5F4",
    border: "#E4E4E2",
    muted: "#6B6B6B",
    accent: "#3BA9D3",
    onAccent: "#0B2A36",
    chart: "#2B8CB4",
    colorScheme: "light",
  },
  dark: {
    label: "Gelap",
    bg: "#1C1C1E",
    text: "#D6D6D6",
    panel: "#2A2A2D",
    border: "#3A3A3E",
    muted: "#8E8E93",
    accent: "#5DB8DE",
    onAccent: "#0B2A36",
    chart: "#5DB8DE",
    colorScheme: "dark",
  },
  sepia: {
    label: "Sepia",
    bg: "#F4ECD8",
    text: "#5B4636",
    panel: "#EDE3D1",
    border: "#DCCFB8",
    muted: "#75614D",
    accent: "#3BA9D3",
    onAccent: "#0B2A36",
    chart: "#277FA4",
    colorScheme: "light",
  },
};

export const isThemeId = (v: unknown): v is ThemeId => THEME_IDS.includes(v as ThemeId);
