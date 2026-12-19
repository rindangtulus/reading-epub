# tauri-plugin-persisted-scope (fork kecil)

- Sumber: crates.io `tauri-plugin-persisted-scope` **2.5.0**, dari
  https://github.com/tauri-apps/plugins-workspace folder `plugins/persisted-scope`,
  commit `f1718bfee399f8ec865f2dad418346c6a0804b05` (dari `.cargo_vcs_info.json` paket crates.io).
- Lisensi: Apache-2.0 OR MIT. File lisensi asli disimpan di folder ini (`LICENSE_APACHE-2.0`,
  `LICENSE_MIT`, `LICENSE.spdx`).
- Dipakai lewat path dependency di `src-tauri/Cargo.toml`. `publish = false`.

## Kenapa di-fork

Versi asli selalu menyimpan scope di `<app data>/.persisted-scope` dan tidak bisa diatur.
Profil data aplikasi (`READING_EPUB_PROFILE`, mis. `test` untuk uji otomatis) butuh scope sendiri
di samping database-nya, supaya uji tidak pernah membaca atau menimpa folder yang sudah diizinkan
user di profil utama. Plugin asli tidak punya opsi untuk itu.

## Yang diubah

Hanya `src/lib.rs` (cari komentar `reading-epub fork`):

1. Import `path::Path` → `path::{Path, PathBuf}`.
2. Fungsi baru `pub fn init_in_subdir<R>(subdir: Option<PathBuf>)`: isi `init()` versi asli
   dipindah ke sini, closure `.setup(...)` jadi `move`, dan `app_data_dir()` di-`join` dengan
   `subdir` bila ada. File state jadi `<app data>/<subdir>/.persisted-scope`.
3. `init()` sekarang hanya memanggil `init_in_subdir(None)`, jadi lokasinya sama persis dengan
   versi asli dan format bincode tidak berubah. Profil utama tetap membaca file scope lama.

Selain itu:
- `Cargo.toml` ditulis ulang: hanya `[package]` (nama sama, `publish = false`),
  `[dependencies]` dan `[features]` yang dibutuhkan, tanpa pengaturan workspace upstream.
- `README.md`, `SECURITY.md`, `CHANGELOG.md`, `Cargo.lock` dari paket asli tidak disalin.

Lihat diff lengkap terhadap versi asli:

```sh
U=$(ls -d ~/.cargo/registry/src/*/tauri-plugin-persisted-scope-2.5.0)
diff -u "$U/src/lib.rs" src-tauri/plugins/tauri-plugin-persisted-scope/src/lib.rs
```

(Paket asli ada di cache cargo setelah sekali `cargo fetch` dengan dependency versi crates.io.)

## Saat plugin asli di-update

1. Cek CHANGELOG upstream. Bila versi baru sudah bisa mengatur lokasi file scope, pertimbangkan
   kembali ke versi crates.io dan hapus fork ini.
2. Ambil sumber versi baru, mis. sementara ganti dependency di `src-tauri/Cargo.toml` ke
   `tauri-plugin-persisted-scope = "<versi>"` lalu `cargo fetch`, atau salin dari repo
   plugins-workspace di tag versi itu.
3. Salin `src/lib.rs` versi baru ke folder ini, lalu terapkan ulang perubahan di atas.
4. Samakan `[dependencies]` dan `[features]` di `Cargo.toml` dengan upstream; perbarui versi
   di `[package]`.
5. Perbarui versi dan hash commit di bagian atas file ini. Ganti file lisensi bila berubah.
6. Kembalikan dependency di `src-tauri/Cargo.toml` ke path fork, lalu jalankan `cargo test`
   dan `npm run tauri:test`. Pastikan scope tersimpan di `profiles/test/.persisted-scope`.
7. Jalankan app sekali di profil utama dan pastikan folder yang sudah diizinkan sebelumnya
   masih bisa dibaca tanpa impor ulang.
