import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import {
  applyUiTheme,
  installReaderFontFaces,
  loadReadingSettings,
  ReadingSettingsProvider,
} from "./features/settings/reading/ReadingSettingsContext";
import { loadAppTheme } from "./features/settings/appTheme";
import { takeRestoreOutcome } from "./features/settings/backup/backups";
import { RestoreOutcomeDialog } from "./features/settings/backup/RestoreOutcomeDialog";
import { installCloseGuard } from "./lib/closeGuard";
import { DatabaseErrorScreen } from "./lib/DatabaseErrorScreen";
import { getDbStatus, type DbStatus } from "./lib/dbStatus";
import "./styles/global.css";

installCloseGuard();
installReaderFontFaces();

const root = ReactDOM.createRoot(document.getElementById("root") as HTMLElement);

// Backup and migrations ran in Rust before the window opened. When the database can't be used,
// only the error screen renders: nothing else opens the database (CLAUDE.md "Keamanan data").
const dbStatus = await getDbStatus().catch(
  (err: unknown): DbStatus => ({
    problem: "openFailed",
    detail: err instanceof Error ? err.message : String(err),
    dbPath: "",
    backupsDir: "",
    backup: null,
    backupMade: false,
    dbVersion: null,
    appVersion: 0,
  }),
);
// A restore ran (or was undone) before this start: told once, whatever the page shows.
const restoreOutcome = await takeRestoreOutcome().catch((err: unknown) => {
  console.error("Restore outcome not known", err);
  return null;
});
if (dbStatus.problem) {
  root.render(
    <React.StrictMode>
      <DatabaseErrorScreen status={dbStatus} />
      <RestoreOutcomeDialog outcome={restoreOutcome} />
    </React.StrictMode>,
  );
} else {
  // The theme is known before the first paint, so a dark-theme reader never sees a white flash.
  const [readingSettings, appTheme] = await Promise.all([loadReadingSettings(), loadAppTheme()]);
  applyUiTheme(appTheme, readingSettings);

  root.render(
    <React.StrictMode>
      <ReadingSettingsProvider initial={readingSettings}>
        <App />
        <RestoreOutcomeDialog outcome={restoreOutcome} />
      </ReadingSettingsProvider>
    </React.StrictMode>,
  );
}
