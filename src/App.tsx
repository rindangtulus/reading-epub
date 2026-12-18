import { useCallback, useState } from "react";
import { AppNav, type AppPage } from "./AppNav";
import { LibraryPage } from "./features/library/LibraryPage";
import { ReaderPage } from "./features/reader/ReaderPage";
import { SettingsPage } from "./features/settings/SettingsPage";
import { VocabPage } from "./features/vocab/VocabPage";
import { pickEpubPath } from "./lib/openEpubFile";
import { useGlobalShortcuts } from "./lib/useGlobalShortcuts";

export default function App() {
  const [page, setPage] = useState<AppPage>("library");
  /** Absolute path of the book open in the Reader, or null when the Reader is closed. */
  const [readerPath, setReaderPath] = useState<string | null>(null);

  const importBook = useCallback(async () => {
    try {
      const path = await pickEpubPath();
      if (path) setReaderPath(path);
    } catch (err) {
      console.error("Open dialog failed", err);
    }
  }, []);

  useGlobalShortcuts({ onImport: importBook });

  const readerOpen = readerPath != null;

  return (
    <>
      {/* App shell stays mounted under the Reader so page state survives reading. */}
      <div className="flex h-full bg-app text-ink" inert={readerOpen}>
        <AppNav current={page} onNavigate={setPage} />
        <main className="min-w-0 flex-1">
          {page === "library" && <LibraryPage onImport={importBook} />}
          {page === "vocab" && <VocabPage />}
          {page === "settings" && <SettingsPage />}
        </main>
      </div>

      {readerOpen && (
        <div className="fixed inset-0 z-10 bg-app" role="dialog" aria-modal="true" aria-label="Reader">
          <ReaderPage
            key={readerPath}
            bookPath={readerPath}
            onBack={() => {
              setReaderPath(null);
              setPage("library");
            }}
          />
        </div>
      )}
    </>
  );
}
