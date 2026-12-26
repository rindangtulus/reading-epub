# Purposetakaan

Aplikasi desktop untuk membaca koleksi EPUB pribadi. **Offline-first**: semua fitur jalan tanpa
internet. Satu-satunya pengecualian adalah mencari arti kata di Vocab, dan itu hanya terjadi saat
kamu memintanya (atau bila opsi "Ambil arti otomatis saat online" dinyalakan).

- Tauri 2 (Rust) + React + TypeScript + Vite + Tailwind CSS
- Renderer EPUB: [foliate-js](https://github.com/johnfactotum/foliate-js), di-vendor ke
  `src/vendor/foliate-js` tanpa pdf.js (lihat `VENDOR.md` di folder tersebut)
- Database: SQLite (`tauri-plugin-sql`) di app data directory

Aplikasi hanya ditargetkan untuk Tauri; tidak ada mode browser.

## Prasyarat

- Node.js 20+
- Rust stable via [rustup](https://rustup.rs)
- Windows: Visual Studio Build Tools 2022 dengan workload "Desktop development with C++"
  (MSVC + Windows SDK) dan WebView2 (bawaan Windows 11)
- Lihat juga <https://tauri.app/start/prerequisites/>

## Menjalankan

```sh
npm install
npm run tauri dev     # mode pengembangan
npm run tauri build   # build installer
npm run build         # cek TypeScript + build frontend saja
npm test              # unit test (Vitest)
```

EPUB untuk pengujian lokal taruh di `test-books/` (di-ignore git, begitu juga semua `*.epub`).

### Profil data untuk pengujian

```sh
npm run tauri:test    # app dengan profil "test": Library kosong yang terpisah
```

Env var `READING_EPUB_PROFILE=<nama>` (huruf kecil, angka, `-`) membuat app menyimpan DB, cover,
dan scope file di `<app data>/profiles/<nama>/`, dan data WebView di
`<app local data>/profiles/<nama>/webview/`. Judul jendela diberi akhiran `[nama]`.

Tanpa env var, build debug (`npm run tauri dev`) memakai profil `dev` ("Purposetakaan [dev]"). Hanya
build rilis yang memakai Library utama; build debug tidak pernah membukanya, juga tidak dengan
`READING_EPUB_PROFILE=default`. Untuk mengisi profil `dev` dengan data nyata, pakai Pengaturan › Data ›
"Pulihkan dari cadangan…". `npm run tauri:test` juga memakai port dev 1430 dan folder
build `src-tauri/target/test-profile`, jadi bisa berjalan bersamaan dengan `npm run tauri dev`.
Hapus folder `profiles/test` untuk mengulang dari Library kosong.

Khusus `npm run tauri:test`, app dibangun dengan cargo feature `test-hooks` dan `VITE_TEST_HOOKS=1`,
sehingga uji otomatis bisa mengimpor tanpa dialog native:
`await window.__readingEpubTest.importPaths(["C:\\...\\folder-atau-file.epub"])`. Command Rust
`test_import_paths` di balik itu hanya bekerja di profil `test` dan tidak ada di build biasa
maupun build rilis (`npm run tauri dev` / `npm run tauri build` tidak menyalakan feature itu).

Scope file disimpan per profil lewat fork kecil `tauri-plugin-persisted-scope` di
`src-tauri/plugins/` (versi asal, perubahan, dan cara update: `VENDOR.md` di folder itu).

## Struktur

```
src/
  App.tsx, AppNav.tsx  shell aplikasi: sidebar Library / Vocab / Pengaturan, Reader layar penuh
  features/
    library/           Library: impor file/folder, metadata, cover, daftar buku
    reader/            Reader: <foliate-view>, toolbar, daftar isi
    settings/          halaman Pengaturan
    highlights/        highlight & catatan
    vocab/             simpan kata & cari arti
  lib/                 utilitas umum: buka file, DB, cover, warna, ikon, shortcut global
  types/               deklarasi tipe untuk foliate-js
  assets/fonts/        font OFL yang di-bundle
  vendor/foliate-js/   salinan foliate-js (tidak diubah, kecuali pdf.js dihapus)
src-tauri/             sisi Rust, konfigurasi, CSP, capabilities
  plugins/             fork tauri-plugin-persisted-scope (scope per profil data)
  migrations/          skema SQLite (dijalankan otomatis saat app dibuka)
```

## Privasi & jaringan

- **CSP** (`src-tauri/tauri.conf.json`) hanya mengizinkan `'self'`, `blob:`, `data:` dan IPC
  Tauri. Tidak ada host luar di CSP.
- **Request jaringan** hanya lewat `tauri-plugin-http` dengan allowlist
  (`src-tauri/capabilities/default.json`):
  - `https://api.dictionaryapi.dev/*` (definisi bahasa Inggris)
  - `https://api.mymemory.translated.net/*` (terjemahan ke bahasa Indonesia)
  - `https://ssl.gstatic.com/dictionary/static/sounds/*` (audio pengucapan, diunduh jadi blob)
- **Membuka browser** hanya lewat `tauri-plugin-opener`, dibatasi ke halaman kamus
  (kbbi.kemdikbud.go.id, dictionary.cambridge.org, en.wiktionary.org). Izin lain dari opener:
  menampilkan file di file manager.
- Link eksternal di dalam buku tidak dibuka.
- Tanpa CDN, Google Fonts, atau analytics; semua font di-bundle lokal.
- File EPUB hanya dibaca, tidak pernah diubah atau dipindah. Aplikasi hanya menyimpan path-nya.
  Izin baca hanya untuk file/folder yang dipilih lewat dialog impor (folder: termasuk subfolder)
  dan diingat antar sesi (per profil data) oleh `tauri-plugin-persisted-scope`.
- Frontend tidak punya izin tulis fs sama sekali. Database ada di app data dir (lewat
  tauri-plugin-sql), dan thumbnail cover ditulis oleh command Rust `save_cover` yang hanya
  menerima `<sha256>.webp|.jpg` ke folder `covers/` milik profil aktif.
- Menutup jendela tidak butuh izin window tambahan: Rust menahan penutupan, mengirim event
  `app:close-requested` agar halaman menyimpan posisi baca, lalu menutup lewat command
  `finish_close` (atau otomatis setelah 2 detik bila halaman tidak menjawab).

## Lisensi

MIT, lihat `LICENSE`. foliate-js berlisensi MIT (© John Factotum).
Font UI Inter (variable) berlisensi SIL Open Font License 1.1 (© The Inter Project Authors),
di-bundle dari paket `@fontsource-variable/inter`; teks lisensinya ada di paket itu.
Font halaman buku (PT Serif, PT Sans, Noto Serif, Noto Sans, Montserrat, Literata) juga
berlisensi SIL Open Font License 1.1 dan di-bundle di `src/assets/fonts/` beserta `OFL.txt`
masing-masing (sumber dan versi: `src/assets/fonts/README.md`).
