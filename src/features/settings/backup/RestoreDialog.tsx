import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { ModalDialog } from "../../../lib/ModalDialog";
import { baseName } from "../../highlights/exportMarkdown";
import { dangerButton, secondaryButton } from "../../library/buttons";
import { compareRows, formatBackupTime, startRestore, type RestorePreview } from "./backups";

/**
 * "Pulihkan dari cadangan…", after the file was checked: what the backup holds next to the
 * current data, and what will happen. "Batal" has the focus, so Enter never restores by accident.
 */
export function RestoreDialog({ preview, onCancel }: { preview: RestorePreview; onCancel(): void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<{ kind: "idle" | "busy" } | { kind: "error"; message: string }>({ kind: "idle" });
  /** False under `tauri dev`, where the app only closes. */
  const [restarts, setRestarts] = useState(true);
  useEffect(() => {
    invoke<boolean>("restarts_itself").then(setRestarts, () => {});
  }, []);
  const busy = state.kind === "busy";

  const confirm = async () => {
    setState({ kind: "busy" });
    try {
      await startRestore(); // stays busy: the app is closing
    } catch (err) {
      console.error("Restore not started", err);
      setState({ kind: "error", message: typeof err === "string" ? err : "Pemulihan gagal dimulai. Datamu tidak berubah." });
      cancelRef.current?.focus();
    }
  };

  return (
    <ModalDialog title="Pulihkan data dari cadangan?" initialFocus={cancelRef} onClose={onCancel} busy={busy}>
      <div className="flex flex-col gap-3 px-5 py-4 text-body">
        <h2 className="text-heading">Pulihkan data dari cadangan?</h2>
        <p className="break-all text-caption text-muted">{baseName(preview.file)}</p>
        <p>
          Semua data sekarang diganti dengan isi cadangan ini: daftar buku, posisi baca, highlight, bookmark, Vocab,
          statistik, dan pengaturan.
        </p>
        <table className="w-full border-collapse text-left tabular-nums">
          <thead>
            <tr className="border-b border-line text-caption text-muted">
              <th className="py-1.5 pr-3 font-medium">
                <span className="sr-only">Isi</span>
              </th>
              <th className="py-1.5 pr-3 font-medium">Cadangan ini</th>
              <th className="py-1.5 font-medium">Data sekarang</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-line">
              <th className="py-1.5 pr-3 font-normal text-muted">Dibuat</th>
              <td className="py-1.5 pr-3">{formatBackupTime(preview.createdAt)}</td>
              <td className="py-1.5">{preview.current ? "sekarang" : "tidak bisa dibaca"}</td>
            </tr>
            {compareRows(preview).map((row) => (
              <tr key={row.label} className="border-b border-line">
                <th className="py-1.5 pr-3 font-normal text-muted">{row.label}</th>
                <td className="py-1.5 pr-3">{row.backup}</td>
                <td className="py-1.5">{row.current}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Data sekarang dicadangkan dulu ke folder “sebelum-pemulihan”, lalu{" "}
          {restarts ? "app dimulai ulang." : "app ditutup (mode pengembangan: jalankan lagi sendiri)."} Bila pemulihan
          gagal, data sekarang dikembalikan. File EPUB tidak disentuh.
        </p>
        {state.kind === "error" && (
          <p role="alert" className="text-error">
            {state.message}
          </p>
        )}
        <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={onCancel} disabled={busy} className={secondaryButton}>
            Batal
          </button>
          <button type="button" onClick={() => void confirm()} disabled={busy} className={dangerButton}>
            {busy ? "Memulihkan…" : restarts ? "Pulihkan dan mulai ulang" : "Pulihkan dan tutup app"}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
