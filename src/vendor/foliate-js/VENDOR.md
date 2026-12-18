# foliate-js (vendored)

- Sumber: https://github.com/johnfactotum/foliate-js
- Commit: `78914aef4466eb960965702401634c2cb348e9b1` (2026-05-01)
- Lisensi: MIT (lihat `LICENSE` di folder ini). Library bawaan di `vendor/` (zip.js, fflate, pdf.js)
  memakai lisensinya masing-masing.

Disalin utuh dari repo resmi; hanya folder `.git` yang tidak ikut. **Jangan mengubah file di
folder ini.** Tipe TypeScript untuk library ini ada di `src/types/foliate.d.ts`.

## Cara update

```sh
git clone https://github.com/johnfactotum/foliate-js.git /tmp/foliate-js
git -C /tmp/foliate-js checkout <commit>
# hapus isi folder ini kecuali VENDOR.md, lalu salin semua file kecuali .git
```

Setelah update: perbarui hash commit di atas, jalankan `npm run build`, dan cek ulang bahwa tidak
ada kode yang mengakses jaringan (`grep -n "fetch(\|https\?://" *.js`).
