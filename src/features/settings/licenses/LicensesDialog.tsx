import { useEffect, useMemo, useRef, useState } from "react";
import { formatCount } from "../../../lib/format";
import { IconArrowLeft, IconClose } from "../../../lib/icons";
import { ModalDialog } from "../../../lib/ModalDialog";
import { SectionTitle } from "../../../lib/PageHeader";
import { filterLicenses, type LicenseItem, type LicenseList } from "./licenseList";

const iconButton =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-panel focus-visible:outline-2 focus-visible:outline-accent";

const label = (item: LicenseItem) => (item.version ? `${item.name} ${item.version}` : item.name);

/** One component: its license, where its source is, and the full texts. */
function LicenseText({ item, texts }: { item: LicenseItem; texts: readonly string[] }) {
  return (
    <div
      // Scrolls with the keyboard as soon as it opens.
      tabIndex={0}
      ref={(el) => el?.focus()}
      aria-label={`Lisensi ${label(item)}`}
      className="min-h-0 flex-1 select-text overflow-y-auto px-5 py-4 text-body outline-none"
    >
      <p className="text-caption text-muted">Lisensi: {item.license}</p>
      {item.note && <p className="mt-1 text-caption">{item.note}</p>}
      {item.source && (
        <p className="mt-1 break-all text-caption">
          <span className="text-muted">Kode sumber:</span> {item.source}
        </p>
      )}
      {item.texts.map((t) => (
        <pre
          key={t}
          className="mt-4 rounded-md border border-line bg-panel p-3 font-sans text-caption whitespace-pre-wrap [overflow-wrap:anywhere]"
        >
          {texts[t]}
        </pre>
      ))}
    </div>
  );
}

/**
 * The licenses of everything that ships in the app (made at build time, scripts/licenses.ts).
 * The list is a file of its own in the app, loaded when the dialog opens.
 */
export function LicensesDialog({ onClose }: { onClose(): void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [list, setList] = useState<LicenseList | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState<LicenseItem | null>(null);
  /** The row to return to from a text. */
  const lastShown = useRef<LicenseItem | null>(null);

  useEffect(() => {
    let current = true;
    import("virtual:third-party-licenses").then(
      (m) => current && setList(m.default),
      (err: unknown) => {
        console.error("License list not loaded", err);
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, []);

  const groups = useMemo(() => (list ? filterLicenses(list, query) : []), [list, query]);
  const total = list ? list.groups.reduce((n, g) => n + g.items.length, 0) : 0;
  const back = () => {
    lastShown.current = shown;
    setShown(null);
  };

  return (
    <ModalDialog
      title="Lisensi pihak ketiga"
      initialFocus={closeRef}
      // Esc in a text goes back to the list first.
      onClose={shown ? back : onClose}
      className="h-[min(85vh,46rem)] w-[min(92vw,42rem)]"
    >
      <div className="flex h-full flex-col">
        <header className="flex shrink-0 items-center gap-2 border-b border-line px-5 py-3">
          {shown && (
            <button type="button" onClick={back} aria-label="Kembali ke daftar lisensi" title="Kembali" className={iconButton}>
              <IconArrowLeft width={18} height={18} />
            </button>
          )}
          <h2 className="min-w-0 flex-1 truncate text-heading">{shown ? label(shown) : "Lisensi pihak ketiga"}</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Tutup" title="Tutup" className={iconButton}>
            <IconClose width={18} height={18} />
          </button>
        </header>
        {shown && list ? (
          <LicenseText item={shown} texts={list.texts} />
        ) : (
          <>
            <div className="shrink-0 px-5 pt-3">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama atau lisensi…"
                aria-label="Cari nama atau lisensi"
                className="h-8 w-full rounded-md border border-line bg-panel px-2.5 text-body placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {failed && (
                <p role="alert" className="text-body text-error">
                  Daftar lisensi tidak bisa dimuat.
                </p>
              )}
              {!list && !failed && <p className="text-body text-muted">Memuat…</p>}
              {list && groups.length === 0 && <p className="text-body text-muted">Tidak ada yang cocok.</p>}
              {list && !query && (
                <p className="mb-4 text-caption text-muted">
                  App ini dibuat dengan {formatCount(total)} komponen pihak ketiga. Klik satu untuk membaca lisensinya.
                </p>
              )}
              {groups.map((group) => (
                <section key={group.title} aria-label={group.title} className="mb-5">
                  <SectionTitle>
                    {group.title} · {formatCount(group.items.length)}
                  </SectionTitle>
                  <ul className="mt-1.5">
                    {group.items.map((item) => (
                      <li key={`${item.name} ${item.version ?? ""}`} className="border-b border-line last:border-b-0">
                        <button
                          type="button"
                          ref={(el) => {
                            if (el && lastShown.current === item) {
                              lastShown.current = null;
                              el.focus();
                            }
                          }}
                          onClick={() => setShown(item)}
                          className="flex w-full items-baseline justify-between gap-4 rounded-sm px-1 py-1.5 text-left hover:bg-panel focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                        >
                          <span className="min-w-0 text-body [overflow-wrap:anywhere]">
                            {item.name}
                            {item.version && <span className="ml-1.5 text-caption text-muted">{item.version}</span>}
                          </span>
                          <span className="max-w-[45%] shrink-0 text-right text-caption text-muted">{item.license}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </ModalDialog>
  );
}
