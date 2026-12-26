/**
 * The licenses of everything that ships in the app (Pengaturan > Tentang), collected at build time
 * from what is really used: npm packages (package-lock.json), Rust crates (cargo metadata), fonts
 * and vendored libraries. Works offline. Throws when something has no license text or a license
 * that isn't in ALLOWED: a new dependency then needs a decision first.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import type { LicenseItem, LicenseList } from "../src/features/settings/licenses/licenseList.ts";

/** Licenses that may ship with the app. */
const ALLOWED = new Set([
  "0BSD",
  "Apache-2.0",
  "BSD-3-Clause",
  "BSL-1.0",
  "CC0-1.0",
  "CDLA-Permissive-2.0",
  "ISC",
  "MIT",
  "MIT-0",
  "MPL-2.0",
  "OFL-1.1",
  "Unicode-3.0",
  "Unlicense",
  "Zlib",
]);

/** npm packages that are only needed to build, but whose output is part of the app. */
const BUILD_PACKAGES_IN_OUTPUT: ReadonlyArray<{ name: string; note: string }> = [
  { name: "tailwindcss", note: "Gaya dasar (CSS) di hasil build." },
  { name: "vite", note: "Kode pemuat modul di hasil build." },
];

const FONT_NAMES: Readonly<Record<string, string>> = {
  literata: "Literata",
  montserrat: "Montserrat",
  "noto-sans": "Noto Sans",
  "noto-serif": "Noto Serif",
  "pt-sans": "PT Sans",
  "pt-serif": "PT Serif",
};

const LICENSE_FILE = /^(licen[cs]e|copying|copyright|notice|unlicense)/i;

/**
 * The official NuGet package whose loader (build/native/x64/WebView2LoaderStatic.lib) is the one in
 * the webview2-com-sys crate, byte for byte. Its license files are in licenses/webview2.
 */
const WEBVIEW2_LOADER = {
  version: "1.0.3800.47",
  sha256: "89c6b872783b8f6c3cedbff618adb42082d455c615453ae10cfc753f1e8f25d8",
};

const sha256 = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

/** Shorter than this is no text at all ("MIT OR Apache-2.0"). */
const SHORT_TEXT = 60;
/** The shortest license in ALLOWED (0BSD) is longer than this. */
const FULL_TEXT = 500;

