import { IconArrowLeft, IconToc } from "../../lib/icons";

interface ReaderToolbarProps {
  title: string;
  author: string;
  /** Full path of the EPUB on disk, shown as a tooltip on the title. */
  bookPath: string;
  tocOpen: boolean;
  tocAvailable: boolean;
  onToggleToc(): void;
  onBack(): void;
  settingsOpen: boolean;
  onOpenSettings(): void;
}

const iconButton =
  "inline-flex h-9 w-9 items-center justify-center rounded-md text-ink/80 transition-colors " +
  "hover:bg-panel hover:text-ink focus-visible:outline-2 focus-visible:outline-accent " +
  "disabled:pointer-events-none disabled:opacity-40";

export function ReaderToolbar({
  title,
  author,
  bookPath,
  tocOpen,
  tocAvailable,
  onToggleToc,
  onBack,
  settingsOpen,
  onOpenSettings,
}: ReaderToolbarProps) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-line px-2">
      <button
        type="button"
        className={iconButton}
        onClick={onBack}
        aria-label="Kembali ke Library"
        title="Kembali ke Library"
      >
        <IconArrowLeft />
      </button>
      <button
        type="button"
        className={`${iconButton} ${tocOpen && tocAvailable ? "text-accent" : ""}`}
        onClick={onToggleToc}
        disabled={!tocAvailable}
        aria-label="Daftar isi"
        aria-pressed={tocOpen}
        title="Daftar isi"
      >
        <IconToc />
      </button>

      <div className="min-w-0 flex-1 px-2 text-center leading-tight" title={bookPath}>
        <div className="truncate text-body font-semibold">{title}</div>
        {author && <div className="truncate text-caption text-muted">{author}</div>}
      </div>

      {/* As wide as the two buttons on the left, so the title stays centered. */}
      <div className="flex w-[76px] shrink-0 justify-end">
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
