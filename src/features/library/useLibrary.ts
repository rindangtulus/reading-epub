import { useCallback, useEffect, useRef, useState } from "react";
import { confirm } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { deleteCover } from "../../lib/covers";
import { sha256Hex } from "../../lib/hash";
import {
  fileExists,
  fileNameOf,
  pickEpubFolder,
  pickEpubPath,
  pickEpubPaths,
  readEpubBytes,
} from "../../lib/openEpubFile";
import {
  countBookData,
  deleteBook,
  findBookByHash,
  listBooks,
  markBookOpened,
  saveShelfMove,
  updateBookFile,
  type BookSummary,
  type SavedPosition,
} from "./booksRepo";
import { askRemoveBook } from "./detail/removeBook";
import { errorMessage } from "./import/errors";
import { importEpub, type ImportOutcome } from "./import/importEpub";
import { findEpubFiles } from "./import/scanFolder";
import { summarize, type ImportProgress, type ImportSummary } from "./import/summary";
import { applyShelfMove, planShelfMove } from "./shelfDrag";

/** How many file-existence checks run at once when the Library loads. */
const EXISTS_CONCURRENCY = 4;

/**
 * Ctrl+O's import: the book to read (new or already in the Library); "cancelled" when no file
 * was chosen; "failed" when the reason is shown in the Library (import error, the dialog
 * couldn't open); "busy" while another import runs (its progress is in the Library).
 */
export type ReadingImport =
  | { kind: "book"; book: BookSummary }
  | { kind: "cancelled" }
  | { kind: "failed" }
  | { kind: "busy" };

export interface LibraryApi {
  books: BookSummary[];
  loaded: boolean;
  /** Ids of books whose file can't be found (moved, renamed, deleted, or access lost). */
  missing: ReadonlySet<number>;
  progress: ImportProgress | null;
  summary: ImportSummary | null;
  /** Error from the last single action (dialog, relocate, loading). */
  notice: string | null;
  dismissSummary(): void;
  dismissNotice(): void;
  importFiles(): Promise<void>;
  importFolder(): Promise<void>;
  /** Ctrl+O: import one file to read it right away (see ReadingImport). */
  importForReading(): Promise<ReadingImport>;
  cancelImport(): void;
  /** "Cari ulang file": choose the book's new location; resolves to the updated book or null. */
  relocate(book: BookSummary): Promise<BookSummary | null>;
  setMissing(id: number, isMissing: boolean): void;
  /** Records that the book was opened now (for "Terakhir dibaca"). */
  markOpened(id: number): void;
  /** Mirrors a reading position the Reader just saved, so the List shows it at once. */
  updatePosition(id: number, position: SavedPosition): void;
  /**
   * "Hapus dari Library": asks first, naming what goes with the book (highlights, bookmarks,
   * Vocab contexts, sessions, finishes), then removes the row and its cover thumbnail. The EPUB
   * file itself is never touched. Resolves to true when the book was removed.
   */
  removeBook(book: BookSummary): Promise<boolean>;
  /** Shows the EPUB in the system file manager. */
  revealFile(book: BookSummary): void;
  /**
   * Arranging the Shelf: puts book `id` before the `target`-th of the other books in shelf order
   * (their count: after the last). Shown at once, saved right away; on failure the saved order
   * is loaded again and a notice says so.
   */
  moveOnShelf(id: number, target: number): void;
}

