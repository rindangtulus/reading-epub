import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { beforeAppClose } from "../../../lib/closeGuard";
import { createDebouncedWriter } from "../../../lib/debouncedWriter";
import { getSetting, setSetting } from "../../../lib/settings";
import { resolveAppTheme, useAppTheme, type AppTheme } from "../appTheme";
import { fontFaceCSS } from "./buildReaderCSS";
import { READER_FONTS } from "./readerFonts";
import {
  DEFAULT_READING_SETTINGS,
  parseReadingSettings,
  READING_SETTINGS_KEY,
  READING_SETTINGS_SAVE_MS,
  type ReadingSettings,
} from "./readingSettings";

const anyValue = (_: unknown): _ is unknown => true;

/** The stored reading settings, or the defaults when there are none or they can't be read. */
export async function loadReadingSettings(): Promise<ReadingSettings> {
  try {
    return parseReadingSettings(await getSetting(READING_SETTINGS_KEY, anyValue));
  } catch (err) {
    console.error("Reading settings not loaded", err);
    return { ...DEFAULT_READING_SETTINGS };
  }
}

/**
 * The theme of the app's pages (CSS variables per [data-theme], see global.css). The Reader sets
 * the reading theme on its own element (App.tsx), so its toolbar and panels match the book.
 */
export function applyUiTheme(appTheme: AppTheme, settings: ReadingSettings): void {
  document.documentElement.dataset.theme = resolveAppTheme(appTheme, settings.theme);
}

/**
 * Declares the bundled reader fonts in the app document too, so the "Aa" panel can show each
 * font button in its own font. Fonts load only when a button is shown.
 */
export function installReaderFontFaces(): void {
  const style = document.createElement("style");
  style.dataset.readerFonts = "";
  style.textContent = READER_FONTS.map((f) => fontFaceCSS(f, document.baseURI)).join("\n");
  document.head.append(style);
}

interface ReadingSettingsApi {
  settings: ReadingSettings;
  /** Applies at once; saved after ~300 ms without further changes (and before the app closes). */
  update(patch: Partial<ReadingSettings>): void;
  reset(): void;
}

const Context = createContext<ReadingSettingsApi | null>(null);

export function ReadingSettingsProvider({ initial, children }: { initial: ReadingSettings; children: ReactNode }) {
  const [settings, setSettings] = useState(initial);
  const current = useRef(initial);
  const [appTheme] = useAppTheme();

  const writer = useMemo(
    () =>
      createDebouncedWriter<ReadingSettings>(
        (s) => setSetting(READING_SETTINGS_KEY, s),
        READING_SETTINGS_SAVE_MS,
        { failureMessage: "Reading settings not saved" },
      ),
    [],
  );
  useEffect(() => beforeAppClose(writer.flush, () => writer.unsaved() !== null), [writer]);

  useLayoutEffect(() => applyUiTheme(appTheme, settings), [appTheme, settings]);

  const update = useCallback(
    (patch: Partial<ReadingSettings>) => {
      const next = { ...current.current, ...patch };
      current.current = next;
      setSettings(next);
      writer.push(next);
    },
    [writer],
  );
  const reset = useCallback(() => update(DEFAULT_READING_SETTINGS), [update]);

  const api = useMemo(() => ({ settings, update, reset }), [settings, update, reset]);
  return <Context.Provider value={api}>{children}</Context.Provider>;
}

export function useReadingSettings(): ReadingSettingsApi {
  const api = useContext(Context);
  if (!api) throw new Error("useReadingSettings needs a ReadingSettingsProvider");
  return api;
}
