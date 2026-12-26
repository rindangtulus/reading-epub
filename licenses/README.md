# Lisensi pihak ketiga

Daftar di Pengaturan › Tentang dibuat otomatis saat build oleh `scripts/licenses.ts`, dari paket
npm (`package-lock.json`), crate Rust (`cargo metadata`), font, dan library di folder vendor yang
benar-benar ikut di app. Build gagal bila ada paket tanpa teks lisensi, atau dengan lisensi yang
belum disetujui di `ALLOWED`.

`spdx/` berisi teks standar dari <https://github.com/spdx/license-list-data> (folder `text/`), dipakai
hanya untuk paket yang tidak menyertakan file lisensinya sendiri.
