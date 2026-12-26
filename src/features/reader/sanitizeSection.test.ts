// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"handleDisabledFileLoadingAsSuccess":true}}
import { describe, expect, it } from "vitest";
import { fromRange, parse, toRange } from "foliate-js/epubcfi.js";
import { originalHref } from "./externalHref";
import { neutralizeDocument, sanitizeSection } from "./sanitizeSection";

const XHTML = "application/xhtml+xml";
const xhtml = (head: string, body: string) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink"><head><title>Bab</title>${head}</head><body>${body}</body></html>`;
const parseX = (markup: string) => new DOMParser().parseFromString(markup, XHTML);

/**
 * Every node of the document in tree order: element names, and the exact data of text and
 * comment nodes (whitespace included), except what is inside <script>.
 */
function nodeList(doc: Document): string[] {
  const out: string[] = [];
  const walk = (node: Node, inScript: boolean) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element;
        out.push(`<${el.localName.toLowerCase()}>`);
        walk(el, inScript || el.localName.toLowerCase() === "script");
      } else if (!inScript) {
        out.push(`${child.nodeType}:${JSON.stringify((child as CharacterData).data ?? "")}`);
      }
    }
  };
  walk(doc, false);
  return out;
}

const BOOK_BODY =
  '\n  <h1>Bab Satu</h1>\n  <p id="p0">Awal  dengan  spasi\tganda.</p>\n' +
  "  <script>window.x = 1;</script>\n" +
  '  <p class="kotak" onclick="x()">Setelah skrip, <a href="javascript:alert(1)">link js</a> dan <a href="http://contoh.test/">luar</a>.</p>\n' +
  '  <script src="http://contoh.test/x.js"></script><!-- catatan -->\n' +
  '  <p>Paragraf   akhir\n  dengan baris baru.</p>\n';

