import { useEffect, useRef, useState } from "react";
import { IconClose, IconLink } from "../../lib/icons";

/** How long the toast stays when nobody points at it or focuses it. */
const SHOW_MS = 8000;
/** After "Salin link": long enough to read "Link disalin". */
const COPIED_MS = 1500;
const MAX_SHOWN = 300;

/** The link as the toast shows it: one line of text, cut when very long. */
export function displayUrl(href: string): string {
  const text = href.replace(/\s+/gu, " ").trim();
  return text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN - 1)}…` : text;
}

export interface BlockedLink {
  /** Bumped per click, so the same link clicked again shows the toast again. */
  id: number;
  href: string;
}

/**
 * A link in the book that points outside it was clicked (CLAUDE.md "Aturan jaringan & izin"):
 * it stays closed (the app is offline); the toast shows where it goes and copies it on request.
 * It stays while pointed at or focused, and Esc in it closes it.
 */
export function ExternalLinkToast({ link, onClose }: { link: BlockedLink; onClose(): void }) {
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const [held, setHeld] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => setCopied("no"), [link.id]);
  useEffect(() => {
    if (held) return;
    const t = setTimeout(onClose, copied === "yes" ? COPIED_MS : SHOW_MS);
    return () => clearTimeout(t);
  }, [held, copied, link.id, onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link.href);
      setCopied("yes");
      setHeld(false); // close shortly after, even with the pointer still on it
    } catch (err) {
      console.error("Copy failed", err);
      setCopied("failed");
    }
  };

  return (
    <div
      ref={rootRef}
      role="status"
      aria-live="polite"
      onPointerEnter={() => copied !== "yes" && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => copied !== "yes" && setHeld(true)}
      onBlur={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget as Node | null)) setHeld(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
      className="pointer-events-auto flex w-[min(34rem,calc(100vw-2rem))] items-start gap-3 rounded-lg border border-line bg-panel px-4 py-3 text-ink shadow-xl"
    >
      <IconLink width={18} height={18} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-caption font-medium">Link ke luar buku tidak dibuka</p>
        <p className="mt-0.5 line-clamp-2 text-caption break-all text-muted select-text" title={link.href}>
          {displayUrl(link.href)}
        </p>
        {copied === "failed" && <p className="mt-1 text-caption text-red-600">Link tidak bisa disalin.</p>}
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        disabled={copied === "yes"}
        className="shrink-0 rounded-md border border-line bg-app px-2.5 py-1 text-caption font-medium hover:bg-line focus-visible:outline-2 focus-visible:outline-accent disabled:pointer-events-none"
      >
        {copied === "yes" ? "Link disalin" : "Salin link"}
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup"
        title="Tutup (Esc)"
        className="-mr-1 flex size-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-line hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        <IconClose width={16} height={16} />
      </button>
    </div>
  );
}
