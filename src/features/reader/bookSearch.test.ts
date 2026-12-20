// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { contextOf, normalizeQuery, textNodeChunks } from "./bookSearch";
import { flattenToc, textFractionBefore } from "./bookFractions";
import { mergeLineRects } from "./useBookSearch";
import { groupHits, searchSummary } from "./SearchPanel";
import { chapterAt, keyStep } from "./ProgressBar";
import type { SearchHit } from "./bookSearch";

const docOf = (html: string) => new DOMParser().parseFromString(`<html><body>${html}</body></html>`, "text/html");

describe("textNodeChunks", () => {
  const text = (nodes: Node[]) => nodes.map((n) => n.nodeValue).join("");

  it("keeps all text, cut only between blocks once a chunk is long enough", () => {
    const paras = Array.from({ length: 6 }, (_, i) => `<p>Paragraf ${i} <em>miring</em> akhir.</p>`).join("");
    const doc = docOf(paras);
    const chunks = textNodeChunks(doc, 40);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.map(text).join("")).toBe(doc.body.textContent);
    // no chunk ends inside a paragraph
    for (const c of chunks) expect(text(c).endsWith("akhir.")).toBe(true);
  });

  it("skips scripts and styles, and gives nothing for an empty body", () => {
    const doc = docOf("<style>p{}</style><p>teks</p><script>x()</script>");
    expect(textNodeChunks(doc).map(text)).toEqual(["teks"]);
    expect(textNodeChunks(docOf(""))).toEqual([]);
  });
});

describe("contextOf", () => {
  // A plain object: happy-dom's Range loses its start on setEnd (the real WebView doesn't).
  const matchIn = (html: string, word: string) => {
    const doc = docOf(html);
    const walker = doc.createTreeWalker(doc.body, 4);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = n.nodeValue!.indexOf(word);
      if (i < 0) continue;
      return { startContainer: n, startOffset: i, endContainer: n, endOffset: i + word.length } as unknown as Range;
    }
    throw new Error("not found");
  };

  it("takes text from before an inline element (a match starting in <em>)", () => {
    const r = matchIn("<p>Di sudut jalan ada <em>ka</em>fé kecil.</p>", "ka");
    expect(contextOf(r, "before")).toBe("Di sudut jalan ada ");
  });

  it("stays inside the paragraph and cuts long text with …", () => {
    const r = matchIn(`<p>Paragraf lain.</p><p>${"kata ".repeat(20)}zamrud ${"lagi ".repeat(20)}</p>`, "zamrud");
    const before = contextOf(r, "before");
    const after = contextOf(r, "after");
    expect(before.startsWith("…")).toBe(true);
    expect(before).not.toContain("Paragraf lain");
    expect(before.length).toBe(51);
    expect(after.endsWith("…")).toBe(true);
    expect(after.length).toBe(51);
  });

  it("drops soft hyphens and runs of white space", () => {
    const r = matchIn("<p>perpus\u00adtakaan   kota zamrud</p>", "zamrud");
    expect(contextOf(r, "before")).toBe("perpustakaan kota ");
  });
});

describe("normalizeQuery", () => {
  it("collapses white space like the matcher does for the book", () => {
    expect(normalizeQuery("  kafe \n  kecil ")).toBe("kafe kecil");
  });
});

describe("mergeLineRects", () => {
  it("joins touching rectangles of one line, keeps other lines apart", () => {
    const merged = mergeLineRects([
      { left: 10, top: 0, right: 20, bottom: 18 },
      { left: 20, top: 1, right: 40, bottom: 18 },
      { left: 0, top: 20, right: 30, bottom: 38 },
      { left: 5, top: 5, right: 5, bottom: 10 }, // empty
    ]);
    expect(merged).toEqual([
      { left: 10, top: 0, right: 40, bottom: 18 },
      { left: 0, top: 20, right: 30, bottom: 38 },
    ]);
  });
});

