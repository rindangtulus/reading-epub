import type { ReactNode } from "react";
import { PageHeader, SectionTitle } from "../../lib/PageHeader";
import { ToggleSwitch } from "../../lib/ToggleSwitch";
import { useVocabUnderline } from "../vocab/vocabSettings";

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
