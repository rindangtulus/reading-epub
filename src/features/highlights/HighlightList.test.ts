import { describe, expect, it } from "vitest";
import { filterHighlights, groupByChapter } from "./HighlightList";
import type { Highlight } from "./highlightsRepo";

const hl = (id: number, cfi: string, color: Highlight["color"], text: string, note: string | null, chapter: string | null): Highlight => ({
  id, book_id: 1, cfi_range: cfi, color, text, note, chapter_title: chapter, created_at: "", updated_at: "",
});

const list = [
  hl(1, "epubcfi(/6/6!/4/2,/1:0,/1:5)", "yellow", "Dari arah laut", null, "Bab 3"),
  hl(2, "epubcfi(/6/4!/4/2,/1:0,/1:5)", "green", "Hujan turun pelan", "Suasana sore", "Bab 2"),
  hl(3, "epubcfi(/6/4!/4/4,/1:0,/1:5)", "yellow", "Angin berhembus", "catatán penting", "Bab 2"),
  hl(4, "epubcfi(/6/8!/4/2,/1:0,/1:5)", "blue", "Tanpa bab", null, null),
];

describe("filterHighlights", () => {
  it("searches quotes and notes, every word, without case or accents", () => {
    expect(filterHighlights(list, "sore", new Set()).map((h) => h.id)).toEqual([2]);
    expect(filterHighlights(list, "CATATAN  penting", new Set()).map((h) => h.id)).toEqual([3]);
    expect(filterHighlights(list, "laut", new Set()).map((h) => h.id)).toEqual([1]);
    expect(filterHighlights(list, "  ", new Set())).toHaveLength(4);
  });

  it("keeps the chosen colors (several at once)", () => {
    expect(filterHighlights(list, "", new Set(["yellow"])).map((h) => h.id)).toEqual([1, 3]);
    expect(filterHighlights(list, "", new Set(["green", "blue"])).map((h) => h.id)).toEqual([2, 4]);
    expect(filterHighlights(list, "angin", new Set(["green"]))).toEqual([]);
  });
});

describe("groupByChapter", () => {
  it("groups by chapter in reading order", () => {
    expect(groupByChapter(list).map((g) => [g.chapter, g.items.map((h) => h.id)])).toEqual([
      ["Bab 2", [2, 3]],
      ["Bab 3", [1]],
      ["Tanpa judul bab", [4]],
    ]);
  });
});
