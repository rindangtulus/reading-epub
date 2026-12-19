# foliate-js (vendored)

- Sumber: https://github.com/johnfactotum/foliate-js
- Commit: `78914aef4466eb960965702401634c2cb348e9b1` (2026-05-01)
- Lisensi: MIT (lihat `LICENSE` di folder ini). Library bawaan di `vendor/` (zip.js, fflate)
  memakai lisensinya masing-masing.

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

## Cara update

```sh
git clone https://github.com/johnfactotum/foliate-js.git /tmp/foliate-js
git -C /tmp/foliate-js checkout <commit>
# hapus isi folder ini kecuali VENDOR.md, lalu salin semua file kecuali .git
rm -rf pdf.js vendor/pdfjs   # ulangi penghapusan di atas
```

Setelah update:
1. Perbarui hash commit di atas.
2. Cek `view.js` masih memanggil `import('./pdf.js')` dengan nama yang sama (kalau berubah,
   sesuaikan `foliateWithoutPdf` di `vite.config.ts`).
3. Jalankan `npm run build`: harus tanpa error dan tanpa peringatan.
4. Cek ulang tidak ada kode yang mengakses jaringan (`grep -n "fetch(\|https\?://" *.js`).
