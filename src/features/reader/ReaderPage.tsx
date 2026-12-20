import { useEffect, useMemo, useRef, useState } from "react";
import { saveReadingPosition, type BookSummary, type SavedPosition } from "../library/booksRepo";
import { formatProgress } from "../library/listing";
import { beforeAppClose } from "../../lib/closeGuard";
import { IconArrowLeft, IconChevronLeft, IconChevronRight } from "../../lib/icons";
import { fileExists, readEpubFile } from "../../lib/openEpubFile";
import { formatAuthors, getBookTitle } from "../../lib/bookMeta";
import { buildReaderCSS } from "../settings/reading/buildReaderCSS";
import { paginatorLayout } from "../settings/reading/paginatorLayout";
import { useReadingSettings } from "../settings/reading/ReadingSettingsContext";
import { DEFAULT_READING_SETTINGS, RANGES } from "../settings/reading/readingSettings";
import { THEME_IDS } from "../settings/reading/themes";
import { stepValue } from "../../lib/stepValue";
import { useElementWidth, useWindowWidth } from "../../lib/useElementSize";
import { useWindowFullscreen } from "../../lib/useWindowFullscreen";
import { READER_FONTS } from "../settings/reading/readerFonts";
import { ReaderToolbar } from "./ReaderToolbar";
import { ReadingSettingsPanel } from "./ReadingSettingsPanel";
import { TocSidebar } from "./TocSidebar";
import { createPositionSaver, positionFromRelocate, type PositionSaver } from "./readingPosition";
import { CHROME_ATTR, useAutoHideChrome } from "./useAutoHideChrome";
import { useFoliateView } from "./useFoliateView";
import { useReaderKeys } from "./useReaderKeys";
import { DEFAULT_HIGHLIGHT_COLOR, isHighlightColor, type HighlightColor } from "../highlights/highlightColors";
import { SelectionPopup } from "../highlights/SelectionPopup";
import { useActiveHighlight } from "../highlights/useActiveHighlight";
import { useHighlights } from "../highlights/useHighlights";
import { NoteBox } from "../highlights/NoteBox";
import { useNoteBox } from "../highlights/useNoteBox";
import { useTextSelection } from "../highlights/useTextSelection";
import { useSetting } from "../../lib/settings";

interface ReaderPageProps {
  /** Library record; `file_path` is the single source the reader opens from. */
  record: BookSummary;
  /** "Mulai dari awal" / "Baca lagi": open at the start; the saved position is replaced. */
  fromStart: boolean;
  onBack(): void;
  /** A position was written to the database (debounced while reading, flushed on close). */
  onPositionSaved(position: SavedPosition): void;
  /** Called once the book is rendered. */
  onOpened(): void;
  /** Reports whether the file could be found, so the Library shows the right status. */
  onFileStatus(isMissing: boolean): void;
  /** "Cari ulang file": the parent lets the user pick the new location and reopens the book. */
  onRelocate(): void;
}

const actionButton =
  "inline-flex items-center gap-2 rounded-md px-4 py-2 text-body font-medium " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const sideButton =
  "flex h-full w-12 shrink-0 items-center justify-center text-muted transition-colors " +
  "hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent " +
  "disabled:pointer-events-none disabled:opacity-0";

