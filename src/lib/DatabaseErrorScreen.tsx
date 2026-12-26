import { invoke } from "@tauri-apps/api/core";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useEffect, useRef, useState } from "react";
import { useRestore } from "../features/settings/backup/useRestore";
import { dbProblemText, type DbStatus } from "./dbStatus";

const button =
  "inline-flex items-center rounded-md px-3 py-2 text-body font-medium " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * Shown instead of the app when the database can't be used (CLAUDE.md "Keamanan data"): what
 * happened, where the database and its backup are, "Buka folder", "Pulihkan dari cadangan…" and
 * "Tutup". Nothing else runs, so nothing can write to the database.
 */
export function DatabaseErrorScreen({ status }: { status: DbStatus }) {
  const text = dbProblemText(status);
  const [revealError, setRevealError] = useState<string | null>(null);
  const restore = useRestore(true);
  // While old files wait to go back there must be no second restore.
  const canRestore = status.problem !== "restoreIncomplete" && status.dbPath !== "";
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => closeRef.current?.focus(), []);

  const backupLabel = status.backupMade ? "Cadangan sebelum pembaruan" : "Cadangan terakhir";
  const reveal = () => {
    setRevealError(null);
    revealItemInDir(status.backup ?? status.dbPath).catch((err: unknown) => {
      console.error(err);
      setRevealError("Folder tidak bisa dibuka.");
    });
  };

  return (
    <main className="flex h-full items-center justify-center overflow-auto bg-app p-6 text-ink">
      <div role="alertdialog" aria-labelledby="db-error-title" aria-describedby="db-error-body" className="w-full max-w-xl">
        <h1 id="db-error-title" className="text-title">
          {text.title}
        </h1>
        <p id="db-error-body" className="mt-3 text-body">
          {text.body}
        </p>
        <p className="mt-2 text-body">{text.hint}</p>

        <dl className="mt-5 space-y-3 text-caption">
          <div>
            <dt className="text-muted">Database</dt>
            <dd className="[overflow-wrap:anywhere]">{status.dbPath}</dd>
          </div>
          <div>
            <dt className="text-muted">{status.backup ? backupLabel : "Folder cadangan"}</dt>
            <dd className="[overflow-wrap:anywhere]">
              {status.backup ?? (
                <>
                  {status.backupsDir}
                  <span className="block text-muted">Belum ada cadangan.</span>
                </>
              )}
            </dd>
          </div>
        </dl>

        {status.detail && (
          <details className="mt-4 text-caption">
            <summary className="cursor-pointer text-muted">Detail teknis</summary>
            <pre className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-md bg-panel p-3">{status.detail}</pre>
          </details>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button type="button" onClick={reveal} className={`${button} border border-line hover:bg-panel`}>
            Buka folder
          </button>
          {canRestore && (
            <button
              type="button"
              onClick={restore.pick}
              disabled={restore.checking}
              className={`${button} border border-line hover:bg-panel disabled:text-muted`}
            >
              {restore.checking ? "Memeriksa…" : "Pulihkan dari cadangan…"}
            </button>
          )}
          <button
            ref={closeRef}
            type="button"
            onClick={() => void invoke("finish_close")}
            className={`${button} bg-accent text-on-accent hover:brightness-95`}
          >
            Tutup
          </button>
          {revealError && (
            <span role="alert" className="text-caption">
              {revealError}
            </span>
          )}
        </div>
        {restore.error && (
          <p role="alert" className="mt-3 text-caption text-error">
            {restore.error}
          </p>
        )}
        {restore.dialog}
      </div>
    </main>
  );
}
