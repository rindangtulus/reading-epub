import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { IconClose } from "../../lib/icons";
import { NumberStepper } from "../../lib/NumberStepper";
import { OptionGrid, type GridOption } from "../../lib/OptionGrid";
import { SectionTitle } from "../../lib/PageHeader";
import { SegmentedControl, type SegmentOption } from "../../lib/SegmentedControl";
import { ToggleSwitch } from "../../lib/ToggleSwitch";
import { SPREAD_MIN_WINDOW_WIDTH } from "../settings/reading/paginatorLayout";
import { useReadingSettings } from "../settings/reading/ReadingSettingsContext";
import { PUBLISHER_FONT, READER_FONTS, type FontChoice } from "../settings/reading/readerFonts";
import {
  RANGES,
  type PageLayout,
  type ReadingFlow,
  type TextAlign,
  type TimeLeftScope,
} from "../settings/reading/readingSettings";
import { THEME_IDS, THEMES, type ThemeId } from "../settings/reading/themes";
import { isMacPlatform } from "../../lib/platform";
import { SHORTCUT_PANEL_ATTR } from "../../lib/useGlobalShortcuts";
import { keyCaps, READER_SHORTCUTS } from "./shortcutGuide";

interface ReadingSettingsPanelProps {
  /** Fixed-layout books (comics, picture books): only the theme applies. */
  fixedLayout: boolean;
  /** "2 halaman" is chosen but the window is too narrow, so one page shows. */
  spreadSuppressed: boolean;
  onClose(): void;
}

const PAGE_LAYOUT_OPTIONS: ReadonlyArray<SegmentOption<PageLayout>> = [
  { value: "single", label: "1 halaman" },
  { value: "spread", label: "2 halaman", title: "2 halaman berdampingan" },
];

const FLOW_OPTIONS: ReadonlyArray<SegmentOption<ReadingFlow>> = [
  { value: "paginated", label: "Per halaman" },
  { value: "scrolled", label: "Gulir" },
];

const TIME_LEFT_OPTIONS: ReadonlyArray<SegmentOption<TimeLeftScope>> = [
  { value: "chapter", label: "Di bab", title: "Sisa waktu sampai akhir bab" },
  { value: "book", label: "Di buku", title: "Sisa waktu sampai akhir buku" },
];

const ALIGN_OPTIONS: ReadonlyArray<SegmentOption<TextAlign>> = [
  { value: "left", label: "Kiri", title: "Rata kiri" },
  { value: "justify", label: "Rata", title: "Rata kiri-kanan" },
  { value: "right", label: "Kanan", title: "Rata kanan" },
  { value: "publisher", label: "Bawaan", title: "Bawaan buku" },
];