export function ReaderPage({
  record,
  fromStart,
  onBack,
  onPositionSaved,
  onOpened,
  onFileStatus,
  onRelocate,
}: ReaderPageProps) {
  const reader = useFoliateView();
  const { book, location, status, openFile, goLeft, goRight, goTo, setStyles, setLayout, setCursorHidden } = reader;
  const bookPath = record.file_path;

  const [readError, setReadError] = useState<string | null>(null);
  const [fileMissing, setFileMissing] = useState(false);
  const [tocOpen, setTocOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { settings, update } = useReadingSettings();

  // Full screen (CLAUDE.md "Mode Layar Penuh"); leaving the Reader leaves full screen too.
  const { fullscreen, setFullscreen, toggleFullscreen } = useWindowFullscreen({ exitOnUnmount: true });
  // The table of contents closes in full screen (an open panel keeps the bars shown) and comes
  // back as it was afterwards.
  const [fullscreenSeen, setFullscreenSeen] = useState(fullscreen);
  const [tocBeforeFullscreen, setTocBeforeFullscreen] = useState<boolean | null>(null);
  if (fullscreen !== fullscreenSeen) {
    setFullscreenSeen(fullscreen);
    if (fullscreen) {
      setTocBeforeFullscreen(tocOpen);
      setTocOpen(false);
    } else if (tocBeforeFullscreen !== null) {
      setTocOpen(tocBeforeFullscreen);
      setTocBeforeFullscreen(null);
    }
  }
  const tocShown = book != null && tocOpen;

  // Highlights (CLAUDE.md "Highlight & Catatan"): the popup over selected text, and the saved
  // highlights drawn on the pages.
  const { selection, dismiss: dismissSelection } = useTextSelection(reader);
  // The note of a highlight, in a box next to it.
  const { open: openNote, openNote: showNote, close: closeNote } = useNoteBox(reader);
  const { highlights, addHighlight, recolorHighlight, removeHighlight, setNote } = useHighlights(
    reader,
    record.id,
    settings.theme,
    // A click on a note icon in the page margin.
    (h) => showNote(h.id, h.cfi_range),
  );
  const noteRow = openNote ? highlights.find((h) => h.id === openNote.id) : undefined;
  const canHighlight = book?.rendition?.layout !== "pre-paginated";
  // A highlight clicked on the page: the same popup, with its color marked and "Hapus".
  const { active: activeHighlight, close: closeActiveHighlight } = useActiveHighlight(reader, highlights);
  const activeRow = activeHighlight ? highlights.find((h) => h.id === activeHighlight.id) : undefined;
  // Selecting text (e.g. a double click inside a highlight) takes over from a clicked highlight.
  useEffect(() => {
    if (selection) closeActiveHighlight();
  }, [selection, closeActiveHighlight]);
  const [lastColor, setLastColor] = useSetting<HighlightColor>(
    "highlight.lastColor",
    DEFAULT_HIGHLIGHT_COLOR,
    isHighlightColor,
  );
  const [popupError, setPopupError] = useState<{ id: number; message: string } | null>(null);
  /** Highlights the selected text; with `withNote` its note box opens (CLAUDE.md: "Catatan"). */
  const highlightSelection = async (color: HighlightColor, withNote = false) => {
    if (!selection || !canHighlight) return;
    try {
      const saved = await addHighlight(selection, color, location?.tocItem?.label ?? null);
      setLastColor(color);
      dismissSelection();
      if (withNote) showNote(saved.id, saved.cfi_range);
    } catch (err) {
      console.error(err);
      setPopupError({ id: selection.id, message: "Highlight gagal disimpan. Coba lagi." });
    }
  };
  const copyText = async (id: number, text: string, done: () => void) => {
    try {
      await navigator.clipboard.writeText(text);
      setTimeout(done, 600);
    } catch (err) {
      console.error(err);
      setPopupError({ id, message: "Teks gagal disalin." });
      throw err;
    }
  };
  // Popup errors of a clicked highlight use negative ids, apart from selection ids.
  const editHighlight = async (action: () => Promise<unknown>, message: string) => {
    if (!activeRow) return;
    try {
      await action();
      closeActiveHighlight();
    } catch (err) {
      console.error(err);
      setPopupError({ id: -activeRow.id, message });
    }
  };
  const { chromeVisible, cursorHidden } = useAutoHideChrome(fullscreen, settingsOpen || tocShown);
  useEffect(() => setCursorHidden(cursorHidden), [cursorHidden, setCursorHidden]);

  // Reading settings → CSS for the book pages, applied live (and to the book about to open).
  // Text settings go into the pages as CSS; margin, columns and mode onto the paginator.
  const readerCSS = useMemo(() => buildReaderCSS(settings, READER_FONTS, document.baseURI), [settings]);
  useEffect(() => setStyles(readerCSS), [readerCSS, setStyles]);
  const windowWidth = useWindowWidth();
  const areaWidth = useElementWidth(reader.containerRef);
  const layout = useMemo(
    () => paginatorLayout(settings, windowWidth, areaWidth),
    [settings, windowWidth, areaWidth],
  );
  const { flow, gap, maxColumnCount, maxInlineSize } = layout;
  useEffect(
    () => setLayout({ flow, gap, maxColumnCount, maxInlineSize, spreadSuppressed: false }),
    [flow, gap, maxColumnCount, maxInlineSize, setLayout],
  );

  // Latest callbacks, without re-running the load effect when the parent re-renders.
  const callbacks = useRef({ onOpened, onFileStatus, onPositionSaved });
  useEffect(() => {
    callbacks.current = { onOpened, onFileStatus, onPositionSaved };
  });

  // Where to open, as it was when the Reader opened (later saves don't move the book).
  const startCfi = useRef(fromStart ? null : record.last_cfi);

  // Saves the reading position: debounced while reading, flushed when the Reader closes
  // (back to the Library, another book via Ctrl+O, unmount) and before the app closes.
  const saverRef = useRef<PositionSaver | null>(null);
  const bookId = record.id;
  const initiallyFinished = useRef(record.progress >= 1);
  useEffect(() => {
    // finished_at marks the moment the end is reached, not every later visit to the last page.
    let atEndSaved = initiallyFinished.current;
    const saver = createPositionSaver(async (position) => {
      const saved: SavedPosition = {
        cfi: position.cfi,
        progress: position.progress,
        finishedAt: position.finished && !atEndSaved ? new Date().toISOString() : null,
      };
      await saveReadingPosition(bookId, saved);
      atEndSaved = position.finished;
      callbacks.current.onPositionSaved(saved);
    });
    saverRef.current = saver;
    const unregister = beforeAppClose(saver.flush);
    return () => {
      unregister();
      saverRef.current = null;
      void saver.flush();
    };
  }, [bookId]);

  // Read the file from its path, then hand it to foliate-js.
  useEffect(() => {
    let cancelled = false;
    setReadError(null);
    setFileMissing(false);
    (async () => {
      try {
        const file = await readEpubFile(bookPath);
        if (cancelled) return;
        callbacks.current.onFileStatus(false);
        const openedAt = await openFile(file, startCfi.current);
        if (startCfi.current && openedAt && openedAt !== "position") {
          console.info(`Saved position not found in this file; opened at the ${openedAt}.`);
        }
      } catch (err) {
        if (cancelled) return;
        console.error(err);
        if (!(await fileExists(bookPath))) {
          if (cancelled) return;
          setFileMissing(true);
          callbacks.current.onFileStatus(true);
        } else {
          setReadError(`File tidak bisa dibaca: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bookPath, openFile]);

  useEffect(() => {
    if (status === "ready") callbacks.current.onOpened();
  }, [status]);

  // Every page turn (relocate event) queues its position; the saver writes the latest one.
  useEffect(() => {
    if (status !== "ready" || !location) return;
    const next = positionFromRelocate(location, location.atEnd);
    if (next) saverRef.current?.push(next);
  }, [status, location]);
  const position = location ? positionFromRelocate(location, location.atEnd) : null;

  useReaderKeys({
    onLeft: goLeft,
    onRight: goRight,
    onFontSize: (step) => {
      if (book?.rendition?.layout === "pre-paginated") return; // fixed layout: no text size
      update({
        fontSize: step === 0 ? DEFAULT_READING_SETTINGS.fontSize : stepValue(settings.fontSize, step, RANGES.fontSize),
      });
    },
    onNextTheme: () => {
      const next = THEME_IDS[(THEME_IDS.indexOf(settings.theme) + 1) % THEME_IDS.length];
      update({ theme: next });
    },
    onToggleFullscreen: toggleFullscreen,
    onHighlight: () => void highlightSelection(lastColor),
    onHighlightNote: () => {
      if (selection) void highlightSelection(lastColor, true);
      else if (activeRow) {
        closeActiveHighlight();
        showNote(activeRow.id, activeRow.cfi_range);
      }
    },
    // Esc, one step per press: note box (it also takes Esc itself while typing) → popup of the
    // selection or of a clicked highlight → open panel (the "Aa" dialog closes itself) → full
    // screen.
    onEscape: () => {
      if (openNote) closeNote();
      else if (selection) dismissSelection();
      else if (activeHighlight) closeActiveHighlight();
      else if (!fullscreen) return;
      else if (tocShown) setTocOpen(false);
      else setFullscreen(false);
    },
  });

  const ready = status === "ready";
  const errorMessage = readError ?? reader.error;
  const toc = book?.toc ?? [];
  const title = record.title || (book ? getBookTitle(book.metadata, record.title) : "");
  const author = record.author ?? (book ? formatAuthors(book.metadata?.author) : "");

  return (
    <div
      className={
        "relative flex h-full flex-col bg-app text-ink " + (cursorHidden ? "cursor-none [&_*]:cursor-none" : "")
      }
    >
      <ReaderToolbar
        title={title}
        author={author}
        bookPath={bookPath}
        tocOpen={tocOpen}
        tocAvailable={book != null}
        onToggleToc={() => setTocOpen((v) => !v)}
        onBack={onBack}
        settingsOpen={settingsOpen}
        onOpenSettings={() => setSettingsOpen(true)}
        fullscreen={fullscreen}
        onToggleFullscreen={toggleFullscreen}
        overlay={fullscreen}
        hidden={!chromeVisible}
      />

      {selection && (
        <SelectionPopup
          key={selection.id}
          anchor={selection.anchor}
          text={selection.text}
          theme={settings.theme}
          markedColor={lastColor}
          canHighlight={canHighlight}
          error={popupError?.id === selection.id ? popupError.message : null}
          onColor={(color) => void highlightSelection(color)}
          onNote={() => void highlightSelection(lastColor, true)}
          onSaveWord={() => {}}
          onCopy={() => copyText(selection.id, selection.text, dismissSelection)}
        />
      )}

      {!selection && activeHighlight && activeRow && (
        <SelectionPopup
          key={`highlight-${activeRow.id}`}
          anchor={activeHighlight.anchor}
          text={activeRow.text}
          theme={settings.theme}
          markedColor={activeRow.color}
          activeColor
          canHighlight
          error={popupError?.id === -activeRow.id ? popupError.message : null}
          onColor={(color) => {
            if (color === activeRow.color) closeActiveHighlight();
            else void editHighlight(() => recolorHighlight(activeRow, color), "Warna gagal diganti. Coba lagi.");
          }}
          onNote={() => {
            closeActiveHighlight();
            showNote(activeRow.id, activeRow.cfi_range);
          }}
          onSaveWord={() => {}}
          onCopy={() => copyText(-activeRow.id, activeRow.text, closeActiveHighlight)}
          onDelete={() => void editHighlight(() => removeHighlight(activeRow), "Highlight gagal dihapus. Coba lagi.")}
        />
      )}

      {openNote && noteRow && (
        <NoteBox
          key={noteRow.id}
          anchor={openNote.anchor}
          quote={noteRow.text}
          initialNote={noteRow.note}
          onSave={(note) => setNote(noteRow, note)}
          onClose={closeNote}
        />
      )}

      {settingsOpen && (
        <ReadingSettingsPanel
          fixedLayout={book?.rendition?.layout === "pre-paginated"}
          spreadSuppressed={layout.spreadSuppressed}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      <div className="flex min-h-0 flex-1">
        {tocShown && (
          // In full screen the bars lie over the page: keep the list clear of them.
          <div className={`flex min-h-0 ${fullscreen ? "pt-12 pb-8" : ""}`}>
            <TocSidebar toc={toc} activeItem={location?.tocItem} onNavigate={goTo} />
          </div>
        )}

        <main className="relative flex min-w-0 flex-1">
          <button
            type="button"
            className={sideButton}
            onClick={goLeft}
            disabled={!ready}
            aria-label="Halaman sebelumnya (panah kiri)"
            title="Halaman sebelumnya"
          >
            <IconChevronLeft width={28} height={28} />
          </button>

          {/* <foliate-view> is created inside this element by useFoliateView. */}
          <div ref={reader.containerRef} className="h-full min-w-0 flex-1" />

          <button
            type="button"
            className={sideButton}
            onClick={goRight}
            disabled={!ready}
            aria-label="Halaman berikutnya (panah kanan)"
            title="Halaman berikutnya"
          >
            <IconChevronRight width={28} height={28} />
          </button>

          {!ready && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-app p-6 text-center">
              {fileMissing || errorMessage ? (
                <>
                  <p className="max-w-md text-body text-red-600" role="alert">
                    {fileMissing
                      ? "File tidak ditemukan. Mungkin sudah dipindah, diganti nama, atau dihapus."
                      : errorMessage}
                  </p>
                  <p className="max-w-md text-caption break-all text-muted">{bookPath}</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {fileMissing && (
                      <button
                        type="button"
                        onClick={onRelocate}
                        className={`${actionButton} bg-accent text-on-accent hover:brightness-95`}
                      >
                        Cari ulang file
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onBack}
                      className={`${actionButton} border border-line hover:bg-panel`}
                    >
                      <IconArrowLeft width={18} height={18} />
                      Kembali ke Library
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-muted" role="status">
                  Membuka buku…
                </p>
              )}
            </div>
          )}
        </main>
      </div>

      <footer
        {...{ [CHROME_ATTR]: "" }}
        className={
          "flex h-8 shrink-0 items-center justify-between gap-4 border-t border-line bg-app px-4 " +
          "text-caption text-muted transition-opacity duration-200 motion-reduce:transition-none " +
          (fullscreen ? "absolute inset-x-0 bottom-0 z-20 " : "") +
          (chromeVisible ? "opacity-100" : "pointer-events-none opacity-0")
        }
      >
        <span className="min-w-0 truncate">{ready ? (location?.tocItem?.label ?? "") : ""}</span>
        <span className="shrink-0 tabular-nums" title="Progres buku">
          {ready && position ? formatProgress(position.progress) : ""}
        </span>
      </footer>

      {/* Full screen, footer hidden: the progress stays in the corner (setting, default on). */}
      {fullscreen && settings.cornerProgress && ready && position && (
        <div
          aria-hidden="true"
          className={
            "pointer-events-none absolute right-4 bottom-2 z-10 text-caption text-muted tabular-nums " +
            "transition-opacity duration-200 motion-reduce:transition-none " +
            (chromeVisible ? "opacity-0" : "opacity-100")
          }
        >
          {formatProgress(position.progress)}
        </div>
      )}
    </div>
  );
}
