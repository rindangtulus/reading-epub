import { PageHeader, SectionTitle } from "../../lib/PageHeader";

/** Sections of the app settings page, as listed in CLAUDE.md ("Pengaturan Aplikasi"). */
const SECTIONS: ReadonlyArray<{ title: string; summary: string }> = [
  { title: "Tampilan", summary: "Tema aplikasi: ikut tema baca, Terang, Sepia, atau Gelap." },
  { title: "Library", summary: "Gaya punggung buku di Shelf: potongan cover atau warna polos." },
  {
    title: "Vocab",
    summary: "Bahasa arti, ambil arti otomatis saat online, garis bawah kata Vocab di halaman buku.",
  },
  { title: "Data", summary: "Lokasi file database, ekspor semua highlight dan Vocab." },
  { title: "Tentang", summary: "Versi aplikasi, lisensi font dan library pihak ketiga." },
];

/** Placeholder: section outline only; controls arrive with their features. */
export function SettingsPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Pengaturan" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
          {SECTIONS.map((s) => (
            <section key={s.title} className="flex flex-col gap-2">
              <SectionTitle>{s.title}</SectionTitle>
              <div className="rounded-lg border border-line bg-panel px-4 py-3">
                <p className="text-body">{s.summary}</p>
                <p className="mt-1 text-caption text-muted">Segera hadir.</p>
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
