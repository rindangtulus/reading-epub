import { describe, expect, it } from "vitest";
import { APP_THEME_OPTIONS, DEFAULT_APP_THEME, isAppTheme, resolveAppTheme } from "./appTheme";
import { THEME_IDS } from "./reading/themes";

describe("app theme", () => {
  it("follows the reading theme by default", () => {
    expect(DEFAULT_APP_THEME).toBe("follow");
    for (const reading of THEME_IDS) expect(resolveAppTheme("follow", reading)).toBe(reading);
  });

  it("keeps its own theme whatever the reading theme is", () => {
    for (const own of THEME_IDS) for (const reading of THEME_IDS) expect(resolveAppTheme(own, reading)).toBe(own);
  });

  it("offers every theme and ignores a broken stored value", () => {
    expect(APP_THEME_OPTIONS.map((o) => o.label)).toEqual(["Ikut tema baca", "Terang", "Sepia", "Gelap"]);
    expect(APP_THEME_OPTIONS.every((o) => isAppTheme(o.value))).toBe(true);
    expect(isAppTheme("blue")).toBe(false);
    expect(isAppTheme(null)).toBe(false);
  });
});
