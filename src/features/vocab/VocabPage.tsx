import { EmptyState } from "../../lib/EmptyState";
import { PageHeader } from "../../lib/PageHeader";

/** Placeholder until the Vocab phase (word list, meanings, CSV export). */
export function VocabPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Vocab" />
      <EmptyState
        title="Belum ada kata tersimpan."
        hint="Kata yang kamu simpan saat membaca akan muncul di sini. Segera hadir."
      />
    </div>
  );
}
