import { formatDuration } from "../../stats/stats";
import type { BookDataCounts } from "../booksRepo";

const number = new Intl.NumberFormat("id");

/**
 * "Ikut terhapus" lines of the removal confirmation (CLAUDE.md "Detail Buku" > hapus): only what
 * the book has. Empty when there is nothing besides the book itself.
 */
export function removalLines(c: BookDataCounts): string[] {
  const lines: string[] = [];
  if (c.highlights > 0) {
    const notes = c.notes > 0 ? ` (${number.format(c.notes)} dengan catatan)` : "";
    lines.push(`${number.format(c.highlights)} highlight${notes}`);
  }
  if (c.bookmarks > 0) lines.push(`${number.format(c.bookmarks)} bookmark`);
  if (c.vocabContexts > 0) lines.push(`${number.format(c.vocabContexts)} konteks Vocab (katanya tetap ada di Vocab)`);
  if (c.sessions > 0) lines.push(`${number.format(c.sessions)} sesi baca (${formatDuration(c.sessionSeconds)})`);
  if (c.finishes > 0) lines.push(`${number.format(c.finishes)} kali tamat (Statistik)`);
  return lines;
}

/** When the counts can't be read: say what goes with a book in general. */
export const REMOVAL_FALLBACK =
  "Highlight, catatan, bookmark, konteks Vocab, sesi baca, dan riwayat tamat buku ini ikut terhapus.";

export interface RemoveRequest {
  book: { id: number; title: string; author: string | null; file_path: string };
  /** null: the counts couldn't be read. */
  counts: BookDataCounts | null;
}

type Pending = RemoveRequest & { resolve(remove: boolean): void };

let pending: Pending | null = null;
const listeners = new Set<() => void>();
const notify = () => {
  for (const l of listeners) l();
};

/**
 * Shows the removal confirmation (RemoveBookDialogHost, in App) and resolves with the choice:
 * true = "Hapus". It is an in-app dialog, not the system one, so "Batal" can be the default.
 */
export function askRemoveBook(request: RemoveRequest): Promise<boolean> {
  pending?.resolve(false);
  return new Promise((resolve) => {
    const mine: Pending = {
      ...request,
      resolve: (remove) => {
        if (pending === mine) {
          pending = null;
          notify();
        }
        resolve(remove);
      },
    };
    pending = mine;
    notify();
  });
}

export function subscribeRemoveRequest(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getRemoveRequest(): Pending | null {
  return pending;
}
