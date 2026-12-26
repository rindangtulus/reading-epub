import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useEffect, useState } from "react";
import { ExportStatus } from "../../highlights/useHighlightExport";
import { useExportAction } from "../../vocab/useExportAction";
import { SettingRow, settingButton } from "../SettingRow";
import { backUpNow, formatBackupTime, getAutoBackup, type AutoBackupStatus } from "./backups";
import { useRestore } from "./useRestore";

/** The automatic backup runs about 10 s after the start: look again once it is done. */
const RECHECK_MS = 20_000;

function AutoBackupNote() {
  const [status, setStatus] = useState<AutoBackupStatus | null>(null);
  const [revealError, setRevealError] = useState(false);
  useEffect(() => {
    let current = true;
    const load = () =>
      getAutoBackup().then(
        (s) => current && setStatus(s),
        (err: unknown) => console.error("Backup status not known", err),
      );
    void load();
    const timer = window.setTimeout(load, RECHECK_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, []);
  const last = status?.last ?? null;
  return (
    <div className="flex flex-col gap-1">
      <SettingRow
        label="Cadangan otomatis"
        description={
          <>
            <span className="block text-ink">
              {status && (last ? `Terakhir: ${formatBackupTime(status.lastAt)}` : "Belum ada cadangan otomatis.")}
            </span>
            Dibuat tiap 7 hari saat app dibuka; 3 terakhir disimpan. Cadangan ini berada di laptop yang sama, jadi
            sesekali pakai “Cadangkan sekarang…” ke flashdisk atau cloud.
          </>
        }
      >
        {last && (
          <button
            type="button"
            className={settingButton}
            onClick={() => {
              setRevealError(false);
              revealItemInDir(last).catch((err: unknown) => {
                console.error(err);
                setRevealError(true);
              });
            }}
          >
            Buka folder
          </button>
        )}
      </SettingRow>
      {(status?.error || revealError) && (
        <p role="alert" className="text-caption text-error">
          {revealError ? "Folder tidak bisa dibuka." : `Cadangan otomatis gagal dibuat: ${status?.error}`}
        </p>
      )}
    </div>
  );
}

/** Pengaturan > Data > cadangan: automatic, now, and restore. */
export function BackupControls() {
  const backup = useExportAction();
  const restore = useRestore(false);
  return (
    <>
      <AutoBackupNote />
      <SettingRow
        label="Cadangkan sekarang"
        description="Satu file ZIP berisi database dan cover, disimpan di tempat yang kamu pilih. File EPUB tidak ikut."
      >
        <button type="button" disabled={backup.busy} onClick={() => void backup.run(backUpNow)} className={settingButton}>
          {backup.busy ? "Menyimpan…" : "Cadangkan sekarang…"}
        </button>
      </SettingRow>
      {backup.state.kind !== "idle" && <ExportStatus state={backup.state} />}
      <SettingRow
        label="Pulihkan dari cadangan"
        description="Mengganti semua data dengan isi cadangan (.zip, atau .db dari folder cadangan). Data sekarang dicadangkan dulu."
      >
        <button type="button" disabled={restore.checking} onClick={restore.pick} className={settingButton}>
          {restore.checking ? "Memeriksa…" : "Pulihkan dari cadangan…"}
        </button>
      </SettingRow>
      {restore.error && (
        <p role="alert" className="text-caption text-error">
          {restore.error}
        </p>
      )}
      {restore.dialog}
    </>
  );
}
