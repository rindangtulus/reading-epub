import { describe, expect, it } from "vitest";
import type { BookRecord } from "../booksRepo";
import type { ImportOutcome } from "./importEpub";
import { progressLabel, summarize, summaryLine } from "./summary";

const book = {} as BookRecord;

describe("summarize", () => {
  it("counts outcomes and cancelled files", () => {
    const outcomes: ImportOutcome[] = [
      { kind: "imported", path: "a.epub", book },
      { kind: "imported", path: "b.epub", book },
      { kind: "duplicate", path: "c.epub", book },
      { kind: "relinked", path: "d.epub", book },
      { kind: "failed", path: "C:\\x\\e.epub", error: "rusak" },
    ];
    const s = summarize(outcomes, 7);
    expect(s).toMatchObject({ total: 7, imported: 2, duplicates: 1, relinked: 1, skipped: 2 });
    expect(s.failed).toEqual([{ path: "C:\\x\\e.epub", error: "rusak" }]);
    expect(summaryLine(s)).toBe(
      "2 buku diimpor · 1 duplikat dilewati · 1 lokasi file diperbarui · 1 gagal · 2 dibatalkan",
    );
  });

  it("explains an empty folder", () => {
    expect(summaryLine(summarize([], 0))).toBe("Tidak ada file EPUB di folder ini.");
  });
});

describe("progressLabel", () => {
  it("shows the file being imported, 1-based", () => {
    expect(progressLabel({ scanning: false, done: 11, total: 40, current: "x.epub" })).toBe("12/40 buku");
    expect(progressLabel({ scanning: false, done: 40, total: 40, current: null })).toBe("40/40 buku");
    expect(progressLabel({ scanning: true, done: 0, total: 0, current: null })).toBe("Mencari file EPUB…");
  });
});
