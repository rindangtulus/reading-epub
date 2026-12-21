import { useCallback, useEffect, useRef, useState } from "react";

export type ExportState =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "saved"; path: string }
  | { kind: "error"; message: string };

/** An export through the Save dialog: busy, where it was saved, or why not (cancelled: idle). */
export function useExportAction() {
  const [state, setState] = useState<ExportState>({ kind: "idle" });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async (save: () => Promise<string | null>) => {
    setState({ kind: "busy" });
    try {
      const path = await save();
      if (mounted.current) setState(path ? { kind: "saved", path } : { kind: "idle" });
    } catch (err) {
      console.error("Export failed", err);
      if (mounted.current) setState({ kind: "error", message: typeof err === "string" ? err : "Ekspor gagal. Coba lagi." });
    }
  }, []);

  return { state, run, busy: state.kind === "busy" };
}
