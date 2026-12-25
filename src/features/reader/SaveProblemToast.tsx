import { useEffect, useState, useSyncExternalStore } from "react";
import { IconClose } from "../../lib/icons";
import { getSaveProblems, retryFailedSaves, subscribeSaveProblems } from "./saveProblems";

/** How long "Posisi baca tersimpan lagi." stays. */
const RECOVERED_MS = 3000;

const smallButton =
  "shrink-0 rounded-md border border-line bg-app px-2.5 py-1 text-caption font-medium hover:bg-line " +
  "focus-visible:outline-2 focus-visible:outline-accent";

/**
 * App-wide: a reading position that couldn't be saved (CLAUDE.md "Keamanan data"). It is retried
 * automatically; "Coba sekarang" retries at once. × hides it until the next failure after a
 * successful save. Once saved: "Posisi baca tersimpan lagi." for a moment.
 */
export function SaveProblemToast() {
  const snap = useSyncExternalStore(subscribeSaveProblems, getSaveProblems);
  const [dismissed, setDismissed] = useState(false);
  const [recoveredSeen, setRecoveredSeen] = useState(0);

  useEffect(() => {
    if (snap.failing === 0) setDismissed(false);
  }, [snap.failing]);
  useEffect(() => {
    if (!snap.recovered) return;
    const t = setTimeout(() => setRecoveredSeen(snap.version), RECOVERED_MS);
    return () => clearTimeout(t);
  }, [snap.recovered, snap.version]);

  const showFailure = snap.failing > 0 && !dismissed;
  const showRecovered = !showFailure && snap.recovered && recoveredSeen !== snap.version;
  if (!showFailure && !showRecovered) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-40 flex justify-center px-4">
      {showFailure ? (
        <div
          role="alert"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setDismissed(true);
            }
          }}
          className="pointer-events-auto flex w-[min(30rem,100%)] items-start gap-3 rounded-lg border border-line bg-panel px-4 py-3 text-ink shadow-xl"
        >
          <div className="min-w-0 flex-1">
            <p className="text-caption font-medium">
              Posisi baca belum tersimpan{snap.reason ? ` (${snap.reason})` : ""}.
            </p>
            <p className="mt-0.5 text-caption text-muted" title={snap.detail ?? undefined}>
              Mencoba lagi otomatis.
            </p>
          </div>
          <button type="button" onClick={retryFailedSaves} className={smallButton}>
            Coba sekarang
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Tutup"
            title="Tutup (Esc)"
            className="-mr-1 flex size-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-line hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            <IconClose width={16} height={16} />
          </button>
        </div>
      ) : (
        <p role="status" className="rounded-full bg-ink px-3 py-1.5 text-caption text-app shadow-lg">
          Posisi baca tersimpan lagi.
        </p>
      )}
    </div>
  );
}