describe("neutralizeDocument", () => {
  it("drops resource hint rel tokens and keeps stylesheets", () => {
    const doc = parseX(
      xhtml(
        '<link rel="stylesheet" href="style.css"/>' +
          '<link rel="preconnect" href="http://a.test"/>' +
          '<link rel="DNS-Prefetch" href="//b.test"/>' +
          '<link rel="prefetch" href="http://c.test/x"/>' +
          '<link rel="preload" as="image" href="http://d.test/i.png" imagesrcset="http://d.test/i2.png 2x"/>' +
          '<link rel="prerender" href="http://e.test/"/>' +
          '<link rel="modulepreload" href="http://f.test/m.js"/>' +
          '<link rel="preload stylesheet" href="style2.css"/>',
        "<p>x</p>",
      ),
    );
    expect(neutralizeDocument(doc)).toBe(true);
    const links = [...doc.querySelectorAll("link")].map((l) => [l.getAttribute("rel"), l.getAttribute("href")]);
    expect(links).toEqual([
      ["stylesheet", "style.css"],
      [null, null],
      [null, null],
      [null, null],
      [null, null],
      [null, null],
      [null, null],
      ["stylesheet", "style2.css"],
    ]);
    expect(doc.querySelector("link[imagesrcset]")).toBeNull();
  });

  it("removes meta http-equiv except Content-Type", () => {
    const doc = parseX(
      xhtml(
        '<meta http-equiv="Content-Type" content="text/html; charset=utf-8"/>' +
          '<meta http-equiv="refresh" content="0;url=http://a.test/"/>' +
          '<meta http-equiv="x-dns-prefetch-control" content="on"/>' +
          '<meta name="viewport" content="width=device-width"/>',
        "<p>x</p>",
      ),
    );
    expect(neutralizeDocument(doc)).toBe(true);
    const metas = [...doc.querySelectorAll("meta")].map((m) => [m.getAttribute("http-equiv"), m.getAttribute("content")]);
    expect(metas).toEqual([
      ["Content-Type", "text/html; charset=utf-8"],
      [null, null],
      [null, null],
      [null, "width=device-width"],
    ]);
  });

  it("keeps <script> elements in place but makes them inert and empty", () => {
    const doc = parseX(
      xhtml(
        '<script type="text/javascript">alert(1)</script>',
        '<p>a</p><script src="http://a.test/x.js"></script>' +
          '<svg xmlns="http://www.w3.org/2000/svg"><script xlink:href="http://b.test/s.js">alert(2)</script></svg>',
      ),
    );
    expect(neutralizeDocument(doc)).toBe(true);
    const scripts = [...doc.getElementsByTagName("*")].filter((e) => e.localName.toLowerCase() === "script");
    expect(scripts).toHaveLength(3);
    for (const s of scripts) {
      expect(s.getAttribute("type")).toBe("text/x-reading-epub-blocked");
      expect(s.hasAttribute("src")).toBe(false);
      expect(s.getAttributeNS("http://www.w3.org/1999/xlink", "href")).toBeNull();
      expect(s.childNodes).toHaveLength(0);
    }
  });

  it("removes on* handlers and javascript: URLs, keeping everything else", () => {
    const doc = parseX(
      xhtml(
        "",
        '<p id="a" class="k" onclick="x()" ONMOUSEOVER="y()">t</p>' +
          '<a id="b" href=" JaVa&#9;ScRiPt:alert(1)">js</a>' +
          '<a id="c" href="http://a.test/">luar</a>' +
          '<a id="d" href="bab2.xhtml#x">dalam</a>' +
          '<img id="e" src="javascript:void 0" alt="javascript: bukan URL"/>' +
          '<form id="f" action="javascript:void 0"><button id="g" formaction="javascript:x()" type="button">b</button></form>' +
          '<svg xmlns="http://www.w3.org/2000/svg"><a id="h" xlink:href="javascript:alert(2)" onbegin="z()"><rect/></a></svg>',
      ),
    );
    expect(neutralizeDocument(doc)).toBe(true);
    const el = (id: string) => doc.getElementById(id)!;
    expect([...el("a").attributes].map((a) => a.name)).toEqual(["id", "class"]);
    expect(el("b").hasAttribute("href")).toBe(false);
    expect(el("c").getAttribute("href")).toBe("readingepubexternal:http://a.test/");
    expect(el("d").getAttribute("href")).toBe("bab2.xhtml#x");
    expect(el("e").hasAttribute("src")).toBe(false);
    expect(el("e").getAttribute("alt")).toBe("javascript: bukan URL");
    expect(el("f").hasAttribute("action")).toBe(false);
    expect(el("g").hasAttribute("formaction")).toBe(false);
    expect(el("h").getAttributeNS("http://www.w3.org/1999/xlink", "href")).toBeNull();
    expect(el("h").hasAttribute("onbegin")).toBe(false);
  });

  it("prefixes links out of the book in <a>, <area> and SVG links, and nothing else", () => {
    const xlink = "http://www.w3.org/1999/xlink";
    const body =
      '<a id="http" href="http://a.test/x?q=1&amp;r=2#s">1</a><a id="https" href=" HTTPS://a.test/">2</a>' +
      '<a id="rel" href="//a.test/x">3</a><map name="m"><area id="area" href="https://a.test/"/><area id="areaIn" href="bab2.xhtml#t"/></map>' +
      '<svg xmlns="http://www.w3.org/2000/svg"><a id="svg" href="http://a.test/"/><a id="both" href="http://a.test/1" xlink:href="//a.test/2"/>' +
      '<a id="svgIn" xlink:href="bab2.xhtml"/><image id="image" xlink:href="http://a.test/i.png"/></svg>' +
      '<a id="chapter" href="../Text/bab2.xhtml">4</a><a id="note" href="notes.xhtml#fn1">5</a><a id="anchor" href="#fn1">6</a>' +
      '<a id="root" href="/OEBPS/c.xhtml">7</a><a id="name" href="http.xhtml">8</a><a id="mail" href="mailto:a@a.test">9</a><a id="blob" href="blob:http://localhost/x">10</a>';
    const before = parseX(xhtml("", body));
    const doc = parseX(xhtml("", body));
    expect(neutralizeDocument(doc)).toBe(true);
    const hrefs = (d: Document, id: string) => {
      const el = d.getElementById(id)!;
      return [el.getAttribute("href"), el.getAttributeNS(xlink, "href")];
    };
    for (const id of ["http", "https", "rel", "area", "svg", "both"]) {
      const old = hrefs(before, id);
      expect(hrefs(doc, id)).toEqual(old.map((h) => (h === null ? null : `readingepubexternal:${h}`)));
      expect(hrefs(doc, id).map((h) => (h === null ? null : originalHref(h)))).toEqual(old);
    }
    for (const id of ["areaIn", "svgIn", "image", "chapter", "note", "anchor", "root", "name", "mail", "blob"]) {
      expect(hrefs(doc, id)).toEqual(hrefs(before, id));
    }
    expect(nodeList(doc)).toEqual(nodeList(before));
    expect(neutralizeDocument(doc)).toBe(false); // once is enough
  });

  it("leaves every node, text and whitespace where it was (CFIs keep working)", () => {
    const before = parseX(xhtml('<link rel="preconnect" href="http://a.test"/>', BOOK_BODY));
    const after = parseX(xhtml('<link rel="preconnect" href="http://a.test"/>', BOOK_BODY));
    expect(neutralizeDocument(after)).toBe(true);
    expect(nodeList(after)).toEqual(nodeList(before));
  });

  it("resolves CFIs made before cleaning to the same text after it", () => {
    const before = parseX(xhtml("", BOOK_BODY));
    const after = parseX(xhtml("", BOOK_BODY));
    neutralizeDocument(after);
    // Ranges after a <script>, across a neutralized link, and in the last paragraph (no ids).
    const ps = [...before.querySelectorAll("p")];
    const ranges: Range[] = [];
    const r1 = before.createRange();
    r1.setStart(ps[1].firstChild!, 0);
    r1.setEnd(ps[1].childNodes[2], 5);
    const r2 = before.createRange();
    r2.setStart(ps[2].firstChild!, 3);
    r2.setEnd(ps[2].firstChild!, 18);
    ranges.push(r1, r2);
    for (const range of ranges) {
      const cfi = fromRange(range);
      expect(toRange(after, parse(cfi)).toString()).toBe(range.toString());
    }
  });
});

