import { fileNameOf } from "../../../lib/openEpubFile";
import type { ImportOutcome } from "./importEpub";
import { formatCount } from "../../../lib/format";

export interface ImportProgress {
  /** True while a folder is still being scanned for .epub files. */
  scanning: boolean;
  done: number;
  total: number;
  /** File name currently being imported. */
  current: string | null;
}

export interface ImportSummary {
  total: number;
  imported: number;
  duplicates: number;
  relinked: number;
  failed: Array<{ path: string; error: string }>;
  /** Files not processed because the user cancelled. */
  skipped: number;
}

export function summarize(outcomes: readonly ImportOutcome[], total: number): ImportSummary {
  const summary: ImportSummary = {
    total,
    imported: 0,
    duplicates: 0,
    relinked: 0,
    failed: [],
    skipped: Math.max(0, total - outcomes.length),
  };
  for (const o of outcomes) {
    if (o.kind === "imported") summary.imported++;
    else if (o.kind === "duplicate") summary.duplicates++;
    else if (o.kind === "relinked") summary.relinked++;
    else summary.failed.push({ path: o.path, error: o.error });
  }
  return summary;
}

/** "12/40 buku" */
export const progressLabel = (p: ImportProgress): string =>
  p.scanning ? "Mencari file EPUB…" : `${formatCount(Math.min(p.done + 1, p.total))}/${formatCount(p.total)} buku`;

/** One-line Indonesian summary, e.g. "3 buku diimpor · 1 duplikat dilewati · 1 gagal". */
export function summaryLine(s: ImportSummary): string {
  if (s.total === 0) return "Tidak ada file EPUB di folder ini.";
  const parts: string[] = [];
  if (s.imported) parts.push(`${formatCount(s.imported)} buku diimpor`);
  if (s.duplicates) parts.push(`${formatCount(s.duplicates)} duplikat dilewati`);
  if (s.relinked) parts.push(`${s.relinked} lokasi file diperbarui`);
  if (s.failed.length) parts.push(`${formatCount(s.failed.length)} gagal`);
  if (s.skipped) parts.push(`${s.skipped} dibatalkan`);
  return parts.join(" · ") || "Tidak ada yang diimpor.";
}

export const failureLine = (f: { path: string; error: string }): string =>
  `${fileNameOf(f.path)}: ${f.error}`;