const readText = (path: string) => readFileSync(path, "utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();

// ---- SPDX expressions ------------------------------------------------------------------------

type Expression = { id: string } | { op: "AND" | "OR"; parts: Expression[] };

/** Parses an SPDX expression ("(MIT OR Apache-2.0) AND Unicode-3.0"); "MIT/Apache-2.0" is an old "OR". */
export function parseExpression(text: string): Expression {
  const tokens = text.replace(/\//g, " OR ").match(/\(|\)|[^\s()]+/g) ?? [];
  let at = 0;
  const primary = (): Expression => {
    const token = tokens[at++];
    if (token === "(") {
      const inner = either();
      if (tokens[at++] !== ")") throw new Error(`license expression: ${text}`);
      return inner;
    }
    if (!token || token === ")" || token === "OR" || token === "AND") throw new Error(`license expression: ${text}`);
    if (tokens[at] !== "WITH") return { id: token };
    at += 2; // "Apache-2.0 WITH LLVM-exception": an exception only gives more rights
    return { id: token };
  };
  const list = (op: "AND" | "OR", next: () => Expression) => (): Expression => {
    const parts = [next()];
    while (tokens[at] === op) {
      at += 1;
      parts.push(next());
    }
    return parts.length === 1 ? parts[0] : { op, parts };
  };
  const either = list("OR", list("AND", primary));
  const result = either();
  if (at !== tokens.length) throw new Error(`license expression: ${text}`);
  return result;
}

/** The licenses to go by when only `usable` ones count; null when that isn't possible. */
export function chooseLicenses(e: Expression, usable: (id: string) => boolean): string[] | null {
  if ("id" in e) return usable(e.id) ? [e.id] : null;
  const parts = e.parts.map((p) => chooseLicenses(p, usable));
  if (e.op === "OR") return parts.find((p) => p !== null) ?? null;
  return parts.every((p) => p !== null) ? [...new Set(parts.flat())] : null;
}

// ---- Collecting ------------------------------------------------------------------------------

interface Package {
  name: string;
  version: string | null;
  /** SPDX expression from the package itself. */
  license: string | null;
  dir: string | null;
  authors?: readonly string[];
  source?: string;
  note?: string;
}

class Collector {
  readonly texts: string[] = [];
  private readonly byText = new Map<string, number>();
  private readonly problems: string[] = [];
  private readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  text(content: string): number {
    const key = content.replace(/\s+/g, " ");
    const known = this.byText.get(key);
    if (known !== undefined) return known;
    this.byText.set(key, this.texts.length);
    return this.texts.push(content) - 1;
  }

  item(p: Package, files = p.dir ? licenseFiles(p.dir) : []): LicenseItem {
    const label = `${p.name}${p.version ? ` ${p.version}` : ""}`;
    const item: LicenseItem = { name: p.name, version: p.version, license: p.license ?? "", texts: [] };
    if (p.source) item.source = p.source;
    if (p.note) item.note = p.note;
    if (!p.license) {
      this.problems.push(`${label}: no license named`);
      return item;
    }
    const expression = parseExpression(p.license);
    const chosen = chooseLicenses(expression, (id) => ALLOWED.has(id));
    if (!chosen) {
      this.problems.push(`${label}: license "${p.license}" is not in ALLOWED (scripts/licenses.ts)`);
      return item;
    }
    if (chosen.includes("MPL-2.0")) {
      item.note = [item.note, "Kode sumbernya tersedia di alamat di bawah, dengan lisensi MPL-2.0."].filter(Boolean).join(" ");
    }
    const texts = files.map((f) => ownLicense(readText(f))).filter((t) => t.length >= SHORT_TEXT);
    item.texts = [...new Set(texts.map((t) => this.text(t)))];
    // No file, or only one that points to the licenses by name.
    if (!texts.some((t) => t.length >= FULL_TEXT)) {
      const standard = chooseLicenses(expression, (id) => ALLOWED.has(id) && existsSync(this.spdx(id)));
      if (!standard) {
        this.problems.push(`${label}: no license file, and no text for "${p.license}" in licenses/spdx`);
        return item;
      }
      const holder = p.authors?.length ? p.authors.map((a) => a.replace(/\s*<[^>]*>/, "")).join(", ") : `the ${p.name} authors`;
      item.texts.push(...standard.map((id) => this.text(standardText(readText(this.spdx(id)), holder))));
      item.note = [item.note, "Paket ini tidak menyertakan teks lisensinya; ini teks standarnya."].filter(Boolean).join(" ");
    }
    return item;
  }

  problem(text: string) {
    this.problems.push(text);
  }

  finish(groups: LicenseList["groups"]): LicenseList {
    if (this.problems.length) {
      throw new Error(`Third-party licenses are incomplete:\n- ${this.problems.join("\n- ")}`);
    }
    return { groups, texts: this.texts };
  }

  private spdx(id: string) {
    return join(this.root, "licenses", "spdx", `${id}.txt`);
  }
}

/** Without the licenses of a tool's own bundled dependencies (vite's file lists hundreds). */
const ownLicense = (text: string) => text.split(/^#+ Licenses of bundled dependencies/m)[0].trim();

/** A standard text with the copyright line filled in. */
const standardText = (text: string, holder: string) =>
  text.replace(/^Copyright \(c\) <year> <(?:owner|copyright holders)>\.?[ \t]*$/m, `Copyright (c) ${holder}`);

function licenseFiles(dir: string): string[] {
  const own = readdirSync(dir).filter((n) => LICENSE_FILE.test(n) && !/\.(spdx|rs|js|ts|html)$/i.test(n));
  return own
    .sort()
    .map((n) => join(dir, n))
    .flatMap((path) => (statSync(path).isDirectory() ? readdirSync(path).sort().map((n) => join(path, n)) : [path]))
    .filter((path) => statSync(path).isFile());
}

interface LockPackage {
  version: string;
  license?: string;
  dev?: boolean;
}

const packageName = (path: string) => path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length);

/** The authors a package names: "Name <mail>" or { name }, one or several. */
function npmAuthors(dir: string): string[] {
  type Person = string | { name?: string };
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { author?: Person; authors?: Person[] };
  return [...(pkg.authors ?? []), ...(pkg.author ? [pkg.author] : [])]
    .map((p) => (typeof p === "string" ? p : (p.name ?? "")))
    .filter(Boolean);
}

/** The npm packages in the app: what package.json's dependencies bring, plus build output. */
function npmPackages(root: string): Package[] {
  const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8")) as { packages: Record<string, LockPackage> };
  const extra = new Map(BUILD_PACKAGES_IN_OUTPUT.map((p) => [p.name, p.note]));
  return Object.entries(lock.packages)
    .filter(([path, p]) => path && (!p.dev || (path === `node_modules/${packageName(path)}` && extra.has(packageName(path)))))
    .map(([path, p]) => ({
      name: packageName(path),
      version: p.version,
      license: p.license ?? null,
      dir: join(root, path),
      authors: npmAuthors(join(root, path)),
      note: p.dev ? extra.get(packageName(path)) : undefined,
    }));
}

interface CargoMetadata {
  packages: Array<{
    id: string;
    name: string;
    version: string;
    license: string | null;
    license_file: string | null;
    manifest_path: string;
    authors: string[];
    repository: string | null;
    source: string | null;
  }>;
  resolve: { root: string; nodes: Array<{ id: string; deps: Array<{ pkg: string; dep_kinds: Array<{ kind: string | null }> }> }> };
}

/** From CARGO, the PATH, or rustup's usual place (a terminal opened before Rust was installed). */
function cargoTool(name: "cargo" | "rustc"): string {
  if (name === "cargo" && process.env.CARGO) return process.env.CARGO;
  const usual = join(homedir(), ".cargo", "bin", process.platform === "win32" ? `${name}.exe` : name);
  return existsSync(usual) ? usual : name;
}

/** The crates linked into the app for `triple`: normal dependencies, not build tools or tests. */
function rustCrates(root: string, triple: string): Package[] {
  const args = ["metadata", "--format-version", "1", "--locked", "--offline", "--filter-platform", triple];
  const meta = JSON.parse(
    execFileSync(cargoTool("cargo"), args, { cwd: join(root, "src-tauri"), encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] }),
  ) as CargoMetadata;
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const dep of nodes.get(id)?.deps ?? []) if (dep.dep_kinds.some((k) => k.kind === null)) visit(dep.pkg);
  };
  visit(meta.resolve.root);
  seen.delete(meta.resolve.root);
  return meta.packages
    .filter((p) => seen.has(p.id))
    .map((p) => ({
      name: p.name,
      version: p.version,
      license: p.license,
      dir: dirname(p.manifest_path),
      authors: p.authors,
      source: p.license?.includes("MPL-2.0") ? `https://crates.io/crates/${p.name}/${p.version}` : (p.repository ?? undefined),
      // A path dependency: this project's own changed copy.
      note: p.source === null ? "Dimodifikasi untuk app ini (perubahan dicatat di VENDOR.md)." : undefined,
    }));
}

