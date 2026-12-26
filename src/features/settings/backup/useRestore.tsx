import { useCallback, useRef, useState, type ReactNode } from "react";
import { cancelRestore, pickBackup, type RestorePreview } from "./backups";
import { RestoreDialog } from "./RestoreDialog";

type RestoreState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "error"; message: string }
  | { kind: "confirm"; preview: RestorePreview };

/** "Pulihkan dari cadangan…": choose a file, check it, confirm. Render `dialog` somewhere. */
export function useRestore(inBackups: boolean): { pick(): void; checking: boolean; error: string | null; dialog: ReactNode } {
  const [state, setState] = useState<RestoreState>({ kind: "idle" });
  const running = useRef(false);
  const pick = useCallback(() => {
    if (running.current) return;
    running.current = true;
    setState({ kind: "checking" });
    pickBackup(inBackups)
      .then(
        (preview) => setState(preview ? { kind: "confirm", preview } : { kind: "idle" }),
        (err: unknown) => {
          console.error("Backup not usable", err);
          setState({ kind: "error", message: typeof err === "string" ? err : "Cadangan tidak bisa dibaca." });
        },
      )
      .finally(() => {
        running.current = false;
      });
  }, [inBackups]);
  const cancel = useCallback(() => {
    setState({ kind: "idle" });
    cancelRestore().catch((err: unknown) => console.error(err));
  }, []);
  return {
    pick,
    checking: state.kind === "checking",
    error: state.kind === "error" ? state.message : null,
    dialog: state.kind === "confirm" ? <RestoreDialog preview={state.preview} onCancel={cancel} /> : null,
  };
}
