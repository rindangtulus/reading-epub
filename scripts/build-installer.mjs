// `npm run build:installer`: the Windows installer (NSIS), then its size and SHA-256.
//
// With `-- --test` it builds "Purposetakaan Uji" instead: same code and installer, but another
// name and identifier (src-tauri/tauri.installer-test.conf.json), so installing, using and
// removing it never touches the real app, its shortcuts or the user's data. Other arguments go
// to `tauri build`.
//
// Rust puts source paths into the exe (panic messages). They are shortened here, so that the
// released app doesn't carry this computer's user name; the build fails if it still does.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const test = args.includes("--test");
const root = resolve(import.meta.dirname, "..");
const target = join(root, "src-tauri", "target", ...(test ? ["installer-test"] : []));
const release = join(target, "release");
const installers = join(release, "bundle", "nsis");
const cargoHome = process.env.CARGO_HOME ?? join(homedir(), ".cargo");
const rustupHome = process.env.RUSTUP_HOME ?? join(homedir(), ".rustup");

function fail(message) {
  console.error(message);
  process.exit(1);
}

rmSync(installers, { recursive: true, force: true }); // made by this script only
const built = spawnSync(
  "npx",
  ["tauri", "build", ...(test ? ["--config", "src-tauri/tauri.installer-test.conf.json"] : []), ...args.filter((a) => a !== "--test")],
  {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      CARGO_TARGET_DIR: target,
      // Later prefixes win, so the most specific ones come last.
      CARGO_ENCODED_RUSTFLAGS: [
        [homedir(), "home"],
        [rustupHome, "rustup"],
        [cargoHome, "cargo"],
        [root, "app"],
      ]
        .map(([from, to]) => `--remap-path-prefix=${from}=${to}`)
        .join("\x1f"),
    },
  },
);
if (built.status !== 0) fail("Build gagal.");

const exe = readdirSync(release).find((f) => /^Purposetakaan.*\.exe$/.test(f));
if (!exe) fail(`Tidak ada exe di ${release}`);
const bytes = readFileSync(join(release, exe));
for (const path of [homedir(), homedir().replaceAll("\\", "/")]) {
  if (bytes.includes(path, 0, "latin1") || bytes.includes(path, 0, "utf16le")) fail(`${exe} berisi path komputer ini: ${path}`);
}

const files = readdirSync(installers).filter((f) => f.endsWith("-setup.exe"));
if (files.length !== 1) fail(`Diharapkan satu installer di ${installers}, ada ${files.length}`);
const file = join(installers, files[0]);
console.log(`\nInstaller: ${file}`);
console.log(`Ukuran:    ${statSync(file).size.toLocaleString("id-ID")} byte`);
console.log(`SHA-256:   ${createHash("sha256").update(readFileSync(file)).digest("hex")}`);