function targetTriple(): string {
  const fromTauri = process.env.TAURI_ENV_TARGET_TRIPLE;
  if (fromTauri) return fromTauri;
  const host = /^host: (.+)$/m.exec(execFileSync(cargoTool("rustc"), ["-vV"], { encoding: "utf8" }))?.[1];
  if (!host) throw new Error("rustc -vV names no host");
  return host.trim();
}

const byName = (a: LicenseItem, b: LicenseItem) => a.name.localeCompare(b.name, "en") || (a.version ?? "").localeCompare(b.version ?? "");

export function collectLicenses(root: string, triple = targetTriple()): LicenseList {
  const c = new Collector(root);
  const npm = npmPackages(root).map((p) => c.item(p));
  const isFont = (i: LicenseItem) => i.name.startsWith("@fontsource");

  const fontsDir = join(root, "src", "assets", "fonts");
  const fonts = readdirSync(fontsDir)
    .filter((n) => statSync(join(fontsDir, n)).isDirectory())
    .map((n) => c.item({ name: FONT_NAMES[n] ?? n, version: null, license: "OFL-1.1", dir: null }, [join(fontsDir, n, "OFL.txt")]));
  const inter = npm.filter(isFont).map((i) => ({ ...i, name: "Inter" }));

  const foliate = join(root, "src", "vendor", "foliate-js");
  const vendored = [
    c.item({ name: "foliate-js", version: null, license: "MIT", dir: null, source: "https://github.com/johnfactotum/foliate-js" }, [join(foliate, "LICENSE")]),
    c.item({ name: "zip.js", version: null, license: "BSD-3-Clause", dir: null, source: "https://github.com/gildas-lormeau/zip.js" }, [
      join(foliate, "vendor", "LICENSE-zip.js.txt"),
    ]),
    c.item({ name: "fflate", version: null, license: "MIT", dir: null, source: "https://github.com/101arrowz/fflate" }, [
      join(foliate, "vendor", "LICENSE-fflate.txt"),
    ]),
  ];

  const crates = rustCrates(root, triple);
  const rust = crates.map((p) => c.item(p));
  // Shipped inside crates or by the compiler, so no package manager lists them.
  const other: LicenseItem[] = [
    {
      name: "SQLite",
      version: null,
      license: "Domain publik",
      source: "https://www.sqlite.org/copyright.html",
      texts: [c.text("SQLite is in the public domain and does not require a license.\n\nAll of the code and documentation in SQLite has been dedicated to the public domain by the authors.")],
    },
    c.item({
      name: "Pustaka standar Rust",
      version: null,
      license: "MIT OR Apache-2.0",
      dir: null,
      authors: ["The Rust Project contributors"],
      source: "https://github.com/rust-lang/rust",
    }),
  ];
  if (triple.includes("windows")) {
    // Linked into the app from the webview2-com-sys crate, which doesn't ship its license.
    const dir = crates.find((p) => p.name === "webview2-com-sys")?.dir;
    const loader = dir ? join(dir, "x64", "WebView2LoaderStatic.lib") : null;
    if (!loader || !existsSync(loader) || sha256(loader) !== WEBVIEW2_LOADER.sha256) {
      c.problem(`WebView2 Loader is not the one of SDK ${WEBVIEW2_LOADER.version} any more: see licenses/README.md`);
    }
    other.push(
      c.item(
        {
          name: "Microsoft Edge WebView2 Loader",
          version: WEBVIEW2_LOADER.version,
          license: "BSD-3-Clause",
          dir: null,
          source: `https://www.nuget.org/packages/Microsoft.Web.WebView2/${WEBVIEW2_LOADER.version}`,
        },
        ["LICENSE.txt", "NOTICE.txt"].map((f) => join(root, "licenses", "webview2", f)),
      ),
    );
  }
  for (const item of other) delete item.note;

  return c.finish([
    { title: "Font", items: [...fonts, ...inter].sort(byName) },
    { title: "Library pembaca buku", items: vendored },
    { title: "Paket npm", items: npm.filter((i) => !isFont(i)).sort(byName) },
    { title: "Crate Rust", items: rust.sort(byName) },
    { title: "Komponen lain", items: other },
  ]);
}

/** The npm packages of bundled modules (by their ids) that the list doesn't name. */
export function unlistedPackages(moduleIds: Iterable<string>, list: LicenseList): string[] {
  const names = new Set(list.groups.flatMap((g) => g.items.map((i) => i.name)));
  names.add("@fontsource-variable/inter"); // listed as "Inter"
  const missing = new Set<string>();
  for (const id of moduleIds) {
    const path = id.replace(/\\/g, "/");
    const at = path.lastIndexOf("/node_modules/");
    if (at < 0) continue;
    const parts = path.slice(at + "/node_modules/".length).split("/");
    const name = parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0];
    if (!names.has(name)) missing.add(name);
  }
  return [...missing].sort();
}

