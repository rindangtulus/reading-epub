import { PageHeader } from "../../lib/PageHeader";

/** Placeholder until the Vocab phase (word list, meanings, CSV export). */
export function VocabPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Vocab" />
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-muted">Belum ada kata tersimpan.</p>
        <p className="text-xs text-muted">
          Kata yang kamu simpan saat membaca akan muncul di sini. Segera hadir.
        </p>
      </div>
    </div>
  );
}
