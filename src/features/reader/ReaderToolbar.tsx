import { IconOpen, IconToc } from "./icons";

interface ReaderToolbarProps {
  title: string;
  author: string;
  tocOpen: boolean;
  tocAvailable: boolean;
  onToggleToc(): void;
  onOpen(): void;
}

const iconButton =
  "inline-flex h-9 w-9 items-center justify-center rounded-md text-ink/80 transition-colors " +
  "hover:bg-panel hover:text-ink focus-visible:outline-2 focus-visible:outline-accent " +
  "disabled:pointer-events-none disabled:opacity-40";

export function ReaderToolbar({
  title,
  author,
  tocOpen,
  tocAvailable,
  onToggleToc,
  onOpen,
}: ReaderToolbarProps) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-line px-2">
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
      <button
        type="button"
        className={iconButton}
        onClick={onOpen}
        aria-label="Buka file EPUB"
        title="Buka file EPUB (Ctrl+O)"
      >
        <IconOpen />
      </button>

      <div className="min-w-0 flex-1 px-2 text-center leading-tight">
        <div className="truncate text-sm font-medium">{title}</div>
        {author && <div className="truncate text-xs text-muted">{author}</div>}
      </div>

      {/* Keeps the title centered against the two buttons on the left. */}
      <div className="w-[76px] shrink-0" aria-hidden />
    </header>
  );
}
