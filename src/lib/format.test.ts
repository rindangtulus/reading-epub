import { describe, expect, it } from "vitest";
import { formatCount } from "./format";

describe("formatCount", () => {
  it("groups thousands the Indonesian way", () => {
    expect(formatCount(7)).toBe("7");
    expect(formatCount(1000)).toBe("1.000");
    expect(formatCount(2053)).toBe("2.053");
    expect(formatCount(1234567)).toBe("1.234.567");
  });
});
