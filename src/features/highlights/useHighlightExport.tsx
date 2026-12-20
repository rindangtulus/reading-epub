import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useRef, useState } from "react";
import { baseName, exportHighlights, type ExportBook } from "./exportMarkdown";
import type { Highlight } from "./highlightsRepo";

type ExportState =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "saved"; path: string }
  | { kind: "error"; message: string };

/** The "Ekspor" action: the Save dialog, then where it was saved (or why not). */
export function useHighlightExport() {
  const [state, setState] = useState<ExportState>({ kind: "idle" });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async (book: ExportBook, highlights: readonly Highlight[]) => {
    if (!highlights.length) return;
    setState({ kind: "busy" });
    try {
      const path = await exportHighlights(book, highlights);
      // Cancelled in the dialog: nothing happened, nothing to say.
      if (mounted.current) setState(path ? { kind: "saved", path } : { kind: "idle" });
    } catch (err) {
      console.error("Export failed", err);
      if (mounted.current) setState({ kind: "error", message: typeof err === "string" ? err : "Ekspor gagal. Coba lagi." });
    }
  }, []);

  return { state, run, busy: state.kind === "busy", clear: () => setState({ kind: "idle" }) };
}

const linkButton =
  "rounded-sm text-caption font-medium text-ink underline underline-offset-2 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-accent";

/** "Tersimpan: <file>" with a button to show it in its folder, or the error. */
export function ExportStatus({ state }: { state: ExportState }) {
  if (state.kind === "saved") {
    return (
      <p role="status" className="flex flex-wrap items-baseline gap-x-2 text-caption text-muted">
        <span className="min-w-0 break-all">
          Tersimpan: <span className="text-ink">{baseName(state.path)}</span>
        </span>
        <button
          type="button"
          className={linkButton}
          onClick={() => revealItemInDir(state.path).catch((err: unknown) => console.error(err))}
        >
          Tampilkan di folder
        </button>
      </p>
    );
  }
  if (state.kind === "error") {
    return (
      <p role="alert" className="text-caption text-red-600">
        {state.message}
      </p>
    );
  }
  return <p role="status" className="sr-only">{state.kind === "busy" ? "Menyimpan…" : ""}</p>;
}
