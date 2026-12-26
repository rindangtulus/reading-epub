# foliate-js (vendored)

- Sumber: https://github.com/johnfactotum/foliate-js
- Commit: `78914aef4466eb960965702401634c2cb348e9b1` (2026-05-01)
- Lisensi: MIT (lihat `LICENSE` di folder ini). Library bawaan di `vendor/`
  memakai lisensinya masing-masing: zip.js BSD-3-Clause (`vendor/LICENSE-zip.js.txt`), fflate MIT
  (`vendor/LICENSE-fflate.txt`). Kedua file itu tidak ada di repo foliate-js; diambil dari repo
  resminya (zip.js v2.7.52, fflate v0.8.2) dan dibaca `scripts/licenses.ts`.

Disalin dari repo resmi tanpa folder `.git`. **Jangan mengubah file di folder ini.** Tipe
TypeScript untuk library ini ada di `src/types/foliate.d.ts`.

## Yang sengaja dihapus

| Path | Alasan |
|---|---|
| `pdf.js` | Aplikasi ini khusus EPUB. |
| `vendor/pdfjs/` (≈13 MB: pdf.mjs, worker, cmaps, standard_fonts) | Hanya dipakai oleh `pdf.js`. |

`view.js` masih berisi `await import('./pdf.js')` (dipanggil hanya bila file terdeteksi sebagai
PDF). Agar `view.js` tetap tidak diubah, import itu dialihkan ke stub oleh plugin Vite
`foliateWithoutPdf` di `vite.config.ts`; stub melempar error "PDF tidak didukung".

`rollup.config.js` dan `package.json` di folder ini masih menyebut pdfjs-dist; keduanya tidak
dipakai oleh build aplikasi dan dibiarkan apa adanya.

Modul MOBI/FB2/CBZ dibiarkan untuk kemungkinan dukungan format lain nanti.

## Kekurangan yang diakali di luar vendor

- `epub.js` `getMetadata`: `belongsTo.series?.map(...) ?? calibre ? {...} : null` terbaca sebagai
  `(series ?? calibre) ? {calibre} : null`, sehingga seri EPUB 3 hilang (jadi objek tanpa nama).
  Vendor tidak diubah; `seriesFromOpf` di `src/features/library/import/bookFields.ts` membaca seri
  langsung dari `book.resources.opf`. Cek ulang saat update; bila sudah diperbaiki di upstream,
  fallback itu boleh dihapus.

- `paginator.js` `View.destroy()`: hanya melepas ResizeObserver dari `body` bagian buku bila
  iframe masih terpasang (`contentDocument` belum `null`). Bila `<foliate-view>` dihancurkan
  setelah DOM-nya dilepas, observer tertinggal di dokumen mati dan Chrome melapor
  "ResizeObserver loop" setiap frame (±10% CPU saat diam). `useFoliateView` karena itu menutup
  view di cleanup `useLayoutEffect` (sebelum React melepas DOM). Cek ulang saat update.

- `paginator.js` mode gulir (`flow="scrolled"`), di ujung akhir/awal buku: `#scrollNext`/
  `#scrollPrev` meminta pindah bagian tanpa mengecek bahwa bagian berikutnya ada (mode per
  halaman mengeceknya lewat `atEnd`/`atStart`). `#goTo` lalu melempar `TypeError` dan
  `#locked` tidak pernah dilepas, sehingga tombol halaman tidak berfungsi lagi sampai buku
  dibuka ulang. `atScrolledBookEdge` di `useFoliateView` tidak meneruskan perpindahan halaman
  di posisi itu. Cek ulang saat update.

- Cari dalam buku (`src/features/reader/bookSearch.ts`) memakai `searchMatcher` (`search.js`)
  dan `textWalker` (`text-walker.js`) langsung, bukan `view.search()`. Alasannya: pencarian
  harus bisa dihentikan dan memberi jeda di tengah satu bagian buku yang panjang. Karena itu
  matcher dijalankan per potongan teks (Range sebesar sekitar 10.000 karakter, dipotong di
  batas blok). Range itu diberi properti `body`/`documentElement` berisi `lang`, karena
  matcher membaca bahasa dari sana. Hal lain yang perlu diketahui:
  - `view.search()` meneruskan `this.language` (sebuah objek) sebagai `defaultLocale`. App
    memberi `view.language.canonical`.
  - `makeExcerpt` di `search.js` memakai `strs.slice(start + 1, end)` dengan string sebagai
    indeks, dan konteksnya hanya diambil dari node teks pertama/terakhir. Teks yang cocok
    diambil dari `range.toString()`, dan konteks kiri/kanan dari paragrafnya (`contextOf`).
  - Sorotan hasil bukan `SEARCH_PREFIX` milik foliate-js. Sorotan itu anotasi biasa dengan
    `searchMark: true`, digambar oleh `useBookSearch`; `useHighlights` melewatinya.
  Cek ulang signature `searchMatcher`/`textWalker` saat update.
- **Garis bawah kata Vocab** (Fase 5a, `src/features/vocab/useVocab.ts`):
  - Tidak lewat `view.addAnnotation`, karena anotasi dikunci dengan CFI-nya. Kata yang
    di-highlight persis sama akan saling menimpa.
  - Garisnya ditambahkan langsung ke overlayer halaman dengan kunci sendiri (`vocab:<n>`):
    `renderer.getContents()[i].overlayer.add(key, range, draw, options)`. Hasilnya tetap
    di-redraw `overlayer.redraw()` saat layout berubah.
  - Event `create-overlay` muncul sebelum overlayer baru dipasang (`attach`), jadi
    penggambarannya ditunda satu microtask.
  - Klik pada kata ditangkap lebih dulu (capture listener di dokumen halaman), sehingga
    `hitTest` foliate-js tidak dipakai untuk kata.
  - Saat update, cek bahwa `getContents()` masih memberi `overlayer` dan `Overlayer` masih punya
    `add`/`remove`/`redraw`.
- **Alasan perpindahan posisi** (Fase 5c, `useFoliateView.ts`): event `relocate` dari `View`
  tidak membawa `reason`. Mode intip (Reader dibuka dari konteks Vocab) perlu tahu apakah user
  membalik halaman (`page`/`scroll`/`snap`) atau melompat (`navigation`). Karena itu ada listener
  kedua langsung di `view.renderer`, dipasang setelah `view.open()`. Listener itu berjalan
  setelah listener `View` dalam dispatch yang sama, lalu menambahkan `reason` ke lokasi.
  Relocate selama proses buka ditandai `opening` saat event terjadi. Saat update, cek bahwa
  paginator/fixed-layout masih mengirim `{ reason }` di `relocate` dan `View` masih memasang
  listenernya sendiri di `open()` sebelum listener ini.

## Cara update

```sh
git clone https://github.com/johnfactotum/foliate-js.git /tmp/foliate-js
git -C /tmp/foliate-js checkout <commit>
# hapus isi folder ini kecuali VENDOR.md dan vendor/LICENSE-*.txt, lalu salin semua file kecuali .git
rm -rf pdf.js vendor/pdfjs   # ulangi penghapusan di atas
```

Setelah update:
1. Perbarui hash commit di atas.
2. Cek `view.js` masih memanggil `import('./pdf.js')` dengan nama yang sama (kalau berubah,
   sesuaikan `foliateWithoutPdf` di `vite.config.ts`).
3. Jalankan `npm run build`: harus tanpa error dan tanpa peringatan.
4. Cek ulang tidak ada kode yang mengakses jaringan (`grep -n "fetch(\|https\?://" *.js`).
