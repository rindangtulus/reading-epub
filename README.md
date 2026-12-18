# EPUB Reader (offline)

Aplikasi desktop untuk membaca koleksi EPUB pribadi, **100% offline**: tanpa CDN, tanpa web font
dari internet, tanpa analytics.

- Tauri 2 (Rust) + React + TypeScript + Vite + Tailwind CSS
- Renderer EPUB: [foliate-js](https://github.com/johnfactotum/foliate-js), di-vendor ke
  `src/vendor/foliate-js` (lihat `VENDOR.md` di folder tersebut)

## Prasyarat

- Node.js 20+
- Rust (stable) via [rustup](https://rustup.rs)
- Windows: Microsoft C++ Build Tools (workload "Desktop development with C++") dan WebView2
- Lihat juga <https://tauri.app/start/prerequisites/>

## Menjalankan

```sh
npm install
npm run tauri dev     # mode pengembangan
npm run tauri build   # build installer
npm run build         # cek TypeScript + build frontend saja
```

## Struktur

```
src/
  features/reader/     halaman Reader, <foliate-view>, toolbar, daftar isi
  features/library/    (fase berikutnya)
  features/settings/   (fase berikutnya)
  features/highlights/ (fase berikutnya)
  lib/                 helper umum (buka file lewat dialog Tauri)
  types/               deklarasi tipe untuk foliate-js
  vendor/foliate-js/   salinan foliate-js (tidak diubah)
src-tauri/             sisi Rust, konfigurasi, CSP, capabilities
```

## Privasi & keamanan

- CSP di `src-tauri/tauri.conf.json` hanya mengizinkan `'self'`, `blob:`, `data:` dan IPC Tauri:
  tidak ada host luar.
- Link eksternal di dalam buku tidak dibuka.
- File EPUB hanya dibaca (izin `fs:allow-read-file` untuk file yang dipilih lewat dialog), tidak
  pernah diubah atau dipindah.

## Lisensi

MIT, lihat `LICENSE`. foliate-js berlisensi MIT (© John Factotum).
