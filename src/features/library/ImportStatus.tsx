import { secondaryButton } from "./buttons";
import { failureLine, progressLabel, summaryLine } from "./import/summary";
import type { LibraryApi } from "./useLibrary";

/** Import progress, the summary afterwards, and one-off errors, shown under the header. */
export function ImportStatus({ library }: { library: LibraryApi }) {
  const { progress, summary, notice } = library;
  return (
    <>
      {progress && (
        <div className="flex items-center gap-4 border-b border-line bg-panel px-6 py-3" role="status">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-4 text-body">
              <span className="font-medium tabular-nums">Mengimpor {progressLabel(progress)}</span>
              {progress.current && (
                <span className="min-w-0 truncate text-caption text-muted">{progress.current}</span>
              )}
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-accent transition-[width]"
                style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : "0%" }}
              />
            </div>
          </div>
          <button type="button" className={secondaryButton} onClick={library.cancelImport}>
            Batal
          </button>
        </div>
      )}

      {summary && (
        <div className="flex items-start gap-4 border-b border-line bg-panel px-6 py-3 text-body" role="status">
          <div className="min-w-0 flex-1">
            <p className="font-medium">{summaryLine(summary)}</p>
            {summary.failed.length > 0 && (
              <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-5 text-caption text-red-600">
                {summary.failed.map((f) => (
                  <li key={f.path} className="break-all" title={f.path}>
                    {failureLine(f)}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" className={secondaryButton} onClick={library.dismissSummary}>
            Tutup
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-4 border-b border-line px-6 py-3 text-body" role="alert">
          <p className="min-w-0 flex-1 text-red-600">{notice}</p>
          <button type="button" className={secondaryButton} onClick={library.dismissNotice}>
            Tutup
          </button>
        </div>
      )}
    </>
  );
}
