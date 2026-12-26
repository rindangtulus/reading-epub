// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Every source file of the app, without tests and vendored code. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "vendor" ? [] : sources(path);
    return /\.(tsx?|rs|html)$/.test(e.name) && !/(\.test\.tsx?|_tests\.rs)$/.test(e.name) ? [path] : [];
  });
}

describe("UI text", () => {
  it("promises nothing that isn't there", () => {
    const files = [...sources("src"), ...sources("src-tauri/src"), "index.html"];
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((f) => /segera hadir|coming soon/i.test(readFileSync(f, "utf8")))).toEqual([]);
  });

  it("names the app only through src/app-name.txt", () => {
    const files = [...sources("src"), ...sources("src-tauri/src")].filter((f) => !/app_?name\.(ts|rs)$/i.test(f));
    const named = files.filter((f) => /["'`>][^"'`\n]*Purposetakaan/.test(readFileSync(f, "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "")));
    expect(named).toEqual([]);
  });
});
