import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { IconClose } from "../../lib/icons";
import { OptionGrid, type GridOption } from "../../lib/OptionGrid";
import { SectionTitle } from "../../lib/PageHeader";
import { SegmentedControl } from "../../lib/SegmentedControl";
import { useReadingSettings } from "../settings/reading/ReadingSettingsContext";
import { PUBLISHER_FONT, READER_FONTS, type FontChoice } from "../settings/reading/readerFonts";
import { THEME_IDS, THEMES, type ThemeId } from "../settings/reading/themes";

interface ReadingSettingsPanelProps {
  /** Fixed-layout books (comics, picture books) have no text styles to change. */
  fixedLayout: boolean;
  onClose(): void;
}

const THEME_OPTIONS = THEME_IDS.map((id) => ({
  value: id,
  label: THEMES[id].label,
  icon: (
    <span
      aria-hidden
      className="inline-flex h-5 w-5 items-center justify-center rounded-full border text-[11px] leading-none font-semibold"
      style={{ background: THEMES[id].bg, color: THEMES[id].text, borderColor: THEMES[id].border }}
    >
      A
    </span>
  ),
}));

const FONT_OPTIONS: ReadonlyArray<GridOption<FontChoice>> = [
  { value: PUBLISHER_FONT, label: "Bawaan buku", wide: true },
  ...READER_FONTS.map((f) => ({ value: f.id, label: f.label, style: { fontFamily: f.stack } })),
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <SectionTitle>{title}</SectionTitle>
      {children}
    </section>
  );
}

/**
 * The "Aa" panel (CLAUDE.md "Panel Pengaturan Baca"): a sidebar on the right, above the page so
 * the book keeps its layout. Changes apply at once (live preview). Esc or a click outside closes
 * it, and focus returns to the "Aa" button.
 */
export function ReadingSettingsPanel({ fixedLayout, onClose }: ReadingSettingsPanelProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { settings, update, reset } = useReadingSettings();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const returnFocus = document.activeElement as HTMLElement | null;
    dialog.showModal();
    // Start at the panel itself (not on the close button): Tab reaches the theme choice first.
    dialog.focus();
    return () => {
      dialog.close();
      if (returnFocus?.isConnected) returnFocus.focus();
    };
  }, []);

  // The transparent backdrop covers the rest of the window: a click there lands on <dialog>.
  const onClick = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target !== e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      aria-labelledby="reading-settings-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={onClick}
      className={
        "fixed top-12 right-0 bottom-0 left-auto m-0 h-auto max-h-none w-[300px] max-w-full " +
        "border-l border-line bg-app p-0 text-ink shadow-xl outline-none backdrop:bg-transparent"
      }
    >
      <div className="flex h-full flex-col">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-line pr-2 pl-4">
          <h2 id="reading-settings-title" className="text-heading">
            Tampilan baca
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-panel hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            aria-label="Tutup pengaturan baca"
            title="Tutup (Esc)"
          >
            <IconClose width={18} height={18} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">
          <Section title="Tema">
            <SegmentedControl<ThemeId>
              label="Tema"
              options={THEME_OPTIONS}
              value={settings.theme}
              onChange={(theme) => update({ theme })}
              fullWidth
            />
          </Section>

          <Section title="Font">
            {fixedLayout && (
              <p className="text-caption text-muted">
                Buku ini bertata letak tetap (mis. komik atau buku bergambar), jadi font tidak bisa diubah.
              </p>
            )}
            <OptionGrid<FontChoice>
              label="Font"
              options={FONT_OPTIONS}
              value={settings.font}
              onChange={(font) => update({ font })}
              disabled={fixedLayout}
            />
          </Section>
        </div>

        <footer className="shrink-0 border-t border-line p-4">
          <button
            type="button"
            onClick={reset}
            className="w-full rounded-md border border-line px-3 py-2 text-body font-medium hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
          >
            Reset ke default
          </button>
        </footer>
      </div>
    </dialog>
  );
}
