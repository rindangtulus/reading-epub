// @vitest-environment node
import { describe, expect, it } from "vitest";
import list from "virtual:third-party-licenses";
import { chooseLicenses, parseExpression, unlistedPackages } from "../../../../scripts/licenses";
import { filterLicenses, type LicenseList } from "./licenseList";

const choose = (text: string, ...usable: string[]) => chooseLicenses(parseExpression(text), (id) => usable.includes(id));

describe("license expressions", () => {
  it("takes one side of OR and both sides of AND", () => {
    expect(choose("MIT OR Apache-2.0", "Apache-2.0")).toEqual(["Apache-2.0"]);
    expect(choose("MIT/Apache-2.0", "MIT", "Apache-2.0")).toEqual(["MIT"]);
    expect(choose("(Apache-2.0 OR MIT) AND BSD-3-Clause", "MIT", "BSD-3-Clause")).toEqual(["MIT", "BSD-3-Clause"]);
    expect(choose("MIT AND GPL-3.0", "MIT")).toBeNull();
    expect(choose("GPL-3.0", "MIT")).toBeNull();
    expect(choose("Apache-2.0 WITH LLVM-exception OR MIT", "Apache-2.0")).toEqual(["Apache-2.0"]);
  });

  it("refuses what it can't read", () => {
    for (const bad of ["", "MIT OR", "(MIT", "MIT)", "MIT Apache-2.0"]) expect(() => parseExpression(bad), bad).toThrow();
  });
});

describe("the app's license list", () => {
  const items = list.groups.flatMap((g) => g.items);
  const named = (name: string) => items.filter((i) => i.name === name);

  it("has a license and its text for every component", () => {
    expect(items.length).toBeGreaterThan(300);
    for (const i of items) {
      expect(i.license, i.name).not.toBe("");
      expect(i.texts.length, i.name).toBeGreaterThan(0);
      for (const t of i.texts) expect(list.texts[t].length, i.name).toBeGreaterThan(50);
    }
  });

  it("names what the app is built from", () => {
    const names = ["Inter", "PT Serif", "PT Sans", "Noto Sans", "Noto Serif", "Montserrat", "Literata", "foliate-js", "zip.js", "fflate", "react", "tauri", "sqlx", "zip", "SQLite"];
    for (const name of names) expect(named(name).length, name).toBeGreaterThan(0);
    // Only tools and tests: not in the app.
    for (const name of ["vitest", "typescript", "tauri-build"]) expect(named(name), name).toEqual([]);
  });

  it("says where the source of MPL-2.0 crates is", () => {
    const mpl = items.filter((i) => i.license === "MPL-2.0");
    expect(mpl.map((i) => i.name)).toContain("cssparser");
    for (const i of mpl) {
      expect(i.source).toBe(`https://crates.io/crates/${i.name}/${i.version}`);
      expect(i.note).toContain("Kode sumbernya");
      expect(i.texts.some((t) => list.texts[t].includes("Mozilla Public License"))).toBe(true);
    }
  });

  it("has Microsoft's own license for the WebView2 loader", () => {
    const [loader] = named("Microsoft Edge WebView2 Loader");
    expect(loader?.version).toMatch(/^1\.0\./);
    expect(loader?.note).toBeUndefined();
    expect(list.texts[loader!.texts[0]]).toMatch(/^Copyright \(C\) Microsoft Corporation/);
    expect(loader!.texts.some((t) => list.texts[t].startsWith("NOTICES AND INFORMATION"))).toBe(true);
  });

  it("notices a bundled package that isn't listed", () => {
    const ids = ["C:\\x\\node_modules\\react\\index.js", "/x/node_modules/@dnd-kit/core/dist/a.js", "/x/src/main.tsx"];
    expect(unlistedPackages(ids, list)).toEqual([]);
    expect(unlistedPackages([...ids, "/x/node_modules/@baru/paket/a.js"], list)).toEqual(["@baru/paket"]);
  });
});

describe("filterLicenses", () => {
  const small: LicenseList = {
    groups: [
      { title: "A", items: [{ name: "Inter", version: null, license: "OFL-1.1", texts: [0] }] },
      { title: "B", items: [{ name: "react", version: "19", license: "MIT", texts: [0] }] },
    ],
    texts: ["x"],
  };
  it("finds by name and by license, and drops empty groups", () => {
    expect(filterLicenses(small, "  ")).toHaveLength(2);
    expect(filterLicenses(small, "REACT").map((g) => g.title)).toEqual(["B"]);
    expect(filterLicenses(small, "ofl").map((g) => g.title)).toEqual(["A"]);
    expect(filterLicenses(small, "tidak ada")).toEqual([]);
  });
});
