import type { ReaderKeyHandlers } from "./useReaderKeys";

/** Placeholder for Ctrl (Windows, Linux) or ⌘ (macOS). */
const MOD = "Mod";

export interface ShortcutCombo {
  /** Key caps as shown, e.g. ["Mod", "="]. */
  keys: readonly string[];
  /** The key press it stands for (tests press it and expect `action`). */
  event: Readonly<KeyboardEventInit>;
}

export interface ShortcutEntry {
  label: string;
  /** Alternatives, shown as "A / B". */
  combos: readonly ShortcutCombo[];
  /**
   * What the Reader does (useReaderKeys); "import" and "vocab" are the app-wide Ctrl/⌘ + O and
   * Ctrl/⌘ + Shift + V.
   */
  action: keyof ReaderKeyHandlers | "import" | "vocab";
}

/**
 * The shortcuts that work in the Reader, for the guide in the "Aa" panel. Add new shortcuts
 * here when they are built; shortcutGuide.test.tsx checks each one really works.
 */
export const READER_SHORTCUTS: readonly ShortcutEntry[] = [
  {
    label: "Halaman sebelumnya / berikutnya",
    combos: [
      { keys: ["←"], event: { key: "ArrowLeft" } },
      { keys: ["→"], event: { key: "ArrowRight" } },
    ],
    action: "onLeft", // and onRight; the test checks both
  },
  {
    label: "Perbesar / perkecil huruf",
    combos: [
      { keys: [MOD, "="], event: { key: "=", ctrlKey: true } },
      { keys: [MOD, "−"], event: { key: "-", ctrlKey: true } },
    ],
    action: "onFontSize",
  },
  {
    label: "Ukuran huruf bawaan",
    combos: [{ keys: [MOD, "0"], event: { key: "0", ctrlKey: true } }],
    action: "onFontSize",
  },
  { label: "Tema berikutnya", combos: [{ keys: ["T"], event: { key: "t" } }], action: "onNextTheme" },
  { label: "Buka / tutup sidebar (daftar isi, highlight, bookmark, cari)", combos: [{ keys: ["S"], event: { key: "s" } }], action: "onToggleSidebar" },
  {
    label: "Tandai halaman ini / hapus tandanya",
    combos: [{ keys: [MOD, "B"], event: { key: "b", ctrlKey: true } }],
    action: "onToggleBookmark",
  },
  {
    label: "Cari dalam buku",
    combos: [{ keys: [MOD, "F"], event: { key: "f", ctrlKey: true } }],
    action: "onFind",
  },
  {
    label: "Hasil cari berikutnya / sebelumnya (di kotak cari juga Enter / Shift+Enter)",
    combos: [
      { keys: ["F3"], event: { key: "F3" } },
      { keys: ["Shift", "F3"], event: { key: "F3", shiftKey: true } },
    ],
    action: "onFindStep",
  },
  { label: "Highlight teks terpilih (warna terakhir)", combos: [{ keys: ["H"], event: { key: "h" } }], action: "onHighlight" },
  { label: "Highlight + tulis catatan", combos: [{ keys: ["N"], event: { key: "n" } }], action: "onHighlightNote" },
  { label: "Simpan kata terpilih ke Vocab (1–4 kata)", combos: [{ keys: ["V"], event: { key: "v" } }], action: "onSaveWord" },
  { label: "Layar penuh", combos: [{ keys: ["F11"], event: { key: "F11" } }], action: "onToggleFullscreen" },
  {
    label: "Kosongkan kotak cari, tutup catatan, kartu kata, popup, sidebar, atau panel, lalu keluar dari layar penuh",
    combos: [{ keys: ["Esc"], event: { key: "Escape" } }],
    action: "onEscape",
  },
  { label: "Impor buku", combos: [{ keys: [MOD, "O"], event: { key: "o", ctrlKey: true } }], action: "import" },
  {
    label: "Buka halaman Vocab",
    combos: [{ keys: [MOD, "Shift", "V"], event: { key: "V", ctrlKey: true, shiftKey: true } }],
    action: "vocab",
  },
];

/** The key caps of a combination on this platform: Ctrl, or ⌘ on a Mac. */
export function keyCaps(combo: ShortcutCombo, mac: boolean): string[] {
  return combo.keys.map((k) => (k === MOD ? (mac ? "⌘" : "Ctrl") : k));
}

export function isMacPlatform(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}
