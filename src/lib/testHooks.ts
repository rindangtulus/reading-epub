import { invoke } from "@tauri-apps/api/core";

/**
 * Hooks for automated tests, installed only under `npm run tauri:test` (VITE_TEST_HOOKS=1, with
 * the Rust cargo feature `test-hooks`). Normal builds leave this module out entirely.
 *
 * From the test page: `await window.__readingEpubTest.importPaths(["C:\\...\\folder", ...])`
 * imports like the import dialogs do, without driving a native dialog.
 */
export interface TestHooks {
  /** Folders (recursively) and .epub files; resolves with what each import did. */
  importPaths(paths: string[]): Promise<Array<{ kind: string; title?: string; path?: string }>>;
}

interface ImportTarget {
  path: string;
  isDir: boolean;
}

type ImportOutcome = { kind: string; book?: { title: string; file_path: string } };

export function installTestHooks(
  runImport: (collect: (signal: AbortSignal) => Promise<string[]>) => Promise<ImportOutcome[]>,
  findEpubFiles: (root: string, signal: AbortSignal) => Promise<string[]>,
): () => void {
  const hooks: TestHooks = {
    async importPaths(paths) {
      // Grants the paths to the fs scope (test profile only), as a dialog pick would.
      const targets = await invoke<ImportTarget[]>("test_import_paths", { paths });
      const outcomes = await runImport(async (signal) => {
        const files: string[] = [];
        for (const t of targets) files.push(...(t.isDir ? await findEpubFiles(t.path, signal) : [t.path]));
        return files;
      });
      return outcomes.map((o) => ({ kind: o.kind, title: o.book?.title, path: o.book?.file_path }));
    },
  };
  const w = window as unknown as { __readingEpubTest?: TestHooks };
  w.__readingEpubTest = hooks;
  return () => {
    if (w.__readingEpubTest === hooks) delete w.__readingEpubTest;
  };
}
