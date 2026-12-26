import { getSetting, useSetting } from "../../lib/settings";
import { isThemeId, THEMES, type ThemeId } from "./reading/themes";

/** The app theme (Pengaturan > Tampilan): the reading theme's, or one of its own. */
export type AppTheme = "follow" | ThemeId;

export const APP_THEME_KEY = "app.theme";
export const DEFAULT_APP_THEME: AppTheme = "follow";

export const isAppTheme = (v: unknown): v is AppTheme => v === "follow" || isThemeId(v);

export const APP_THEME_OPTIONS: ReadonlyArray<{ value: AppTheme; label: string; title?: string }> = [
  { value: "follow", label: "Ikut tema baca" },
  { value: "light", label: THEMES.light.label },
  { value: "sepia", label: THEMES.sepia.label },
  { value: "dark", label: THEMES.dark.label },
];

/** The theme of the pages outside the Reader. The Reader always uses the reading theme. */
export const resolveAppTheme = (choice: AppTheme, readingTheme: ThemeId): ThemeId =>
  choice === "follow" ? readingTheme : choice;

export const useAppTheme = () => useSetting<AppTheme>(APP_THEME_KEY, DEFAULT_APP_THEME, isAppTheme);

/** The stored choice (main.tsx: known before the first paint), or the default. */
export async function loadAppTheme(): Promise<AppTheme> {
  try {
    return (await getSetting(APP_THEME_KEY, isAppTheme)) ?? DEFAULT_APP_THEME;
  } catch (err) {
    console.error("App theme not loaded", err);
    return DEFAULT_APP_THEME;
  }
}