const hit = (chapter: string, n: number): SearchHit => ({ cfi: `c${n}`, chapter, pre: "", match: "x", post: "" });

describe("groupHits", () => {
  it("groups consecutive hits by chapter, keeping their index, up to the limit", () => {
    const hits = [hit("Bab 1", 0), hit("Bab 1", 1), hit("", 2), hit("Bab 2", 3)];
    const groups = groupHits(hits, 3);
    expect(groups.map((g) => [g.chapter, g.items.map((i) => i.index)])).toEqual([
      ["Bab 1", [0, 1]],
      ["Tanpa judul bab", [2]],
    ]);
  });
});

describe("searchSummary", () => {
  it("says how far the search is and what it found", () => {
    expect(searchSummary("searching", 0, -1, 0.456)).toBe("Mencari… 45%");
    expect(searchSummary("searching", 1200, -1, 0.5)).toBe("Mencari… 50% · 1.200 hasil");
    expect(searchSummary("done", 0, -1, 1)).toBe("Tidak ditemukan");
    expect(searchSummary("done", 747, -1, 1)).toBe("747 hasil");
    expect(searchSummary("done", 747, 2, 1)).toBe("Hasil 3 dari 747");
    expect(searchSummary("stopped", 12, -1, 0.3)).toBe("Pencarian dihentikan · 12 hasil");
  });
});

describe("progress bar", () => {
  const chapters = [
    { fraction: 0, label: "Sampul", depth: 0 },
    { fraction: 0.3, label: "Bab 1", depth: 0 },
    { fraction: 0.3, label: "Bab 1.1", depth: 1 },
    { fraction: 0.7, label: "Bab 2", depth: 0 },
  ];

  it("names the chapter at a place (the last that starts at or before it)", () => {
    expect(chapterAt(chapters, 0.1)).toBe("Sampul");
    expect(chapterAt(chapters, 0.3)).toBe("Bab 1.1");
    expect(chapterAt(chapters, 0.99)).toBe("Bab 2");
    expect(chapterAt([], 0.5)).toBe("");
  });

  it("steps 1% with the arrows, 10% with PageUp/PageDown, within 0–100%", () => {
    expect(keyStep("ArrowRight", 0.42)).toBe(0.43);
    expect(keyStep("ArrowLeft", 0.005)).toBe(0);
    expect(keyStep("PageUp", 0.95)).toBe(1);
    expect(keyStep("PageDown", 0.5)).toBe(0.4);
    expect(keyStep("Home", 0.5)).toBe(0);
    expect(keyStep("End", 0.5)).toBe(1);
    expect(keyStep("Enter", 0.5)).toBeNull();
  });
});

describe("marker places", () => {
  it("measures the share of a section's text before a point", () => {
    const doc = docOf("<p>abcde</p><p id='x'>fghij</p>");
    const x = doc.getElementById("x")!;
    expect(textFractionBefore(doc, x)).toBe(0.5);
    expect(textFractionBefore(doc, x.firstChild!, 3)).toBe(0.8);
    expect(textFractionBefore(doc, doc.body)).toBe(0);
    expect(textFractionBefore(doc, doc.body, 1)).toBe(0.5); // before the second <p>
    expect(textFractionBefore(doc, doc.body.firstChild!, 1)).toBe(0.5); // after the first <p>'s text
    expect(textFractionBefore(docOf(""), doc.body)).toBe(0);
  });

  it("lists the table of contents in book order with depths", () => {
    const toc = [
      { label: " Bab 1 ", href: "a.xhtml", subitems: [{ label: "1.1", href: "a.xhtml#s" }] },
      { label: "Bab 2", href: "b.xhtml", subitems: null },
    ];
    expect(flattenToc(toc)).toEqual([
      { label: "Bab 1", href: "a.xhtml", depth: 0 },
      { label: "1.1", href: "a.xhtml#s", depth: 1 },
      { label: "Bab 2", href: "b.xhtml", depth: 0 },
    ]);
  });
});
