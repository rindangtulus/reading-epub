import { describe, expect, it } from "vitest";
import {
  estimatePages,
  formatDate,
  formatFileSize,
  formatSeries,
  languageName,
  publishedYear,
  readActionLabel,
  readActions,
} from "./bookInfo";

describe("bookInfo", () => {
  it("formats series", () => {
    expect(formatSeries("Tetralogi Buru", 2)).toBe("Tetralogi Buru · #2");
    expect(formatSeries("Saga", 2.5)).toBe("Saga · #2,5");
    expect(formatSeries("Saga", null)).toBe("Saga");
    expect(formatSeries(null, 1)).toBeNull();
  });

  it("formats file sizes", () => {
    expect(formatFileSize(0)).toBeNull();
    expect(formatFileSize(900)).toBe("900 B");
    expect(formatFileSize(820 * 1024)).toBe("820 KB");
    expect(formatFileSize(1.25 * 1024 * 1024)).toBe("1,3 MB");
  });

  it("estimates pages", () => {
    expect(estimatePages(0)).toBeNull();
    expect(estimatePages(100)).toBe("± 1 halaman");
    expect(estimatePages(2600 * 320)).toBe("± 320 halaman");
    expect(estimatePages(2600 * 1500)).toBe("± 1.500 halaman");
  });

  it("names languages in Indonesian", () => {
    expect(languageName("id")).toBe("Indonesia");
    expect(languageName("en")).toBe("Inggris");
    expect(languageName("en-US")).toMatch(/^Inggris/);
    expect(languageName("not a code")).toBe("not a code");
    expect(languageName(null)).toBeNull();
  });

  it("extracts the publication year", () => {
    expect(publishedYear("2021-04-05")).toBe("2021");
    expect(publishedYear("Maret 1980")).toBe("1980");
    expect(publishedYear("musim semi")).toBe("musim semi");
    expect(publishedYear(" ")).toBeNull();
  });

  it("formats dates and the read button", () => {
    expect(formatDate("2026-12-19T13:47:07.817Z")).toMatch(/Desember 2026/);
    expect(formatDate(null)).toBeNull();
    expect(readActionLabel(0)).toBe("Baca sekarang");
    expect(readActionLabel(0.456)).toBe("Lanjutkan membaca · 45%");
    expect(readActionLabel(0.001)).toBe("Lanjutkan membaca · 1%");
  });

  it("offers continue / restart, or 'Baca lagi' once the book is finished", () => {
    expect(readActions(0)).toEqual({ primary: { label: "Baca sekarang", kind: "continue" }, secondary: null });
    expect(readActions(0.45)).toEqual({
      primary: { label: "Lanjutkan membaca · 45%", kind: "continue" },
      secondary: { label: "Mulai dari awal", kind: "restart" },
    });
    expect(readActions(1)).toEqual({
      primary: { label: "Baca lagi", kind: "again" },
      secondary: { label: "Buka halaman terakhir", kind: "continue" },
    });
  });
});
