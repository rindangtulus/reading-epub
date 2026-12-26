// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_NAME } from "./appName";

const read = (path: string) => readFileSync(path, "utf8");
const conf = JSON.parse(read("src-tauri/tauri.conf.json"));

describe("release", () => {
  it("has one version everywhere", () => {
    const { version } = JSON.parse(read("package.json")) as { version: string };
    const lock = JSON.parse(read("package-lock.json"));
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(lock.version).toBe(version);
    expect(lock.packages[""].version).toBe(version);
    expect(conf.version).toBe(version);
    expect(/^\[package\][^[]*?^version = "([^"]*)"/ms.exec(read("src-tauri/Cargo.toml"))?.[1]).toBe(version);
    expect(/^name = "reading-epub"\r?\nversion = "(.*)"/m.exec(read("src-tauri/Cargo.lock"))?.[1]).toBe(version);
    expect(read("CHANGELOG.md")).toContain(`## [${version}]`);
  });

  it("installs under the app's name, with the data where it always was", () => {
    expect(conf.productName).toBe(APP_NAME);
    expect(conf.mainBinaryName).toBe(APP_NAME);
    expect(conf.identifier).toBe("com.rindang.readingepub");
  });

  it("has an installer for the current user, without administrator rights", () => {
    expect(conf.bundle.targets).toEqual(["nsis"]);
    expect(conf.bundle.windows.nsis.installMode).toBe("currentUser");
    expect(conf.bundle.windows.webviewInstallMode.type).toBe("embedBootstrapper");
  });

  it("never offers to delete data when it installs over an older version", () => {
    const hooks = read("src-tauri/nsis/hooks.nsh");
    expect(hooks).toMatch(/PREUNINSTALL\s+\$\{If\} \$EXEDIR == \$INSTDIR\s+StrCpy \$DeleteAppDataCheckboxState 0/);
    expect(hooks).toMatch(/Function un\.AppGuiInit[\s\S]*?\$EXEDIR == \$INSTDIR[\s\S]*?StrCpy \$PassiveMode 1/);
  });

  it("keeps the test installer away from the user's app and data", () => {
    const test = JSON.parse(read("src-tauri/tauri.installer-test.conf.json"));
    expect(test.identifier).not.toBe(conf.identifier);
    expect(test.productName).not.toBe(conf.productName);
  });
});
