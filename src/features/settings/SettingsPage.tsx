import type { ReactNode } from "react";
import { PageHeader, SectionTitle } from "../../lib/PageHeader";
import { SegmentedControl } from "../../lib/SegmentedControl";
import { ToggleSwitch } from "../../lib/ToggleSwitch";
import {
  MEANING_LANGUAGE_OPTIONS,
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
  const [underline, setUnderline] = useVocabUnderline();
  const [meaningOnSelect, setMeaningOnSelect] = useMeaningOnSelect();
  const [languages, setLanguages] = useMeaningLanguages();
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Pengaturan" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
          <Section title="Tampilan">
            <Soon />
          </Section>
          <Section title="Library">
            <Soon />
          </Section>
          <Section title="Vocab">
            <ToggleSwitch
              label="Arti saat menyeleksi kata"
              description="Menyeleksi 1–4 kata langsung menampilkan artinya di popup. Arti dicari di kamus online bila belum ada di perangkat."
              checked={meaningOnSelect}
              onChange={setMeaningOnSelect}
            />
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <span className="flex min-w-0 flex-col">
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
              label="Garis bawah kata Vocab di halaman buku"
              description="Garis putus-putus tipis di bawah kata yang sudah disimpan. Kata berstatus Hafal tidak diberi garis."
              checked={underline}
              onChange={setUnderline}
            />
          </Section>
          <Section title="Data">
            <Soon />
          </Section>
          <Section title="Tentang">
            <Soon />
          </Section>
        </div>
      </div>
    </div>
  );
}
