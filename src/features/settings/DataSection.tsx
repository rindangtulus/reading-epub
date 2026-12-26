import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useEffect, useState } from "react";
import { getDbPath } from "../../lib/db";
import { exportAllHighlights } from "../highlights/exportMarkdown";
import { listAllHighlights } from "../highlights/highlightsRepo";
import { ExportStatus } from "../highlights/useHighlightExport";
import { useExportAction } from "../vocab/useExportAction";
import { exportVocabCsv, loadVocabEntries } from "../vocab/vocabEntries";
import { BackupControls } from "./backup/BackupControls";
import { SettingRow, settingButton } from "./SettingRow";

/** Where the database is, with "Buka folder". */
function DatabaseLocation() {
  const [path, setPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getDbPath().then(setPath, (err: unknown) => {
      console.error("Database path not known", err);
      setError("Lokasi database tidak diketahui.");
    });
  }, []);
  return (
    <div className="flex flex-col gap-1">
      <SettingRow label="Lokasi database" description={<span className="select-text break-all">{path ?? ""}</span>}>
        <button
          type="button"
          disabled={!path}
          className={settingButton}
          onClick={() => {
            if (!path) return;
            setError(null);
            revealItemInDir(path).catch((err: unknown) => {
              console.error(err);
              setError("Folder tidak bisa dibuka.");
            });
          }}
        >
          Buka folder
        </button>
      </SettingRow>
      {error && (
        <p role="alert" className="text-caption text-error">
          {error}
        </p>
      )}
    </div>
  );
}

/** Pengaturan > Data: where the data is, its backups, and the exports. */
export function DataSection() {
  const highlightExport = useExportAction();
  const vocabExport = useExportAction();
  return (
    <>
      <DatabaseLocation />
      <BackupControls />
      <SettingRow
        label="Ekspor semua highlight"
        description="Satu file Markdown berisi highlight dan catatan dari semua buku, per buku lalu per bab."
      >
        <button
          type="button"
          disabled={highlightExport.busy}
          onClick={() =>
            void highlightExport.run(async () => {
              const rows = await listAllHighlights();
              if (!rows.length) throw "Belum ada highlight untuk diekspor.";
              return exportAllHighlights(rows);
            })
          }
          className={settingButton}
        >
          Ekspor Markdown
        </button>
      </SettingRow>
      {highlightExport.state.kind !== "idle" && <ExportStatus state={highlightExport.state} />}
      <SettingRow
        label="Ekspor semua Vocab (CSV)"
        description="Kata, arti ID, arti EN, Catatanku, konteks, buku, dan status. Bisa diimpor ke Anki atau dibuka di Excel."
      >
        <button
          type="button"
          disabled={vocabExport.busy}
          onClick={() =>
            void vocabExport.run(async () => {
              const entries = await loadVocabEntries();
              if (!entries.length) throw "Belum ada kata tersimpan untuk diekspor.";
              return exportVocabCsv(entries, "Semua kata");
            })
          }
          className={settingButton}
        >
          Ekspor CSV
        </button>
      </SettingRow>
      {vocabExport.state.kind !== "idle" && <ExportStatus state={vocabExport.state} />}
    </>
  );
}
