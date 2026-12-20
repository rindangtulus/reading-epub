import { describe, expect, it } from "vitest";
import { displayUrl } from "./ExternalLinkToast";

describe("displayUrl", () => {
  it("shows the link on one line, cut when very long", () => {
    expect(displayUrl("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(displayUrl("  mailto:redaksi@example.com\n")).toBe("mailto:redaksi@example.com");
    expect(displayUrl("https://a.example/\n  x")).toBe("https://a.example/ x");
    const long = `https://a.example/${"x".repeat(400)}`;
    expect(displayUrl(long)).toHaveLength(300);
    expect(displayUrl(long).endsWith("…")).toBe(true);
  });
});
