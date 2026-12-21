import { IconArrowLeft, IconBookmark, IconFullscreen, IconFullscreenExit, IconToc } from "../../lib/icons";
import { isMacPlatform } from "./shortcutGuide";
import { CHROME_ATTR } from "./useAutoHideChrome";

interface ReaderToolbarProps {
  /** Where the back button goes: "Library" or "Vocab" (the page the Reader was opened from). */
  backLabel: string;
  title: string;
  author: string;
  /** Full path of the EPUB on disk, shown as a tooltip on the title. */
  bookPath: string;
  sidebarOpen: boolean;
  /** False until the book is open. */
  bookAvailable: boolean;
  onToggleSidebar(): void;
  /** The page on screen has a bookmark: the ribbon is filled. */
  bookmarked: boolean;
  onToggleBookmark(): void;
  onBack(): void;
  settingsOpen: boolean;
  onOpenSettings(): void;
  fullscreen: boolean;
  onToggleFullscreen(): void;
  /** Full screen: laid over the book and faded out while idle. */
  overlay: boolean;
  hidden: boolean;
}

/** The sidebar button: it gets the focus back when the sidebar closes from the keyboard. */
export const SIDEBAR_BUTTON_ID = "reader-sidebar-button";

const iconButton =
  "inline-flex h-9 w-9 items-center justify-center rounded-md text-ink/80 transition-colors " +
  "hover:bg-panel hover:text-ink focus-visible:outline-2 focus-visible:outline-accent " +
  "disabled:pointer-events-none disabled:opacity-40";

export function ReaderToolbar({
  backLabel,
  title,
  author,
  bookPath,
  sidebarOpen,
  bookAvailable,
  onToggleSidebar,
  bookmarked,
  onToggleBookmark,
  onBack,
  settingsOpen,
  onOpenSettings,
  fullscreen,
  onToggleFullscreen,
  overlay,
  hidden,
}: ReaderToolbarProps) {
  return (
    <header
      {...{ [CHROME_ATTR]: "" }}
      className={
        "flex h-12 shrink-0 items-center gap-1 border-b border-line bg-app px-2 " +
        "transition-opacity duration-200 motion-reduce:transition-none " +
        (overlay ? "absolute inset-x-0 top-0 z-20 " : "") +
        (hidden ? "pointer-events-none opacity-0" : "opacity-100")
      }
    >
      <button
        type="button"
        className={iconButton}
        onClick={onBack}
        aria-label={`Kembali ke ${backLabel}`}
        title={`Kembali ke ${backLabel}`}
      >
        <IconArrowLeft />
      </button>
      <button
        type="button"
        id={SIDEBAR_BUTTON_ID}
        className={`${iconButton} ${sidebarOpen && bookAvailable ? "text-accent" : ""}`}
        onClick={onToggleSidebar}
        disabled={!bookAvailable}
        aria-label="Daftar isi, highlight, bookmark, dan cari"
        aria-pressed={sidebarOpen}
        title="Daftar isi, highlight, bookmark, dan cari (S)"
      >
        <IconToc />
      </button>
      {/* Three buttons on each side, so the title stays centered. */}
      <span className="w-9 shrink-0" aria-hidden="true" />

      <div className="min-w-0 flex-1 px-2 text-center leading-tight" title={bookPath}>
        <div className="truncate text-body font-semibold">{title}</div>
        {author && <div className="truncate text-caption text-muted">{author}</div>}
      </div>

      <div className="flex shrink-0 justify-end gap-1">
        <button
          type="button"
          className={`${iconButton} ${bookmarked ? "text-accent" : ""}`}
          onClick={onToggleBookmark}
          disabled={!bookAvailable}
          aria-label="Tandai halaman ini"
          aria-pressed={bookmarked}
          title={`${bookmarked ? "Hapus tanda halaman ini" : "Tandai halaman ini"} (${isMacPlatform() ? "⌘" : "Ctrl"}+B)`}
        >
          <IconBookmark filled={bookmarked} />
        </button>
        <button
          type="button"
          className={iconButton}
          onClick={onToggleFullscreen}
          aria-label={fullscreen ? "Keluar dari layar penuh" : "Layar penuh"}
          aria-pressed={fullscreen}
          title={fullscreen ? "Keluar dari layar penuh (F11 atau Esc)" : "Layar penuh (F11)"}
        >
          {fullscreen ? <IconFullscreenExit /> : <IconFullscreen />}
        </button>
        <button
          type="button"
          className={`${iconButton} text-[15px] font-semibold tracking-tight ${settingsOpen ? "text-accent" : ""}`}
          onClick={onOpenSettings}
          aria-label="Pengaturan baca"
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
          title="Pengaturan baca (Aa)"
        >
          Aa
        </button>
      </div>
    </header>
  );
}
