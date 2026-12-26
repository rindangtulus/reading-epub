import { useRef, useState } from "react";
import { ModalDialog } from "../../../lib/ModalDialog";
import { primaryButton } from "../../library/buttons";
import { formatBackupTime, type RestoreOutcome } from "./backups";

/** After the restart: the restore worked, or it was undone and why. Shown once. */
export function RestoreOutcomeDialog({ outcome }: { outcome: RestoreOutcome | null }) {
  const [open, setOpen] = useState(outcome !== null);
  const okRef = useRef<HTMLButtonElement>(null);
  if (!open || !outcome) return null;
  const title = outcome.restored ? "Data sudah dipulihkan" : "Pemulihan dibatalkan";
  return (
    <ModalDialog title={title} initialFocus={okRef} onClose={() => setOpen(false)}>
      <div className="flex flex-col gap-3 px-5 py-4 text-body">
        <h2 className="text-heading">{title}</h2>
        {outcome.restored ? (
          <>
            <p>App sekarang memakai data dari cadangan tanggal {formatBackupTime(outcome.createdAt)}.</p>
            <p>
              Bila ada buku bertanda “File tidak ditemukan”, klik “Impor folder” di Library lalu pilih folder bukumu.
              Buku yang sama dikenali dari isinya dan disambungkan lagi.
            </p>
          </>
        ) : (
          <p>Pemulihan tidak selesai, jadi data lama dikembalikan. Tidak ada yang berubah.</p>
        )}
        {outcome.safety && (
          <p>
            {outcome.restored ? "Data sebelum pemulihan disimpan di:" : "Cadangan data lama juga tetap ada di:"}
            <span className="mt-0.5 block select-text break-all text-caption text-muted">{outcome.safety}</span>
          </p>
        )}
        {outcome.detail && (
          <details className="text-caption">
            <summary className="cursor-pointer text-muted">Detail teknis</summary>
            <pre className="mt-2 rounded-md bg-panel p-3 whitespace-pre-wrap [overflow-wrap:anywhere]">{outcome.detail}</pre>
          </details>
        )}
        <div className="mt-1 flex justify-end">
          <button ref={okRef} type="button" onClick={() => setOpen(false)} className={primaryButton}>
            Tutup
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
