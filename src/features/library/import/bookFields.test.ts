import { describe, expect, it } from "vitest";
import {
  bookFieldsFrom,
  lengthEstimate,
  normalizeDate,
  pickSeries,
  titleFromFileName,
} from "./bookFields";

describe("titleFromFileName", () => {
  it("strips folders and the extension", () => {
    expect(titleFromFileName("C:\\Buku\\Bumi Manusia.epub")).toBe("Bumi Manusia");
    expect(titleFromFileName("/home/a/b/Novel.EPUB")).toBe("Novel");
  });
});

describe("lengthEstimate", () => {
  it("sums linear sections only", () => {
    expect(
      lengthEstimate([
        { id: 1, size: 1000 },
        { id: 2, size: 500, linear: "no" },
        { id: 3, size: 250, linear: "yes" },
        { id: 4 },
      ]),
    ).toBe(1250);
  });
});

describe("pickSeries", () => {
  it("handles EPUB 3 arrays, Calibre objects and nameless objects", () => {
    expect(pickSeries([{ name: "Tetralogi Buru", position: "2" }])).toEqual({
      name: "Tetralogi Buru",
      index: 2,
    });
    expect(pickSeries({ name: "Harry Potter", position: 3 })).toEqual({ name: "Harry Potter", index: 3 });
    expect(pickSeries({ name: undefined, position: NaN })).toBeNull();
    expect(pickSeries([{ name: { en: "Saga" }, position: "2.2.1" }])).toEqual({ name: "Saga", index: 2.2 });
    expect(pickSeries([{ name: "Tanpa nomor" }])).toEqual({ name: "Tanpa nomor", index: null });
    expect(pickSeries(null)).toBeNull();
  });
});

describe("normalizeDate", () => {
  it("shortens ISO datetimes and keeps other text", () => {
    expect(normalizeDate("2005-03-01T00:00:00Z")).toBe("2005-03-01");
    expect(normalizeDate("1980")).toBe("1980");
    expect(normalizeDate(" Maret 1980 ")).toBe("Maret 1980");
    expect(normalizeDate("  ")).toBeNull();
  });
});

describe("bookFieldsFrom", () => {
  it("maps foliate metadata to columns", () => {
    const fields = bookFieldsFrom(
      {
        title: { id: "Bumi Manusia" },
        author: [{ name: "Pramoedya Ananta Toer" }, "Pramoedya Ananta Toer"],
        publisher: [{ name: "Hasta Mitra" }],
        language: ["id", "en"],
        published: "1980-08-25T00:00:00Z",
        description: "  <p>Novel</p> ",
        belongsTo: { series: [{ name: "Tetralogi Buru", position: "1" }] },
      },
      [{ id: 1, size: 300 }],
      "bumi.epub",
    );
    expect(fields).toEqual({
      title: "Bumi Manusia",
      author: "Pramoedya Ananta Toer",
      description: "<p>Novel</p>",
      publisher: "Hasta Mitra",
      language: "id",
      published_date: "1980-08-25",
      series: "Tetralogi Buru",
      series_index: 1,
      length_estimate: 300,
    });
  });

  it("falls back to the file name and nulls for empty metadata", () => {
    const fields = bookFieldsFrom(undefined, [], "D:/x/Catatan Harian.epub");
    expect(fields.title).toBe("Catatan Harian");
    expect(fields.author).toBeNull();
    expect(fields.language).toBeNull();
    expect(fields.length_estimate).toBe(0);
  });
});
