import { describe, expect, it } from "vitest";
import {
  DARK_TEXT,
  LIGHT_TEXT,
  colorFromText,
  contrastRatio,
  dominantColor,
  fromHex,
  readableTextColor,
  toHex,
} from "./color";

const pixels = (...colors: Array<[number, number, number, number?]>) =>
  colors.flatMap(([r, g, b, a = 255]) => [r, g, b, a]);

describe("hex conversion", () => {
  it("round-trips", () => {
    expect(toHex(fromHex("#3BA9D3"))).toBe("#3ba9d3");
    expect(fromHex("1c1c1e")).toEqual([28, 28, 30]);
  });
  it("rejects invalid input", () => {
    expect(() => fromHex("#fff")).toThrow();
  });
});

describe("contrast", () => {
  it("matches WCAG extremes", () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrastRatio([10, 20, 30], [10, 20, 30])).toBe(1);
  });
  it("picks white text on dark and dark text on light backgrounds", () => {
    expect(readableTextColor("#2B1D14")).toBe(LIGHT_TEXT);
    expect(readableTextColor("#1C1C1E")).toBe(LIGHT_TEXT);
    expect(readableTextColor("#F4ECD8")).toBe(DARK_TEXT);
    expect(readableTextColor("#FFFF00")).toBe(DARK_TEXT);
  });
});

describe("dominantColor", () => {
  it("returns null without opaque pixels", () => {
    expect(dominantColor([])).toBeNull();
    expect(dominantColor(pixels([255, 0, 0, 0]))).toBeNull();
  });
  it("prefers a colorful area over a slightly larger white margin", () => {
    const white = Array.from({ length: 12 }, () => [255, 255, 255] as [number, number, number]);
    const red = Array.from({ length: 10 }, () => [200, 30, 30] as [number, number, number]);
    expect(dominantColor(pixels(...white, ...red))).toBe("#c81e1e");
  });
  it("still returns grey for a mostly grey cover", () => {
    const grey = Array.from({ length: 20 }, () => [120, 120, 120] as [number, number, number]);
    expect(dominantColor(pixels(...grey, [200, 30, 30]))).toBe("#787878");
  });
});

describe("colorFromText", () => {
  it("is stable and valid", () => {
    const c = colorFromText("Laskar Pelangi");
    expect(c).toMatch(/^#[0-9a-f]{6}$/);
    expect(colorFromText("Laskar Pelangi")).toBe(c);
    expect(colorFromText("Bumi Manusia")).not.toBe(c);
  });
  it("is dark enough for white text", () => {
    for (let i = 0; i < 500; i++) {
      expect(readableTextColor(colorFromText(`Buku ${i}`))).toBe(LIGHT_TEXT);
    }
  });
});
