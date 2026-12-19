import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import {
  applyUiTheme,
  installReaderFontFaces,
  loadReadingSettings,
  ReadingSettingsProvider,
} from "./features/settings/reading/ReadingSettingsContext";
import { installCloseGuard } from "./lib/closeGuard";
import "./styles/global.css";

installCloseGuard();
installReaderFontFaces();

// The theme is known before the first paint, so a dark-theme reader never sees a white flash.
const readingSettings = await loadReadingSettings();
applyUiTheme(readingSettings);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ReadingSettingsProvider initial={readingSettings}>
      <App />
    </ReadingSettingsProvider>
  </React.StrictMode>,
);
