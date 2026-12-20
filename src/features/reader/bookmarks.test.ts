// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { bookmarkLabel, bookmarkNotice, bookmarksOnPage, byPosition, firstCharRange, pageBounds, snippetOf } from "./bookmarks";

describe("bookmark labels", () => {
  it("joins the chapter and the first words of the page", () => {
    expect(bookmarkLabel("Bab 2", "  Hujan turun\n pelan. ")).toBe("Bab 2 — Hujan turun pelan.");
    expect(bookmarkLabel(null, "Hujan")).toBe("Hujan");
    expect(bookmarkLabel(" Bab 3 ", "")).toBe("Bab 3");
    expect(bookmarkLabel(undefined, "   ")).toBe("Halaman tanpa teks");
  });

  it("leaves out a heading that repeats the chapter's title", () => {
    expect(bookmarkLabel("Bab 2", "Bab 2\n\nBab 2, paragraf 1. Hujan")).toBe("Bab 2 — Bab 2, paragraf 1. Hujan");
    expect(bookmarkLabel("Pendahuluan", "PENDAHULUAN: Buku ini")).toBe("Pendahuluan — Buku ini");
    expect(bookmarkLabel("Bab 2", "Bab 2")).toBe("Bab 2");
  });

  it("cuts long text at a word, with an ellipsis", () => {
    const s = snippetOf("Bab 2, paragraf 1. Hujan turun pelan dan angin berhembus dari arah laut membawa aroma garam");
    expect(s.length).toBeLessThanOrEqual(61);
    expect(s).toBe("Bab 2, paragraf 1. Hujan turun pelan dan angin berhembus…");
  });
});

describe("bookmarks on the page", () => {
  // A page of section 2 showing /4/2 offset 10 to /4/6 offset 5.
  const page = "epubcfi(/6/4!/4,/2/1:10,/6/1:5)";
  const at = (path: string) => ({ cfi: `epubcfi(/6/4!/4${path})` });

  it("has the page bounds of a range CFI", () => {
    expect(pageBounds(page)).toEqual({ start: "epubcfi(/6/4!/4/2/1:10)", end: "epubcfi(/6/4!/4/6/1:5)" });
  });

  it("finds bookmarks from the start of the page up to (not at) its end", () => {
    const marks = [at("/2/1:10"), at("/4/1:0"), at("/6/1:5"), at("/2/1:9"), { cfi: "epubcfi(/6/6!/4/2/1:0)" }];
    expect(bookmarksOnPage(marks, page).map((m) => m.cfi)).toEqual(["epubcfi(/6/4!/4/2/1:10)", "epubcfi(/6/4!/4/4/1:0)"]);
  });

  it("ignores what it can't read", () => {
    expect(bookmarksOnPage([{ cfi: "nonsense" }], page)).toEqual([]);
    expect(bookmarksOnPage([at("/2/1:10")], "nonsense")).toEqual([]);
  });

  it("sorts by position in the book", () => {
    const items = ["epubcfi(/6/6!/4/2/1:0)", "epubcfi(/6/4!/4/6/1:5)", "epubcfi(/6/4!/4/2/1:10)"];
    expect(byPosition(items, (c) => c)).toEqual([items[2], items[1], items[0]]);
  });
});

describe("firstCharRange", () => {
  it("skips the white space the page starts with, also across elements", () => {
    document.body.innerHTML = "<p>akhir halaman </p>\n  <p>  <em>Pelan</em> dan</p>";
    const [p1, p2] = document.querySelectorAll("p");
    const page = document.createRange();
    page.setStart(p1.firstChild!, 13); // the space after "halaman"
    page.setEnd(p2.lastChild!, 4);
    const r = firstCharRange(page)!;
    expect(r.toString()).toBe("P");
    expect(r.startContainer.parentElement?.tagName).toBe("EM");
  });

  it("is null for a page without text", () => {
    document.body.innerHTML = "<p>   </p>";
    const page = document.createRange();
    page.selectNodeContents(document.body);
    expect(firstCharRange(page)).toBeNull();
  });
});

describe("bookmark notices", () => {
  it("names the marks still on the page after one is taken away", () => {
    expect(bookmarkNotice({ kind: "added" })).toBe("Halaman ditandai");
    expect(bookmarkNotice({ kind: "removed", remaining: 0 })).toBe("Tanda halaman dihapus");
    expect(bookmarkNotice({ kind: "removed", remaining: 1 })).toBe("Tanda halaman dihapus · 1 lagi di halaman ini");
    expect(bookmarkNotice({ kind: "removed", remaining: 2 })).toBe("Tanda halaman dihapus · 2 lagi di halaman ini");
  });
});
