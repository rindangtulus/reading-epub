import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveReadingPosition, type BookSummary, type SavedPosition } from "../library/booksRepo";
import { formatProgress } from "../library/listing";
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
import { TocList } from "./TocList";
import { BookmarkList } from "./BookmarkList";
import { isSidebarTab, ReaderSidebar, SIDEBAR_ID, type SidebarTab } from "./ReaderSidebar";
import { SIDEBAR_BUTTON_ID } from "./ReaderToolbar";
import { useBookmarks } from "./useBookmarks";
import { bookmarkNotice } from "./bookmarks";
import { ExternalLinkToast, type BlockedLink } from "./ExternalLinkToast";
import { useBookSearch } from "./useBookSearch";
import { SearchPanel } from "./SearchPanel";
import { useBookMarkers } from "./useBookMarkers";
import { ProgressBar } from "./ProgressBar";
import { HighlightList } from "../highlights/HighlightList";
import { ExportStatus, useHighlightExport } from "../highlights/useHighlightExport";
import {
  claimUnsavedPosition,
  openingPosition,
  openPositionSaver,
  positionFromRelocate,
  type PositionSaver,
  type ReadingPosition,
} from "./readingPosition";
import { charsLeft, charsRead, FOLIATE_LOC_CHARS, stepFinish, type FinishState } from "./readingProgress";
import { formatEstimate, secondsLeft } from "../stats/stats";
import { useBookReading } from "../stats/useBookReading";
import type { RelocateDetail } from "foliate-js/view.js";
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
import { countWords } from "../highlights/popupPlacement";
import { SAVE_WORD_MAX_WORDS } from "../highlights/SelectionPopup";
import { useVocab, type SaveOutcome, type WordTarget } from "../vocab/useVocab";
import { useMeaningOnSelect, useVocabUnderline } from "../vocab/vocabSettings";
import { MeaningPanel } from "../vocab/MeaningPanel";
import { useWordCard } from "../vocab/useWordCard";
import { WordCard } from "../vocab/WordCard";
import { bookLang, normalizeWord } from "../vocab/words";
import { useReadingSession } from "./useReadingSession";

