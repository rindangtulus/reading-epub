import { confirm } from "@tauri-apps/plugin-dialog";
import type { BookSummary } from "../booksRepo";
import { formatProgress } from "../listing";

/**
 * "Mulai dari awal" asks first: the saved position is replaced as soon as the first page is
 * saved. "Baca lagi" (finished book) doesn't ask (`ask` false). True: open from the start.
 */
export async function confirmStartOver(book: BookSummary, ask: boolean): Promise<boolean> {
  if (!ask) return true;
  return confirm(
    `Posisi baca terakhir (${formatProgress(book.progress)}) akan diganti; buku dibuka dari halaman pertama.`,
    { title: "Mulai dari awal?", kind: "warning", okLabel: "Mulai dari awal", cancelLabel: "Batal" },
  );
}
