// `npm run tauri:test`: runs `tauri dev` with the isolated "test" data profile (CLAUDE.md,
// "Pengujian"). Database, covers, fs scope and WebView data live under profiles/test/, the dev
// server uses port 1430 and Cargo builds into target/test-profile, so this can run next to the
// user's own `npm run tauri dev` without touching their Library or locking their executable.
// It also enables the test-only hooks (cargo feature `test-hooks`, VITE_TEST_HOOKS=1): imports
// without native dialogs, see src-tauri/src/test_hooks.rs and src/lib/testHooks.ts.
import { spawn } from "node:child_process";

const env = {
  ...process.env,
  READING_EPUB_PROFILE: process.env.READING_EPUB_PROFILE || "test",
  READING_EPUB_DEV_PORT: "1430",
  CARGO_TARGET_DIR: "target/test-profile",
  VITE_TEST_HOOKS: "1",
};

const child = spawn("npx", ["tauri", "dev", "--config", "src-tauri/tauri.test.conf.json", "--features", "test-hooks", ...process.argv.slice(2)], {
  stdio: "inherit",
  env,
  shell: process.platform === "win32",
});
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