/** The shortcut guide: one row per action, key caps on the right. */
function ShortcutList() {
  const mac = isMacPlatform();
  return (
    <dl className="flex flex-col gap-2 text-caption">
      {READER_SHORTCUTS.map((entry) => (
        <div key={entry.label} className="flex items-start justify-between gap-3">
          <dt className="min-w-0 pt-0.5 text-ink">{entry.label}</dt>
          <dd className="flex shrink-0 flex-wrap items-center justify-end gap-1 text-muted">
            {entry.combos.map((combo, i) => (
              <span key={combo.keys.join("+")} className="inline-flex items-center gap-1">
                {i > 0 && <span aria-hidden="true">/</span>}
                {keyCaps(combo, mac).map((cap, j) => (
                  <span key={cap} className="inline-flex items-center gap-1">
                    {j > 0 && <span aria-hidden="true">+</span>}
                    <kbd className="min-w-6 rounded border border-line bg-panel px-1.5 py-px text-center font-sans font-medium text-ink tabular-nums">
                      {cap}
                    </kbd>
                  </span>
                ))}
              </span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Indonesian decimals: 1,5 */
const decimal = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 2 });

const smallA = <span className="text-[13px] leading-none font-semibold">A</span>;
const largeA = <span className="text-[19px] leading-none font-semibold">A</span>;

const THEME_OPTIONS = THEME_IDS.map((id) => ({
  value: id,
  label: THEMES[id].label,
  icon: (
    <span
      aria-hidden
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-label leading-none font-semibold"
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

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex min-h-5 items-center justify-between gap-2">
        <SectionTitle>{title}</SectionTitle>
        {action}
      </div>
      {children}
    </section>
  );
}

/** "Bawaan buku" next to a section title: back to the book's own value. */
function UseBookDefault({ label, onClick }: { label: string; onClick(): void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: pakai bawaan buku`}
      className="rounded px-1.5 text-caption text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
    >
      Bawaan buku
    </button>
  );
}

/**
 * The "Aa" panel (CLAUDE.md "Panel Pengaturan Baca"): a sidebar on the right, above the page so
 * the book keeps its layout. Changes apply at once (live preview). Esc or a click outside closes
 * it, and focus returns to the "Aa" button.
 */
export function ReadingSettingsPanel({ fixedLayout, spreadSuppressed, onClose }: ReadingSettingsPanelProps) {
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
      {...{ [SHORTCUT_PANEL_ATTR]: "" }}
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

          {fixedLayout && (
            <p className="rounded-md bg-panel px-3 py-2 text-caption text-muted" role="note">
              Buku ini bertata letak tetap (mis. komik atau buku bergambar): tampilan halaman, font,
              dan spasinya tidak bisa diubah. Tema tetap berlaku.
            </p>
          )}

          <Section title="Tampilan halaman">
            <SegmentedControl<PageLayout>
              label="Tampilan halaman"
              options={PAGE_LAYOUT_OPTIONS}
              value={settings.pageLayout}
              onChange={(pageLayout) => update({ pageLayout })}
              fullWidth
              disabled={fixedLayout}
            />
            {spreadSuppressed && !fixedLayout && (
              <p className="text-caption text-muted">
                Jendela kurang dari {SPREAD_MIN_WINDOW_WIDTH} px, jadi ditampilkan 1 halaman.
              </p>
            )}
          </Section>

          <Section title="Mode baca">
            <SegmentedControl<ReadingFlow>
              label="Mode baca"
              options={FLOW_OPTIONS}
              value={settings.flow}
              onChange={(flow) => update({ flow })}
              fullWidth
              disabled={fixedLayout}
            />
          </Section>

          <Section title="Font">
            <OptionGrid<FontChoice>
              label="Font"
              options={FONT_OPTIONS}
              value={settings.font}
              onChange={(font) => update({ font })}
              disabled={fixedLayout}
            />
          </Section>

          <Section title="Ukuran font">
            <NumberStepper
              label="Ukuran font"
              {...RANGES.fontSize}
              value={settings.fontSize}
              onChange={(fontSize) => update({ fontSize })}
              format={(v) => `${v} px`}
              decreaseIcon={smallA}
              increaseIcon={largeA}
              disabled={fixedLayout}
            />
          </Section>

          <Section title="Jarak baris">
            <NumberStepper
              label="Jarak baris"
              {...RANGES.lineHeight}
              value={settings.lineHeight}
              onChange={(lineHeight) => update({ lineHeight })}
              format={decimal}
              disabled={fixedLayout}
            />
          </Section>

          <Section title="Margin halaman">
            <NumberStepper
              label="Margin halaman"
              {...RANGES.margin}
              value={settings.margin}
              onChange={(margin) => update({ margin })}
              format={(v) => `${v}%`}
              disabled={fixedLayout}
            />
          </Section>

          <Section title="Jarak paragraf">
            <NumberStepper
              label="Jarak paragraf"
              {...RANGES.paragraphSpacing}
              value={settings.paragraphSpacing}
              onChange={(paragraphSpacing) => update({ paragraphSpacing })}
              format={(v) => (v === 0 ? "Bawaan buku" : `${decimal(v)} em`)}
              disabled={fixedLayout}
            />
          </Section>

          <Section
            title="Indentasi paragraf"
            action={
              settings.indent !== null &&
              !fixedLayout && <UseBookDefault label="Indentasi paragraf" onClick={() => update({ indent: null })} />
            }
          >
            <NumberStepper
              label="Indentasi paragraf"
              {...RANGES.indent}
              value={settings.indent}
              nullLabel="Bawaan buku"
              onChange={(indent) => update({ indent })}
              format={(v) => `${decimal(v)} em`}
              disabled={fixedLayout}
            />
          </Section>

          <Section title="Perataan teks">
            <SegmentedControl<TextAlign>
              label="Perataan teks"
              options={ALIGN_OPTIONS}
              value={settings.textAlign}
              onChange={(textAlign) => update({ textAlign })}
              fullWidth
              disabled={fixedLayout}
            />
          </Section>

          <Section title="Pemenggalan kata">
            <ToggleSwitch
              label="Penggal kata di akhir baris"
              description="Mengikuti bahasa buku"
              checked={settings.hyphenation}
              onChange={(hyphenation) => update({ hyphenation })}
              disabled={fixedLayout}
            />
          </Section>

          <Section title="Progress bar">
            <ToggleSwitch
              label="Penanda bab"
              description="Garis kecil di posisi tiap bab"
              checked={settings.chapterMarkers}
              onChange={(chapterMarkers) => update({ chapterMarkers })}
            />
            <ToggleSwitch
              label="Penanda highlight"
              description="Titik berwarna di posisi tiap highlight"
              checked={settings.highlightMarkers}
              onChange={(highlightMarkers) => update({ highlightMarkers })}
            />
          </Section>

          <Section title="Sisa waktu baca">
            <ToggleSwitch
              label="Tampilkan di footer"
              description="Perkiraan dari kecepatan bacamu; muncul setelah datanya cukup"
              checked={settings.timeLeft}
              onChange={(timeLeft) => update({ timeLeft })}
            />
            {settings.timeLeft && (
              <SegmentedControl<TimeLeftScope>
                label="Sisa waktu baca"
                options={TIME_LEFT_OPTIONS}
                value={settings.timeLeftScope}
                onChange={(timeLeftScope) => update({ timeLeftScope })}
                fullWidth
              />
            )}
          </Section>

          <Section title="Layar penuh">
            <ToggleSwitch
              label="Persen di pojok"
              description="Progres kecil di pojok bawah saat footer tersembunyi"
              checked={settings.cornerProgress}
              onChange={(cornerProgress) => update({ cornerProgress })}
            />
          </Section>

          <Section title="Pintasan keyboard">
            <ShortcutList />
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
