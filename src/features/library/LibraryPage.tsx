import { IconOpen } from "../../lib/icons";
import { PageHeader } from "../../lib/PageHeader";

interface LibraryPageProps {
  onImport(): void;
}

const primaryButton =
  "inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white " +
  "hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** Placeholder until the Library phase (List / Grid / Shelf, Detail Buku). */
export function LibraryPage({ onImport }: LibraryPageProps) {
  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Library"
        actions={
          <button type="button" className={primaryButton} onClick={onImport} title="Impor EPUB (Ctrl+O)">
            <IconOpen width={18} height={18} />
            Impor EPUB
          </button>
        }
      />
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-muted">Belum ada buku di Library.</p>
        <p className="text-xs text-muted">
          Impor file EPUB untuk mulai membaca, atau tekan Ctrl+O. Daftar buku menyusul di fase Library.
        </p>
      </div>
    </div>
  );
}
