import { describe, expect, it } from "vitest";
import { modKey, modShortcut } from "./platform";

describe("shortcut text", () => {
  it("is Ctrl on Windows and Linux, ⌘ on a Mac", () => {
    expect(modKey(false)).toBe("Ctrl");
    expect(modKey(true)).toBe("⌘");
    expect(modShortcut("O", false)).toBe("Ctrl+O");
    expect(modShortcut("Enter", true)).toBe("⌘+Enter");
  });
});
