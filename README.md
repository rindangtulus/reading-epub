# Purposetakaan

Aplikasi desktop untuk membaca koleksi EPUB pribadi di Windows. **Offline-first**: semua fitur jalan
tanpa internet, kecuali mencari arti kata untuk Vocab.

- Library dengan tampilan List, Grid, dan Shelf (rak buku yang bisa disusun), koleksi, dan statistik
  membaca
- Reader dengan tema, font, jarak, dan tata letak yang bisa diatur; pencarian, bookmark, highlight,
  dan catatan
- Vocab: simpan kata beserta kalimatnya, arti Indonesia dan Inggris, ekspor CSV untuk Anki
- Cadangan otomatis, cadangan ke satu file ZIP, dan pemulihan

Perubahan tiap versi: [CHANGELOG.md](CHANGELOG.md).

## Memasang (Windows 10/11, 64-bit)

1. Jalankan `Purposetakaan_<versi>_x64-setup.exe`. App dipasang untuk pengguna saat ini di
   `%LOCALAPPDATA%\Purposetakaan`, tanpa izin administrator, dengan shortcut di Start Menu.
2. Installer belum ditandatangani secara digital. Bila file diunduh dari internet, Windows bisa
   menampilkan "Windows protected your PC": klik **More info › Run anyway**, hanya bila SHA-256 file
   itu sama dengan yang diumumkan (`Get-FileHash <file>` di PowerShell).
3. App memakai WebView2 dari Microsoft, yang sudah ada di Windows 11 dan umumnya di Windows 10. Bila
   belum ada, installer memasangnya; hanya langkah itu yang butuh internet.

**Memperbarui:** jalankan installer versi baru dan biarkan pilihan "Pasang di atas versi yang ada".
Data tidak pernah dihapus saat memperbarui, dan database dicadangkan otomatis bila formatnya berubah.

**Mencopot:** lewat Settings › Apps di Windows. Data kamu **tetap ada** dan terbaca lagi bila app
dipasang kembali. Data hanya dihapus bila kamu mencentang "Hapus juga semua data" lalu mengonfirmasinya;
itu termasuk cadangan otomatis, jadi simpan dulu cadangan di tempat lain.

## Data kamu

| Apa | Di mana |
|---|---|
| Database, cover, cadangan otomatis | `%APPDATA%\com.rindang.readingepub` |
| Data WebView | `%LOCALAPPDATA%\com.rindang.readingepub` |
| File EPUB | Tetap di tempatmu; app hanya mencatat lokasinya |

Pengaturan › Data menampilkan lokasinya, membuat cadangan ("Cadangkan sekarang…"), dan memulihkannya.
Cadangan otomatis tiap 7 hari berada di komputer yang sama, jadi sesekali simpan satu ke flashdisk atau
cloud. File EPUB tidak ikut dicadangkan.

---

# Pengembangan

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
npm run tauri dev        # mode pengembangan, dengan profil data "dev"
npm run build:installer  # installer rilis (lihat di bawah)
npm run build            # cek TypeScript + build frontend saja
npm test                 # unit test (Vitest)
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

### Satu app per profil

Membuka app yang sudah terbuka menampilkan jendelanya, per profil data (`src-tauri/src/instance.rs`).
Profil yang berbeda tetap bisa berjalan bersamaan.

### Installer

`npm run build:installer` membuat installer NSIS di `src-tauri/target/release/bundle/nsis/` dan menampilkan
ukuran serta SHA-256-nya. Versi ditulis di `package.json`, `src-tauri/Cargo.toml`, dan
`src-tauri/tauri.conf.json` (beserta file lock); `npm test` memeriksa semuanya sama dan ada di
CHANGELOG. Teks dan penyesuaian installer ada di `src-tauri/nsis/`.

Untuk menguji installer tanpa menyentuh app dan data yang asli:

```sh
npm run build:installer -- --test   # "Purposetakaan Uji": folder, shortcut, dan data sendiri
```

## Struktur

```
src/
  App.tsx, AppNav.tsx  shell aplikasi: sidebar Library / Vocab / Statistik / Pengaturan, Reader
  features/
    library/           Library: impor file/folder, metadata, cover, daftar buku
    reader/            Reader: <foliate-view>, toolbar, daftar isi
    settings/          halaman Pengaturan, cadangan & pemulihan, lisensi
    stats/             halaman Statistik
    highlights/        highlight & catatan
    vocab/             simpan kata & cari arti
  lib/                 utilitas umum: buka file, DB, cover, warna, ikon, shortcut global
  types/               deklarasi tipe untuk foliate-js
  assets/fonts/        font OFL yang di-bundle
  vendor/foliate-js/   salinan foliate-js (tidak diubah, kecuali pdf.js dihapus)
src-tauri/             sisi Rust, konfigurasi, CSP, capabilities
  plugins/             fork tauri-plugin-persisted-scope (scope per profil data)
  nsis/                teks dan hook installer
  migrations/          skema SQLite (dijalankan otomatis saat app dibuka)
```

## Privasi & jaringan

- **CSP** (`src-tauri/tauri.conf.json`) hanya mengizinkan `'self'`, `blob:`, `data:` dan IPC
  Tauri. Tidak ada host luar di CSP.
- **Kapan ada request:** saat 1–4 kata diseleksi di buku (untuk menampilkan artinya), saat "Cari arti"
  ditekan, dan untuk kata tersimpan yang belum punya arti. Yang dikirim hanya kata itu (atau kalimatnya,
  bila "Terjemahkan kalimat konteks" ditekan). Yang pertama dan ketiga bisa dimatikan di Pengaturan ›
  Vocab; keduanya menyala secara default.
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

MIT, lihat [LICENSE](LICENSE). Lisensi semua font, library, dan paket pihak ketiga yang ikut di app bisa
dibaca di Pengaturan › Tentang; daftarnya dibuat otomatis saat build (lihat
[licenses/README.md](licenses/README.md)).
