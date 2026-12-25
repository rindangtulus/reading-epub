import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type SyntheticEvent } from "react";
import { exportHighlights } from "../../highlights/exportMarkdown";
import { listHighlights } from "../../highlights/highlightsRepo";
import { secondaryButton } from "../buttons";
import {
  getRemoveRequest,
  REMOVAL_FALLBACK,
  removalLines,
  subscribeRemoveRequest,
  type RemoveRequest,
} from "./removeBook";

const dangerButton =
  "inline-flex shrink-0 items-center gap-2 rounded-md bg-red-600 px-3 py-1.5 text-body font-medium text-white " +
  "hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent " +
  "disabled:pointer-events-none disabled:opacity-50";

type ExportState = { kind: "idle" } | { kind: "busy" } | { kind: "saved"; path: string } | { kind: "error"; message: string };

interface RemoveBookDialogProps extends RemoveRequest {
  /** Saves the book's highlights as Markdown (Save dialog); the path, or null when cancelled. */
  exportHighlights(): Promise<string | null>;
  onDone(remove: boolean): void;
}

/**
 * "Hapus dari Library?" (CLAUDE.md "Detail Buku" > hapus): what is removed with the book, that the
 * EPUB file stays, and "Ekspor highlight dulu" while the book has highlights. "Batal" has the
 * focus, so Enter never removes by accident; Esc and a click outside cancel too.
 */
export function RemoveBookDialog({ book, counts, exportHighlights, onDone }: RemoveBookDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [exportState, setExportState] = useState<ExportState>({ kind: "idle" });
  const lines = counts ? removalLines(counts) : null;
  const canExport = (counts?.highlights ?? 0) > 0 && exportState.kind !== "saved";
  const busy = exportState.kind === "busy";

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const returnFocus = document.activeElement as HTMLElement | null;
    dialog.showModal();
    cancelRef.current?.focus();
    return () => {
      dialog.close();
      if (returnFocus?.isConnected) returnFocus.focus();
    };
  }, []);
  // The export button goes away once saved: the focus goes back to "Batal".
  useEffect(() => {
    if (exportState.kind === "saved") cancelRef.current?.focus();
  }, [exportState.kind]);

  const runExport = async () => {
    setExportState({ kind: "busy" });
    try {
      const path = await exportHighlights();
      setExportState(path ? { kind: "saved", path } : { kind: "idle" });
    } catch (err) {
      console.error("Export failed", err);
      setExportState({ kind: "error", message: typeof err === "string" ? err : "Ekspor gagal. Coba lagi." });
    }
  };

  const cancel = (e?: SyntheticEvent) => {
    e?.preventDefault();
    if (!busy) onDone(false);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="remove-book-title"
      aria-describedby="remove-book-body"
      onCancel={cancel}
      onClick={(e) => e.target === e.currentTarget && cancel()}
      className="m-auto w-[min(92vw,30rem)] rounded-xl bg-app p-0 text-ink shadow-2xl backdrop:bg-black/45"
    >
      <div className="flex flex-col gap-3 px-5 py-4">
        <h2 id="remove-book-title" className="text-heading">
          Hapus dari Library?
        </h2>
        <div id="remove-book-body" className="flex flex-col gap-3 text-body">
          <p>“{book.title}” akan dihapus dari Library beserta cover-nya.</p>
          {lines === null ? (
            <p>{REMOVAL_FALLBACK}</p>
          ) : (
            lines.length > 0 && (
              <div>
                <p className="font-medium">Ikut terhapus dan tidak bisa dikembalikan:</p>
                <ul className="mt-1 list-disc pl-5">
                  {lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            )
          )}
          <p>
            File EPUB aslinya tidak dihapus dan tetap ada di:
            <span className="mt-0.5 block break-all text-caption text-muted">{book.file_path}</span>
          </p>
          {exportState.kind === "saved" && (
            <p role="status" className="break-all text-caption">
              Highlight sudah diekspor ke: {exportState.path}
            </p>
          )}
          {exportState.kind === "error" && (
            <p role="alert" className="text-caption">
              {exportState.message}
            </p>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {canExport && (
            <button type="button" onClick={() => void runExport()} disabled={busy} className={secondaryButton}>
              {busy ? "Mengekspor…" : "Ekspor highlight dulu"}
            </button>
          )}
          <span className="flex-1" />
          <button ref={cancelRef} type="button" onClick={() => cancel()} disabled={busy} className={secondaryButton}>
            Batal
          </button>
          <button type="button" onClick={() => onDone(true)} disabled={busy} className={dangerButton}>
            Hapus
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Mounted once in App: shows the dialog asked for with askRemoveBook. */
export function RemoveBookDialogHost() {
  const request = useSyncExternalStore(subscribeRemoveRequest, getRemoveRequest);
  if (!request) return null;
  const { book } = request;
  return (
    <RemoveBookDialog
      key={book.id}
      book={book}
      counts={request.counts}
      exportHighlights={async () => exportHighlights({ title: book.title, author: book.author }, await listHighlights(book.id))}
      onDone={request.resolve}
    />
  );
}