describe("sanitizeSection", () => {
  it("returns the markup itself when there is nothing to clean", () => {
    const x = xhtml('<link rel="stylesheet" href="a.css"/>', "<p>Biasa saja.</p>");
    expect(sanitizeSection(x, XHTML)).toBe(x);
    const h = "<!DOCTYPE html><html><head><title>t</title></head><body><p>x</p></body></html>";
    expect(sanitizeSection(h, "text/html")).toBe(h);
    const s = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>';
    expect(sanitizeSection(s, "image/svg+xml")).toBe(s);
  });

  it("cleans XHTML and SVG sections", () => {
    const out = sanitizeSection(xhtml('<link rel="preconnect" href="http://a.test"/>', '<p onclick="x()">t</p>'), XHTML);
    expect(out).not.toMatch(/preconnect|a\.test|onclick/);
    expect(out).toMatch(/<p>t<\/p>/);
    const svg = sanitizeSection(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="x()"><script>alert(1)</script><rect/></svg>',
      "image/svg+xml",
    );
    expect(svg).not.toMatch(/onload|alert/);
  });

  it("serializes cleaned HTML sections as HTML, keeping doctype, comments, text and spaces", () => {
    const html =
      '<!DOCTYPE html><!-- awal --><html><head><meta http-equiv="refresh" content="0;url=http://a.test/">' +
      "<style>p > b { color: red }</style></head><body>\n<p>Satu&nbsp;&nbsp;dua  tiga &amp; empat &lt;lima&gt;</p>\n" +
      "<script>alert(1)</script><p>Sesudah\tskrip</p>\n</body></html>";
    const out = sanitizeSection(html, "text/html");
    // (happy-dom puts a comment before <html> after it; the real engine order is checked in the app)
    expect(out.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(out).toContain("<!-- awal -->");
    expect(out).toContain("p > b { color: red }");
    expect(out).not.toMatch(/refresh|alert/);
    const parseH = (m: string) => new DOMParser().parseFromString(m, "text/html");
    expect(nodeList(parseH(out))).toEqual(nodeList(parseH(html)));
  });

  it("writes the newline the HTML parser drops at the start of <pre>", () => {
    const html = `<!DOCTYPE html><html><head></head><body><pre>\n\nsatu</pre><a href="http://a.test/">x</a></body></html>`;
    const text = new DOMParser().parseFromString(html, "text/html").querySelector("pre")!.textContent;
    expect(text.startsWith("\n")).toBe(true);
    expect(sanitizeSection(html, "text/html")).toContain(`<pre>\n${text}</pre>`);
  });

  it("throws on a section that is not well-formed XML", () => {
    expect(() => sanitizeSection("<html><body><p>x<b></p></body>", XHTML)).toThrow();
  });
});