export function useLibrary(): LibraryApi {
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [missing, setMissingSet] = useState<ReadonlySet<number>>(() => new Set());
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const importing = useRef<AbortController | null>(null);
  const checkSeq = useRef(0);

  const setMissing = useCallback((id: number, isMissing: boolean) => {
    setMissingSet((prev) => {
      if (prev.has(id) === isMissing) return prev;
      const next = new Set(prev);
      if (isMissing) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  /** Checks in the background which files are gone; results stream in per book. */
  const checkFiles = useCallback(
    async (rows: BookSummary[]) => {
      const seq = ++checkSeq.current;
      let next = 0;
      const worker = async () => {
        while (next < rows.length && seq === checkSeq.current) {
          const book = rows[next++];
          const ok = await fileExists(book.file_path);
          if (seq === checkSeq.current) setMissing(book.id, !ok);
        }
      };
      await Promise.all(Array.from({ length: EXISTS_CONCURRENCY }, worker));
    },
    [setMissing],
  );

  const refresh = useCallback(async () => {
    try {
      const rows = await listBooks();
      setBooks(rows);
      setLoaded(true);
      void checkFiles(rows);
    } catch (err) {
      console.error(err);
      setNotice(`Library tidak bisa dimuat: ${errorMessage(err)}`);
      setLoaded(true);
    }
  }, [checkFiles]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Runs one import job (one at a time) with progress, cancel and a summary. */
  const runImport = useCallback(
    async (
      collect: (signal: AbortSignal) => Promise<string[]>,
      { quiet = false }: { quiet?: boolean } = {},
    ): Promise<ImportOutcome[]> => {
      if (importing.current) return [];
      const ctrl = new AbortController();
      importing.current = ctrl;
      setSummary(null);
      setNotice(null);
      setProgress({ scanning: true, done: 0, total: 0, current: null });
      const outcomes: ImportOutcome[] = [];
      let total = 0;
      try {
        const paths = await collect(ctrl.signal);
        total = paths.length;
        for (const path of paths) {
          if (ctrl.signal.aborted) break;
          setProgress({ scanning: false, done: outcomes.length, total, current: fileNameOf(path) });
          outcomes.push(await importEpub(path));
        }
      } catch (err) {
        if (!ctrl.signal.aborted) setNotice(`Impor gagal: ${errorMessage(err)}`);
      } finally {
        importing.current = null;
        setProgress(null);
      }
      const result = summarize(outcomes, total);
      // A single Ctrl+O import only reports problems; the book simply opens otherwise.
      if (!quiet || result.failed.length) setSummary(result);
      if (outcomes.some((o) => o.kind !== "failed" && o.kind !== "duplicate")) await refresh();
      return outcomes;
    },
    [refresh],
  );

  // Test-only import without dialogs (npm run tauri:test). The condition is a build-time constant,
  // so normal builds drop the dynamic import and the module with it.
  useEffect(() => {
    if (import.meta.env.VITE_TEST_HOOKS !== "1") return;
    let uninstall: (() => void) | undefined;
    let cancelled = false;
    void import("../../lib/testHooks").then(({ installTestHooks }) => {
      if (!cancelled) uninstall = installTestHooks(runImport, findEpubFiles);
    });
    return () => {
      cancelled = true;
      uninstall?.();
    };
  }, [runImport]);

  const guardDialog = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (err) {
      setNotice(`Dialog tidak bisa dibuka: ${errorMessage(err)}`);
      return null;
    }
  }, []);

  const importFiles = useCallback(async () => {
    const paths = await guardDialog(pickEpubPaths);
    if (paths?.length) await runImport(async () => paths);
  }, [guardDialog, runImport]);

  const importFolder = useCallback(async () => {
    const dir = await guardDialog(pickEpubFolder);
    if (dir) await runImport((signal) => findEpubFiles(dir, signal));
  }, [guardDialog, runImport]);

  const importForReading = useCallback(async (): Promise<ReadingImport> => {
    if (importing.current) return { kind: "busy" };
    let path: string | null;
    try {
      path = await pickEpubPath();
    } catch (err) {
      setNotice(`Dialog tidak bisa dibuka: ${errorMessage(err)}`);
      return { kind: "failed" };
    }
    if (!path) return { kind: "cancelled" };
    const [outcome] = await runImport(async () => [path], { quiet: true });
    if (!outcome) return { kind: "cancelled" }; // stopped before the file was read
    if (outcome.kind === "failed") return { kind: "failed" };
    setMissing(outcome.book.id, false);
    return { kind: "book", book: outcome.book };
  }, [runImport, setMissing]);

  const cancelImport = useCallback(() => importing.current?.abort(), []);

  const relocate = useCallback(
    async (book: BookSummary): Promise<BookSummary | null> => {
      setNotice(null);
      const path = await guardDialog(pickEpubPath);
      if (!path) return null;
      try {
        const bytes = await readEpubBytes(path);
        const hash = await sha256Hex(bytes);
        if (hash !== book.file_hash) {
          const other = await findBookByHash(hash);
          if (other && other.id !== book.id) {
            setNotice(`File ${fileNameOf(path)} sudah ada di Library sebagai “${other.title}”.`);
            return null;
          }
          const ok = await confirm(
            `Isi file “${fileNameOf(path)}” berbeda dari buku “${book.title}” yang dulu diimpor ` +
              "(mungkin edisi atau versi lain). Posisi baca, highlight, dan Vocab yang tersimpan " +
              "bisa meleset.\n\nTetap pakai file ini?",
            { title: "Isi file berbeda", kind: "warning", okLabel: "Tetap pakai", cancelLabel: "Batal" },
          );
          if (!ok) return null;
        }
        await updateBookFile(book.id, { path, hash, size: bytes.byteLength });
        const updated: BookSummary = { ...book, file_path: path, file_hash: hash, file_size: bytes.byteLength };
        setBooks((prev) => prev.map((b) => (b.id === book.id ? updated : b)));
        setMissing(book.id, false);
        return updated;
      } catch (err) {
        console.error(err);
        setNotice(`Lokasi file tidak bisa diperbarui: ${errorMessage(err)}`);
        return null;
      }
    },
    [guardDialog, setMissing],
  );

  const markOpened = useCallback((id: number) => {
    markBookOpened(id)
      .then((at) =>
        setBooks((prev) => prev.map((b) => (b.id === id ? { ...b, last_opened_at: at } : b))),
      )
      .catch((err: unknown) => console.error("last_opened_at not saved", err));
  }, []);

  const updatePosition = useCallback((id: number, position: SavedPosition) => {
    setBooks((prev) =>
      prev.map((b) =>
        b.id === id
          ? {
              ...b,
              last_cfi: position.cfi,
              progress: position.progress,
              finished_at: position.finishedAt ?? b.finished_at,
              reread_chars: position.rereadChars,
            }
          : b,
      ),
    );
  }, []);

  const removeBook = useCallback(
    async (book: BookSummary) => {
      setNotice(null);
      const counts = await countBookData(book.id).catch((err: unknown) => {
        console.error("Book data not counted", err);
        return null;
      });
      const ok = await askRemoveBook({ book, counts });
      if (!ok) return false;
      try {
        await deleteBook(book.id);
      } catch (err) {
        console.error(err);
        setNotice(`Buku tidak bisa dihapus dari Library: ${errorMessage(err)}`);
        return false;
      }
      if (book.cover_file) {
        deleteCover(book.cover_file).catch((err: unknown) => console.warn("Cover not deleted", err));
      }
      setBooks((prev) => prev.filter((b) => b.id !== book.id));
      setMissing(book.id, false);
      return true;
    },
    [setMissing],
  );

  const booksRef = useRef(books);
  booksRef.current = books;
  const moveOnShelf = useCallback((id: number, target: number) => {
    const ordered = booksRef.current.slice().sort((a, b) => a.shelf_order - b.shelf_order || a.id - b.id);
    const move = planShelfMove(ordered, id, target);
    if (!move) return;
    setBooks((prev) => applyShelfMove(prev, move));
    saveShelfMove(move).catch(async (err: unknown) => {
      console.error(err);
      setNotice(`Urutan rak tidak tersimpan: ${errorMessage(err)}`);
      try {
        setBooks(await listBooks());
      } catch (reloadErr) {
        console.error(reloadErr);
      }
    });
  }, []);

  const revealFile = useCallback((book: BookSummary) => {
    revealItemInDir(book.file_path).catch((err: unknown) => {
      console.error(err);
      setNotice(`Lokasi file tidak bisa dibuka: ${errorMessage(err)}`);
    });
  }, []);

  return {
    books,
    loaded,
    missing,
    progress,
    summary,
    notice,
    dismissSummary: () => setSummary(null),
    dismissNotice: () => setNotice(null),
    importFiles,
    importFolder,
    importForReading,
    cancelImport,
    relocate,
    setMissing,
    markOpened,
    updatePosition,
    removeBook,
    revealFile,
    moveOnShelf,
  };
}
