# Font halaman buku (panel "Aa")

Semua font di sini berlisensi SIL Open Font License 1.1; teks lisensi tiap font ada di
`<font>/OFL.txt`. File diambil dari paket npm Fontsource versi 5.3.1 (hanya file `.woff2`
dan `LICENSE`, tanpa menjalankan skrip paket):

| Folder | Paket | Berkas |
|---|---|---|
| pt-serif | `@fontsource/pt-serif` | 400, 700, normal + italic |
| pt-sans | `@fontsource/pt-sans` | 400, 700, normal + italic |
| noto-serif | `@fontsource-variable/noto-serif` | variable wght 100–900, normal + italic |
| noto-sans | `@fontsource-variable/noto-sans` | variable wght 100–900, normal + italic |
| montserrat | `@fontsource-variable/montserrat` | variable wght 100–900, normal + italic |
| literata | `@fontsource-variable/literata` | variable wght 200–900, normal + italic |

Subset: `latin` dan `latin-ext` saja. Nama file mengikuti pola
`<font>-<latin|latin-ext>-<400|700|wght>-<normal|italic>.woff2`, yang dibaca oleh
`src/features/settings/reading/readerFonts.ts` (unicode-range tiap subset juga dicatat di sana).

Times dan Verdana tidak di-bundle (bukan font bebas): dipakai dari sistem, dengan cadangan
Tinos / DejaVu Sans bila terpasang.

Update: `npm pack <paket>` di folder kosong, ekstrak, salin file `.woff2` latin/latin-ext dan
`LICENSE` (sebagai `OFL.txt`), lalu cek unicode-range di CSS paket masih sama dengan
`SUBSET_RANGES` di readerFonts.ts.
