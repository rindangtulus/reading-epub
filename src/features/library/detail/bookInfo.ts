/** Pure formatting for the Detail Buku panel. Empty metadata gives null, so it is not shown. */

const number = new Intl.NumberFormat("id", { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat("id", { dateStyle: "long" });

/** "Tetralogi Buru · #2" (or just the name when the position is unknown). */
export function formatSeries(series: string | null, index: number | null): string | null {
  if (!series) return null;
  return index != null && Number.isFinite(index) ? `${series} · #${number.format(index)}` : series;
}

/** "1,2 MB", "820 KB". */
export function formatFileSize(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${number.format(bytes / (1024 * 1024))} MB`;
}

/**
 * Rough page count from `length_estimate` (bytes of the linear XHTML documents, markup
 * included): about 2,600 bytes per printed page of ~1,800 characters.
 */
export const BYTES_PER_PAGE = 2600;

export function estimatePages(lengthEstimate: number | null): string | null {
  if (!lengthEstimate || lengthEstimate <= 0) return null;
  const pages = Math.max(1, Math.round(lengthEstimate / BYTES_PER_PAGE));
  return `± ${number.format(pages)} halaman`;
}

let languageNames: Intl.DisplayNames | null = null;

/** BCP 47 code → "Indonesia", "Inggris"; unknown codes are shown as they are. */
export function languageName(code: string | null): string | null {
  if (!code) return null;
  try {
    languageNames ??= new Intl.DisplayNames(["id"], { type: "language" });
    const name = languageNames.of(code);
    return name && name !== code ? name.charAt(0).toUpperCase() + name.slice(1) : code;
  } catch {
    return code;
  }
}

/** Publication year from "2021-04-05", "1980", "Maret 1980"; other text unchanged. */
export function publishedYear(date: string | null): string | null {
  if (!date?.trim()) return null;
  const m = /\b(\d{4})\b/.exec(date);
  return m ? m[1] : date.trim();
}

export function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : dateFormat.format(d);
}

/** Main button of the panel: progress comes in Fase 3, the label is ready for it. */
export function readActionLabel(progress: number): string {
  const p = Math.min(1, Math.max(0, progress || 0));
  if (p <= 0) return "Baca sekarang";
  return `Lanjutkan membaca · ${p < 0.01 ? 1 : Math.floor(p * 100)}%`;
}

/**
 * continue: open at the saved position. restart: from the start, after confirming that the
 * saved position will be replaced. again: from the start without asking (the book is finished).
 */
export type ReadActionKind = "continue" | "restart" | "again";

export interface ReadAction {
  label: string;
  kind: ReadActionKind;
}

/** The Detail Buku read buttons for a book's progress: the main one and an optional second. */
export function readActions(progress: number): { primary: ReadAction; secondary: ReadAction | null } {
  const p = Math.min(1, Math.max(0, progress || 0));
  if (p >= 1) {
    return {
      primary: { label: "Baca lagi", kind: "again" },
      secondary: { label: "Buka halaman terakhir", kind: "continue" },
    };
  }
  return {
    primary: { label: readActionLabel(p), kind: "continue" },
    secondary: p > 0 ? { label: "Mulai dari awal", kind: "restart" } : null,
  };
}
