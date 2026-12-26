# Lisensi pihak ketiga

Daftar di Pengaturan › Tentang dibuat otomatis saat build oleh `scripts/licenses.ts`, dari paket
npm (`package-lock.json`), crate Rust (`cargo metadata`), font, dan library di folder vendor yang
benar-benar ikut di app. Build gagal bila ada paket tanpa teks lisensi, atau dengan lisensi yang
belum disetujui di `ALLOWED`.

`spdx/` berisi teks standar dari <https://github.com/spdx/license-list-data> (folder `text/`), dipakai
hanya untuk paket yang tidak menyertakan file lisensinya sendiri.

`webview2/` berisi `LICENSE.txt` dan `NOTICE.txt` dari paket NuGet resmi
[Microsoft.Web.WebView2](https://www.nuget.org/packages/Microsoft.Web.WebView2). Loader di crate
`webview2-com-sys` sama persis (SHA-256) dengan `build/native/x64/WebView2LoaderStatic.lib` di paket
versi itu. Bila crate diperbarui dan loader-nya berubah, build gagal: cari versi paket NuGet yang
cocok, salin kedua file ini, lalu perbarui `WEBVIEW2_LOADER` di `scripts/licenses.ts`.
