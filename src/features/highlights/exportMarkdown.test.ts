import { describe, expect, it } from "vitest";
import { allHighlightsMarkdown, baseName, escapeMarkdown, exportFileName, highlightsMarkdown } from "./exportMarkdown";
import type { Highlight } from "./highlightsRepo";

const h = (id: number, cfi: string, text: string, extra: Partial<Highlight> = {}): Highlight => ({
  id,
  book_id: 1,
  cfi_range: cfi,
  text,
  color: "yellow",
  note: null,
  chapter_title: "Bab 1",
  created_at: "",
  updated_at: "",
  ...extra,
});

describe("highlightsMarkdown", () => {
  it("has the title, author, then per chapter the quotes with color and note, in reading order", () => {
    const md = highlightsMarkdown(
      { title: "Laut Bercerita", author: "Leila S. Chudori" },
      [
        h(3, "epubcfi(/6/6!/4/2,/1:0,/1:5)", "Ketiga", { chapter_title: "Bab 2", color: "green" }),
        h(1, "epubcfi(/6/4!/4/2,/1:0,/1:5)", "Pertama", { note: "Catatan satu\nbaris dua\n\nparagraf baru" }),
        h(2, "epubcfi(/6/4!/4/4,/1:0,/1:5)", "Kedua", { color: "pink" }),
      ],
      new Date(2026, 11, 20),
    );
    expect(md).toBe(
      [
        "# Laut Bercerita",
        "",
        "**Penulis:** Leila S. Chudori",
        "",
        "*3 highlight · diekspor 20 Desember 2026*",
        "",
        "## Bab 1",
        "",
        "> Pertama",
        "",
        "- **Warna:** Kuning",
        "- **Catatan:** Catatan satu",
        "  baris dua",
        "",
        "  paragraf baru",
        "",
        "> Kedua",
        "",
        "- **Warna:** Merah muda",
        "",
        "## Bab 2",
        "",
        "> Ketiga",
        "",
        "- **Warna:** Hijau",
        "",
      ].join("\n"),
    );
  });

  it("leaves out an empty author and names quotes without a chapter", () => {
    const md = highlightsMarkdown({ title: "Buku", author: null }, [h(1, "epubcfi(/6/4!/4/2,/1:0,/1:5)", "x", { chapter_title: null })]);
    expect(md).not.toContain("Penulis");
    expect(md).toContain("## Tanpa judul bab");
  });
});

describe("escapeMarkdown", () => {
  it("keeps the book's text literal", () => {
    expect(escapeMarkdown("*penting* dan _miring_ [link](x) <b>")).toBe("\\*penting\\* dan \\_miring\\_ \\[link\\](x) \\<b\\>");
    expect(escapeMarkdown("# bukan judul")).toBe("\\# bukan judul");
    expect(escapeMarkdown("1. bukan daftar")).toBe("1\\. bukan daftar");
    expect(escapeMarkdown("- bukan daftar")).toBe("\\- bukan daftar");
    expect(escapeMarkdown("teks biasa - dengan tanda")).toBe("teks biasa - dengan tanda");
  });
});

describe("exportFileName", () => {
  it("is '<title> - Highlight.md' with characters every file system accepts", () => {
    expect(exportFileName("Laut Bercerita")).toBe("Laut Bercerita - Highlight.md");
    expect(exportFileName('Bumi: "Sebuah" Kisah? */\\|<>')).toBe("Bumi Sebuah Kisah - Highlight.md");
    expect(exportFileName("Akhir dengan titik...")).toBe("Akhir dengan titik - Highlight.md");
    expect(exportFileName("CON")).toBe("_CON - Highlight.md");
    expect(exportFileName("  \u0007 ")).toBe("Buku - Highlight.md");
    expect(exportFileName("x".repeat(300))).toBe(`${"x".repeat(120)} - Highlight.md`);
  });

  it("gives the file name of a path", () => {
    expect(baseName("C:\\Users\\a\\Buku - Highlight.md")).toBe("Buku - Highlight.md");
    expect(baseName("/home/a/b.md")).toBe("b.md");
  });
});

describe("allHighlightsMarkdown", () => {
  it("puts every book in one file: by title, then per chapter in reading order", () => {
    const row = (book_id: number, title: string, author: string | null, x: Highlight) => ({
      ...x,
      book_id,
      book_title: title,
      book_author: author,
    });
    const md = allHighlightsMarkdown(
      [
        row(1, "Seri 10", null, h(1, "epubcfi(/6/4!/4/2,/1:0,/1:5)", "Sepuluh")),
        row(2, "Seri 2", "A. Penulis", h(3, "epubcfi(/6/6!/4/2,/1:0,/1:5)", "Akhir", { chapter_title: null })),
        row(2, "Seri 2", "A. Penulis", h(2, "epubcfi(/6/4!/4/2,/1:0,/1:5)", "Awal", { note: "Catatan" })),
      ],
      new Date(2026, 11, 26),
    );
    expect(md).toBe(
      [
        "# Semua highlight",
        "",
        "*3 highlight dari 2 buku · diekspor 26 Desember 2026*",
        "",
        "## Seri 2",
        "",
        "**Penulis:** A. Penulis",
        "",
        "*2 highlight*",
        "",
        "### Bab 1",
        "",
        "> Awal",
        "",
        "- **Warna:** Kuning",
        "- **Catatan:** Catatan",
        "",
        "### Tanpa judul bab",
        "",
        "> Akhir",
        "",
        "- **Warna:** Kuning",
        "",
        "## Seri 10",
        "",
        "*1 highlight*",
        "",
        "### Bab 1",
        "",
        "> Sepuluh",
        "",
        "- **Warna:** Kuning",
        "",
      ].join("\n"),
    );
  });

  it("keeps two books with the same title apart", () => {
    const x = h(1, "epubcfi(/6/4!/4/2,/1:0,/1:5)", "Teks");
    const md = allHighlightsMarkdown([
      { ...x, book_id: 1, book_title: "Puisi", book_author: "B" },
      { ...x, id: 2, book_id: 2, book_title: "Puisi", book_author: "A" },
    ]);
    expect(md.match(/^## Puisi$/gmu)).toHaveLength(2);
    expect(md.indexOf("**Penulis:** A")).toBeLessThan(md.indexOf("**Penulis:** B"));
  });
});
