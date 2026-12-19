# Fork: tauri-plugin-persisted-scope

Source: crates.io `tauri-plugin-persisted-scope` 2.5.0
(https://github.com/tauri-apps/plugins-workspace, `plugins/persisted-scope`).
License: Apache-2.0 OR MIT (files kept: `LICENSE_APACHE-2.0`, `LICENSE_MIT`, `LICENSE.spdx`).

## Why

Upstream always stores the scope in `<app data>/.persisted-scope`. The app's data profiles
(`READING_EPUB_PROFILE`, e.g. `test` for automated tests) need their own scope next to their own
database, so test runs never read or rewrite the user's granted folders.

## The only change (`src/lib.rs`)

- New `init_in_subdir(subdir: Option<PathBuf>)`: the state files go to `<app data>/<subdir>/`.
- `init()` calls `init_in_subdir(None)`, i.e. upstream's location, so the default profile keeps
  reading the existing `.persisted-scope` file unchanged (same bincode format).

## Updating

1. Copy `src/lib.rs` from the new upstream version over this one.
2. Re-apply the change above (search for "reading-epub fork").
3. Sync `Cargo.toml` dependencies with upstream's, then `cargo test` and run the app once in the
   default and the test profile.
