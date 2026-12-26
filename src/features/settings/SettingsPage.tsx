import type { ReactNode } from "react";
import { PageHeader, SectionTitle } from "../../lib/PageHeader";
import { SegmentedControl } from "../../lib/SegmentedControl";
import { ToggleSwitch } from "../../lib/ToggleSwitch";
import { SPINE_STYLE_OPTIONS, useSpineStyle } from "../library/librarySettings";
import { ExportStatus } from "../highlights/useHighlightExport";
import { useExportAction } from "../vocab/useExportAction";
import { exportVocabCsv, loadVocabEntries } from "../vocab/vocabEntries";
import { APP_THEME_OPTIONS, useAppTheme } from "./appTheme";
import {
  MEANING_LANGUAGE_OPTIONS,
  useAutoFetchSetting,
  useMeaningLanguages,
  useMeaningOnSelect,
  useVocabUnderline,
} from "../vocab/vocabSettings";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <SectionTitle>{title}</SectionTitle>
      <div className="flex flex-col gap-4 rounded-lg border border-line bg-panel px-4 py-3">{children}</div>
    </section>
  );
}

const Soon = () => <p className="text-caption text-muted">Segera hadir.</p>;

/**
 * The app settings (CLAUDE.md "Pengaturan Aplikasi"), section by section. Everything is saved in
 * the `settings` table and applied at once. Sections whose controls are not built yet say so.
 */
export function SettingsPage() {
  const [appTheme, setAppTheme] = useAppTheme();
  const [underline, setUnderline] = useVocabUnderline();
  const [meaningOnSelect, setMeaningOnSelect] = useMeaningOnSelect();
  const [languages, setLanguages] = useMeaningLanguages();
  const [autoFetch, setAutoFetch] = useAutoFetchSetting();
  const [spineStyle, setSpineStyle] = useSpineStyle();
  const vocabExport = useExportAction();
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Pengaturan" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
          <Section title="Tampilan">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <span className="flex min-w-60 flex-1 flex-col">
                <span className="text-body">Tema aplikasi</span>
                <span className="text-caption text-muted">
                  Untuk Library, Vocab, Statistik, dan Pengaturan. Reader selalu memakai tema baca dari panel “Aa”.
                </span>
              </span>
              <SegmentedControl label="Tema aplikasi" options={APP_THEME_OPTIONS} value={appTheme} onChange={setAppTheme} />
            </div>
          </Section>
          <Section title="Library">
            <div className="flex items-center justify-between gap-4">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body">Gaya punggung</span>
                <span className="text-caption text-muted">
                  Punggung buku di tampilan Shelf: potongan tengah cover, atau warna dominan cover.
                </span>
              </span>
              <SegmentedControl
                label="Gaya punggung"
                options={SPINE_STYLE_OPTIONS}
                value={spineStyle}
                onChange={setSpineStyle}
              />
            </div>
          </Section>
          <Section title="Vocab">
            <ToggleSwitch
              label="Arti saat menyeleksi kata"
              description="Menyeleksi 1–4 kata langsung menampilkan artinya di popup. Arti dicari di kamus online bila belum ada di perangkat."
              checked={meaningOnSelect}
              onChange={setMeaningOnSelect}
            />
            <div className="flex items-center justify-between gap-4">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body">Bahasa arti</span>
                <span className="text-caption text-muted">Terjemahan Indonesia, penjelasan Inggris, atau keduanya.</span>
              </span>
              <SegmentedControl
                label="Bahasa arti"
                options={MEANING_LANGUAGE_OPTIONS}
                value={languages}
                onChange={setLanguages}
              />
            </div>
            <ToggleSwitch
              label="Ambil arti otomatis saat online"
              description="Kata tersimpan yang belum punya arti dari kamus diambil artinya bertahap (paling banyak 1 request per detik). Berhenti saat offline atau kuota terjemahan habis."
              checked={autoFetch}
              onChange={setAutoFetch}
            />
            <ToggleSwitch
              label="Garis bawah kata Vocab di halaman buku"
              description="Garis putus-putus tipis di bawah kata yang sudah disimpan. Kata berstatus Hafal tidak diberi garis."
              checked={underline}
              onChange={setUnderline}
            />
          </Section>
          <Section title="Data">
            <div className="flex items-center justify-between gap-4">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body">Ekspor semua Vocab (CSV)</span>
                <span className="text-caption text-muted">
                  Kata, arti ID, arti EN, Catatanku, konteks, buku, dan status. Bisa diimpor ke Anki atau dibuka di Excel.
                </span>
              </span>
              <button
                type="button"
                disabled={vocabExport.busy}
                onClick={() =>
                  void vocabExport.run(async () => {
                    const entries = await loadVocabEntries();
                    if (!entries.length) throw "Belum ada kata tersimpan untuk diekspor.";
                    return exportVocabCsv(entries, "Semua kata");
                  })
                }
                className="h-8 shrink-0 rounded-md border border-line bg-app px-3 text-body font-medium hover:bg-panel focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:text-muted"
              >
                Ekspor CSV
              </button>
            </div>
            {vocabExport.state.kind !== "idle" && <ExportStatus state={vocabExport.state} />}
            <p className="text-caption text-muted">Lokasi database dan ekspor semua highlight: segera hadir.</p>
          </Section>
          <Section title="Tentang">
            <Soon />
          </Section>
        </div>
      </div>
    </div>
  );
}