interface ReaderPageProps {
  /** Library record; `file_path` is the single source the reader opens from. */
  record: BookSummary;
  /** "Mulai dari awal" / "Baca lagi": open at the start; the saved position is replaced. */
  fromStart: boolean;
  /** Opened from Detail Buku's summary: the sidebar starts open on this tab. */
  initialTab?: SidebarTab;
  /**
   * Opened at a place from outside the reading (a word's context in Vocab): shown there, but the
   * saved position stays until the reader turns a page from it (CLAUDE.md "Navigasi aplikasi").
   */
  at?: string;
  /** The page the back button returns to ("Library" / "Vocab"). */
  backLabel: string;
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

/** Notices after "Simpan kata" (CLAUDE.md "Vocab"). */
const SAVE_WORD_NOTICES: Readonly<Record<SaveOutcome, string>> = {
  "word-added": "Kata disimpan",
  "context-added": "Konteks ditambahkan",
  "already-saved": "Kata ini sudah tersimpan di sini",
  "no-word": "Tidak ada kata untuk disimpan",
};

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
  initialTab,
  at,
  backLabel,
  onBack,
  onPositionSaved,
  onOpened,
  onFileStatus,
  onRelocate,
}: ReaderPageProps) {
  const reader = useFoliateView();
  const { book, location, status, openFile, goLeft, goRight, goTo, setStyles, setLayout, setCursorHidden, getView } = reader;
  const bookPath = record.file_path;

  const [readError, setReadError] = useState<string | null>(null);
  const [fileMissing, setFileMissing] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { settings, update } = useReadingSettings();

  // Full screen (CLAUDE.md "Mode Layar Penuh"); leaving the Reader leaves full screen too.
  const { fullscreen, setFullscreen, toggleFullscreen } = useWindowFullscreen({ exitOnUnmount: true });
  // The sidebar (table of contents, highlights, bookmarks) closes in full screen (an open panel
  // keeps the bars shown) and comes back as it was afterwards.
  const [fullscreenSeen, setFullscreenSeen] = useState(fullscreen);
  const [sidebarBeforeFullscreen, setSidebarBeforeFullscreen] = useState<boolean | null>(null);
  if (fullscreen !== fullscreenSeen) {
    setFullscreenSeen(fullscreen);
    if (fullscreen) {
      setSidebarBeforeFullscreen(sidebarOpen);
      setSidebarOpen(false);
    } else if (sidebarBeforeFullscreen !== null) {
      setSidebarOpen(sidebarBeforeFullscreen);
      setSidebarBeforeFullscreen(null);
    }
  }
  const sidebarShown = book != null && sidebarOpen;
  const [sidebarTab, setSidebarTab] = useSetting<SidebarTab>("reader.sidebarTab", "toc", isSidebarTab);
  useEffect(() => {
    if (initialTab) setSidebarTab(initialTab);
    // Once, as the book opens; the sidebar starts open.
  }, []);
  // Bumped when the sidebar is opened from the keyboard: its selected tab takes the focus.
  const [sidebarFocus, setSidebarFocus] = useState(0);
  useEffect(() => {
    if (!sidebarShown) setSidebarFocus(0);
  }, [sidebarShown]);
  /** Closes the sidebar; with the focus in it, the focus goes to the sidebar button. */
  const closeSidebar = () => {
    const hadFocus = !!document.activeElement?.closest(`#${SIDEBAR_ID}`);
    setSidebarOpen(false);
    if (hadFocus) requestAnimationFrame(() => document.getElementById(SIDEBAR_BUTTON_ID)?.focus());
  };
  const toggleSidebarFromKeyboard = () => {
    if (sidebarShown) closeSidebar();
    else if (book) {
      setSidebarOpen(true);
      setSidebarFocus((n) => n + 1);
    }
  };

  // Bookmarks (Fase 4c): the page on screen marked or not, and a short notice when that changes
  // (in full screen the ribbon in the toolbar is hidden).
  const { bookmarks, onPage: bookmarksHere, toggle: toggleBookmarkHere, remove: removeBookmark } = useBookmarks(
    record.id,
    location,
    getView,
  );
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 1800);
    return () => clearTimeout(t);
  }, [notice]);
  const say = (text: string) => setNotice({ id: Date.now(), text });
  const toggleBookmark = async () => {
    try {
      const result = await toggleBookmarkHere();
      if (result) say(bookmarkNotice(result));
    } catch (err) {
      console.error(err);
      say("Bookmark gagal disimpan. Coba lagi.");
    }
  };

  // Highlights (CLAUDE.md "Highlight & Catatan"): the popup over selected text, and the saved
  // highlights drawn on the pages.
  const { selection, dismiss: dismissSelection } = useTextSelection(reader);
  // The note of a highlight, in a box next to it.
  const { open: openNote, openNote: showNote, close: closeNote } = useNoteBox(reader);
  const { highlights, addHighlight, recolorHighlight, removeHighlight, setNote, redrawAt } = useHighlights(
    reader,
    record.id,
    settings.theme,
    // A click on a note icon in the page margin.
    (h) => showNote(h.id, h.cfi_range),
  );
  const noteRow = openNote ? highlights.find((h) => h.id === openNote.id) : undefined;
  const ready = status === "ready";

  // Search in the book (Fase 4d): the "Cari" tab. The hit gone to is marked on the page until
  // the search is emptied or the sidebar closes.
  const search = useBookSearch(reader, ready, settings.theme, location, redrawAt);

  // A link out of the book was clicked: it stays closed; a toast shows the URL to copy.
  const [blockedLink, setBlockedLink] = useState<BlockedLink | null>(null);
  const closeBlockedLink = useCallback(() => setBlockedLink(null), []);
  useEffect(() => {
    const onExternal = (e: Event) => {
      const href = (e as CustomEvent<{ href_?: unknown }>).detail?.href_;
      if (typeof href === "string") setBlockedLink({ id: Date.now(), href });
    };
    reader.events.addEventListener("external-link", onExternal);
    return () => reader.events.removeEventListener("external-link", onExternal);
  }, [reader.events]);
  const { clearMark: clearSearchMark } = search;
  useEffect(() => {
    if (!sidebarShown) clearSearchMark();
  }, [sidebarShown, clearSearchMark]);
  // Ctrl/Cmd + F: the search box takes the focus (once, when the tab is shown).
  const [searchFocus, setSearchFocus] = useState(false);
  const onSearchFocused = useCallback(() => setSearchFocus(false), []);
  const openSearch = () => {
    if (!book) return;
    setSidebarTab("search");
    setSidebarOpen(true);
    setSearchFocus(true);
  };
  /** F3 / Shift+F3: the next / previous hit, with the "Cari" tab shown (it holds the mark). */
  const stepSearch = (dir: 1 | -1) => {
    if (!book) return;
    if (!search.hits.length) {
      openSearch();
      return;
    }
    setSidebarTab("search");
    setSidebarOpen(true);
    search.step(dir);
  };

  // "Ekspor" in the Highlight tab: the book's highlights as Markdown.
  const highlightExport = useHighlightExport();

  // Places of chapters, highlights and bookmarks on the footer's progress bar.
  const markers = useBookMarkers(getView, ready, highlights, bookmarks);
  const canHighlight = book?.rendition?.layout !== "pre-paginated";
  // A highlight clicked on the page: the same popup, with its color marked and "Hapus".
  const { active: activeHighlight, close: closeActiveHighlight } = useActiveHighlight(reader, highlights);
  const activeRow = activeHighlight ? highlights.find((h) => h.id === activeHighlight.id) : undefined;
  // Vocab (Fase 5a): saved words of the book's language, underlined on the pages; a click on one
  // opens its card.
  const lang = book ? bookLang(book.metadata?.language ?? record.language) : null;
  const [underlineWords] = useVocabUnderline();
  const { card: wordCard, open: openWordCard, close: closeWordCard } = useWordCard(reader);
  const vocab = useVocab(reader, record.id, lang, settings.theme, underlineWords, openWordCard);
  const cardWord = wordCard ? vocab.words.find((w) => w.id === wordCard.vocabId) : undefined;
  // ARTI in the popup of 1–4 selected words or of a clicked highlight that short (setting, on by
  // default): its meaning, without saving it first.
  const [meaningOnSelect] = useMeaningOnSelect();
  const meaningFor = (text: string) => {
    if (!meaningOnSelect || !lang || countWords(text) > SAVE_WORD_MAX_WORDS) return undefined;
    const word = normalizeWord(text, lang);
    if (!word) return undefined;
    return <MeaningPanel text={text} lang={lang} saved={vocab.words.find((w) => w.word === word)} />;
  };
  // Selecting text (e.g. a double click inside a highlight) takes over from a clicked highlight
  // or word.
  useEffect(() => {
    if (!selection) return;
    closeActiveHighlight();
    closeWordCard();
  }, [selection, closeActiveHighlight, closeWordCard]);
  const [lastColor, setLastColor] = useSetting<HighlightColor>(
    "highlight.lastColor",
    DEFAULT_HIGHLIGHT_COLOR,
    isHighlightColor,
  );
  const [popupError, setPopupError] = useState<{ id: number; message: string } | null>(null);
  /** Goes to a highlight (from the sidebar), then opens its note box next to it. */
  const openNoteOf = async (h: { id: number; cfi_range: string }) => {
    const view = getView();
    if (!view) return;
    await view.goTo(h.cfi_range);
    // The page is laid out after the jump: try again for a moment until the text is on screen.
    for (let i = 0; i < 10 && !showNote(h.id, h.cfi_range); i++) await new Promise((r) => setTimeout(r, 100));
  };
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
  /**
   * "Simpan kata" / V: saves the text as a Vocab word with the place it was found, then says
   * what happened. `errorId` is the popup's (see popupError), `done` closes it.
   */
  const saveWord = async (target: WordTarget, errorId: number, done: () => void) => {
    if (countWords(target.text) > SAVE_WORD_MAX_WORDS) {
      say(`Simpan kata hanya untuk 1–${SAVE_WORD_MAX_WORDS} kata`);
      return;
    }
    try {
      const outcome = await vocab.saveWord(target, location?.tocItem?.label ?? null);
      say(SAVE_WORD_NOTICES[outcome]);
      if (outcome !== "no-word") done();
    } catch (err) {
      console.error(err);
      setPopupError({ id: errorId, message: "Kata gagal disimpan. Coba lagi." });
    }
  };
  const saveSelectedWord = () => {
    if (selection) void saveWord(selection, selection.id, dismissSelection);
  };
  const saveHighlightWord = () => {
    const view = getView();
    if (!activeHighlight || !activeRow || !view) return;
    let index: number;
    try {
      index = view.resolveCFI(activeRow.cfi_range).index;
    } catch {
      return;
    }
    const target = { index, range: activeHighlight.range, text: activeRow.text, cfi: activeRow.cfi_range };
    void saveWord(target, -activeRow.id, closeActiveHighlight);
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
  const { chromeVisible, cursorHidden } = useAutoHideChrome(fullscreen, settingsOpen || sidebarShown);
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

  // Where to open, as it was when the Reader opened (later saves don't move the book). When the
  // last position of this book couldn't be saved, it opens there instead (see claimUnsaved).
  const startCfi = useRef(at ?? (fromStart ? null : record.last_cfi));
  // Opened at a context: "peeking" until the reader turns a page (nothing is saved till then).
  const [peeking, setPeeking] = useState(!!at);
  const peekingRef = useRef(!!at);
  const savedAtOpen = useRef({ cfi: record.last_cfi, progress: record.progress });

  // Saves the reading position: debounced while reading, flushed when the Reader closes
  // (back to the Library, another book via Ctrl+O, unmount) and before the app closes.
  const saverRef = useRef<PositionSaver | null>(null);
  const bookId = record.id;
  const initiallyFinished = useRef(record.progress >= 1);
  // Finishes for the statistics (book_finishes): the first one, and re-reads (stepFinish). The
  // state moves with every relocate; new finishes wait here for the next position write.
  const finishState = useRef<FinishState>({
    finishedBefore: record.finished_at != null,
    rereadChars: record.reread_chars,
  });
  const pendingFinishes = useRef<string[]>([]);
  useEffect(() => {
    // finished_at marks the moment the end is reached, not every later visit to the last page.
    let atEndSaved = initiallyFinished.current;
    const book = openPositionSaver(bookId, async (position) => {
      const finishes = pendingFinishes.current.splice(0);
      const saved: SavedPosition = {
        cfi: position.cfi,
        progress: position.progress,
        finishedAt: position.finished && !atEndSaved ? new Date().toISOString() : null,
        rereadChars: finishState.current.rereadChars,
        finishes,
      };
      try {
        await saveReadingPosition(bookId, saved);
      } catch (err) {
        pendingFinishes.current.unshift(...finishes);
        throw err;
      }
      atEndSaved = position.finished;
      callbacks.current.onPositionSaved(saved);
    });
    saverRef.current = book.saver;
    return () => {
      saverRef.current = null;
      // A position that can't be saved yet keeps being retried after the Reader closes.
      void book.close();
    };
  }, [bookId]);

  // A position the previous Reader of this book couldn't save (claimed once, also when the
  // effect below runs twice): tried again first; still unsaved, the book opens there.
  const claimed = useRef<Promise<ReadingPosition | null> | null>(null);

  // Read the file from its path, then hand it to foliate-js.
  useEffect(() => {
    let cancelled = false;
    setReadError(null);
    setFileMissing(false);
    (async () => {
      try {
        const unsaved = await (claimed.current ??= claimUnsavedPosition(bookId));
        if (unsaved) {
          const opening = openingPosition({ at, fromStart, saved: savedAtOpen.current, unsaved });
          startCfi.current = opening.startCfi;
          savedAtOpen.current = opening.readingAt;
          if (opening.resave) saverRef.current?.push(opening.resave);
        }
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
  }, [bookPath, openFile, bookId, at, fromStart]);

  // "Last read" moves when the book is read, not when it is only looked into at a context.
  useEffect(() => {
    if (status === "ready" && !peekingRef.current) callbacks.current.onOpened();
  }, [status]);

  // Reading sessions (active time only); a peek into a context isn't reading yet.
  const noteReading = useReadingSession(bookId, status === "ready" && !peeking);

  // Where the reader is in the book, in bytes (statistics: how much a page turn read).
  const bookChars = useCallback(
    (detail: RelocateDetail) =>
      record.length_estimate && record.length_estimate > 0
        ? record.length_estimate
        : (detail.location?.total ?? 0) * FOLIATE_LOC_CHARS,
    [record.length_estimate],
  );
  const lastChars = useRef<number | null>(null);

  // Every page turn (relocate event) queues its position; the saver writes the latest one.
  // While peeking, only a page turned or a jump made by the reader ends it; a new layout
  // (window size, font) doesn't.
  useEffect(() => {
    if (status !== "ready" || !location) return;
    // A chapter that couldn't be cleaned shows an error page: not a place to save.
    if (location.sectionError) return;
    const total = bookChars(location);
    const here = (Number.isFinite(location.fraction) ? location.fraction : 0) * total;
    const read = charsRead(lastChars.current, here, location.reason);
    lastChars.current = here;
    if (peekingRef.current) {
      const reason = location.reason;
      const moved = reason === "page" || reason === "scroll" || reason === "snap" || reason === "navigation";
      if (location.opening || !moved) return;
      peekingRef.current = false;
      setPeeking(false);
      callbacks.current.onOpened();
    }
    const next = positionFromRelocate(location, location.atEnd);
    if (next) {
      const step = stepFinish(finishState.current, {
        progress: next.progress,
        finished: next.finished,
        readChars: read,
        bookChars: total,
      });
      finishState.current = step.state;
      if (step.finishedNow) pendingFinishes.current.push(new Date().toISOString());
      saverRef.current?.push(next);
    }
    const reason = location.reason;
    if (reason === "page" || reason === "scroll" || reason === "snap" || reason === "navigation") noteReading(read);
  }, [status, location, noteReading, bookChars]);
  const position = location ? positionFromRelocate(location, location.atEnd) : null;

  // Footer: reading time left in the chapter or the book (setting, default off); hidden while
  // there is too little reading to know the speed, and once the book is finished.
  const { speed } = useBookReading(bookId);
  const timeLeft =
    settings.timeLeft && speed && ready && location && position && !position.finished
      ? formatEstimate(
          secondsLeft(
            charsLeft(
              settings.timeLeftScope,
              location.fraction,
              bookChars(location),
              markers.chapters.map((c) => c.fraction),
              location.time?.section,
            ),
            speed,
          ),
        ) + (settings.timeLeftScope === "chapter" ? " lagi di bab" : " lagi di buku")
      : null;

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
    onToggleSidebar: toggleSidebarFromKeyboard,
    onToggleBookmark: () => void toggleBookmark(),
    onFind: () => {
      // Selected text (a word or a short phrase) becomes the query.
      const picked = selection?.text.trim();
      if (picked && picked.length <= 100) {
        search.setQuery(picked);
        dismissSelection();
      }
      openSearch();
    },
    onFindStep: stepSearch,
    onHighlight: () => void highlightSelection(lastColor),
    onSaveWord: () => {
      if (selection) saveSelectedWord();
      else if (activeHighlight) saveHighlightWord();
    },
    onHighlightNote: () => {
      if (selection) void highlightSelection(lastColor, true);
      else if (activeRow) {
        closeActiveHighlight();
        showNote(activeRow.id, activeRow.cfi_range);
      }
    },
    // Esc, one step per press: note box (it also takes Esc itself while typing) → word card
    // (likewise) → popup of the selection or of a clicked highlight → open panel (the "Aa"
    // dialog closes itself) → full screen.
    onEscape: () => {
      if (openNote) closeNote();
      else if (wordCard) closeWordCard();
      else if (selection) dismissSelection();
      else if (activeHighlight) closeActiveHighlight();
      else if (!fullscreen) return;
      else if (sidebarShown) setSidebarOpen(false);
      else setFullscreen(false);
    },
  });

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
        sidebarOpen={sidebarOpen}
        bookAvailable={book != null}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        bookmarked={bookmarksHere.length > 0}
        onToggleBookmark={() => void toggleBookmark()}
        onBack={onBack}
        backLabel={backLabel}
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
          onSaveWord={saveSelectedWord}
          onCopy={() => copyText(selection.id, selection.text, dismissSelection)}
          meaning={meaningFor(selection.text)}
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
          onSaveWord={saveHighlightWord}
          onCopy={() => copyText(-activeRow.id, activeRow.text, closeActiveHighlight)}
          onDelete={() => void editHighlight(() => removeHighlight(activeRow), "Highlight gagal dihapus. Coba lagi.")}
          meaning={meaningFor(activeRow.text)}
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

      {wordCard && cardWord && (
        <WordCard
          key={cardWord.id}
          anchor={wordCard.anchor}
          word={cardWord}
          onStatus={(status) => vocab.setStatus(cardWord.id, status)}
          onSaveNote={(note) => vocab.setNote(cardWord.id, note)}
          onDelete={async () => {
            await vocab.removeWord(cardWord.id);
            closeWordCard();
            say("Kata dihapus");
          }}
          onClose={closeWordCard}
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
        {sidebarShown && (
          // In full screen the bars lie over the page: keep the list clear of them.
          <div className={`flex min-h-0 ${fullscreen ? "pt-12 pb-8" : ""}`}>
            <ReaderSidebar
              tab={sidebarTab}
              onTab={setSidebarTab}
              counts={{ highlights: highlights.length, bookmarks: bookmarks.length }}
              onClose={closeSidebar}
              focusRequest={sidebarFocus}
            >
              {sidebarTab === "toc" ? (
                <TocList toc={toc} activeItem={location?.tocItem} onNavigate={goTo} />
              ) : sidebarTab === "highlights" ? (
                <HighlightList
                  highlights={highlights}
                  theme={settings.theme}
                  onGo={(h) => goTo(h.cfi_range)}
                  onOpenNote={(h) => void openNoteOf(h)}
                  onDelete={removeHighlight}
                  onExport={() => void highlightExport.run({ title, author: author || null }, highlights)}
                  exportBusy={highlightExport.busy}
                  exportStatus={<ExportStatus state={highlightExport.state} />}
                />
              ) : sidebarTab === "search" ? (
                <SearchPanel
                  query={search.query}
                  onQuery={search.setQuery}
                  hits={search.hits}
                  status={search.status}
                  progress={search.progress}
                  current={search.current}
                  onGo={search.go}
                  onStep={search.step}
                  onStop={search.stop}
                  focusInput={searchFocus}
                  onInputFocused={onSearchFocused}
                />
              ) : (
                <BookmarkList
                  bookmarks={bookmarks}
                  onPage={bookmarksHere}
                  onGo={(b) => goTo(b.cfi)}
                  onDelete={removeBookmark}
                />
              )}
            </ReaderSidebar>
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
                  <p className="max-w-md text-body text-error" role="alert">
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
                      Kembali ke {backLabel}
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
        <span className="max-w-[30%] min-w-0 shrink-0 truncate">{ready ? (location?.tocItem?.label ?? "") : ""}</span>
        <ProgressBar
          fraction={ready && position ? position.progress : null}
          chapters={markers.chapters}
          highlights={markers.highlightMarks}
          bookmarks={markers.bookmarkMarks}
          showChapters={settings.chapterMarkers}
          showHighlights={settings.highlightMarkers}
          theme={settings.theme}
          onSeek={(f) => void getView()?.goToFraction(f)}
        />
        <span className="flex shrink-0 items-center gap-2 tabular-nums">
          {timeLeft && (
            <span
              title={
                speed?.source === "all"
                  ? "Perkiraan sisa waktu baca, dari kecepatan bacamu di semua buku"
                  : "Perkiraan sisa waktu baca, dari kecepatan bacamu di buku ini"
              }
            >
              {timeLeft}
              <span aria-hidden="true"> ·</span>
            </span>
          )}
          <span title="Progres buku">{ready && position ? formatProgress(position.progress) : ""}</span>
        </span>
      </footer>

      {/* Opened at a context: back to where the reading was (the saved position is untouched). */}
      {peeking && ready && savedAtOpen.current.cfi && (
        <div className={`absolute left-1/2 z-30 -translate-x-1/2 ${fullscreen ? "top-3" : "top-16"}`}>
          <button
            type="button"
            onClick={() => {
              const cfi = savedAtOpen.current.cfi;
              if (cfi) reader.goTo(cfi);
            }}
            className="flex items-center gap-1.5 rounded-full border border-line bg-panel px-3 py-1.5 text-caption font-medium text-ink shadow-md hover:bg-app focus-visible:outline-2 focus-visible:outline-accent"
          >
            <IconArrowLeft width={14} height={14} />
            Kembali ke posisi bacaan ({formatProgress(savedAtOpen.current.progress)})
          </button>
        </div>
      )}

      {/* Bookmark notices: shown for a moment, and read out by screen readers. They sit in the
          page's bottom margin (above the footer; in full screen, at the bottom of the screen). */}
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 ${fullscreen ? "bottom-2" : "bottom-10"}`}
      >
        {notice && (
          <span key={notice.id} className="block rounded-full bg-ink px-3 py-1.5 text-caption text-app shadow-lg">
            {notice.text}
          </span>
        )}
      </div>

      {blockedLink && (
        <div className={`pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 ${fullscreen ? "bottom-8" : "bottom-16"}`}>
          <ExternalLinkToast key={blockedLink.id} link={blockedLink} onClose={closeBlockedLink} />
        </div>
      )}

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
