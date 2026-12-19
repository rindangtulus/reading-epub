// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { sanitizeDescription } from "./sanitizeHtml";

const clean = (html: string | null) => sanitizeDescription(html, document);

describe("sanitizeDescription", () => {
  it("keeps simple formatting without any attributes", () => {
    expect(clean('<p class="x" style="color:red">Novel <b onclick="alert(1)">hebat</b> dan <i>indah</i>.</p>')).toBe(
      "<p>Novel <strong>hebat</strong> dan <em>indah</em>.</p>",
    );
    expect(clean("<ul><li>Satu</li><li>Dua</li></ul>")).toBe("<ul><li>Satu</li><li>Dua</li></ul>");
  });

  it("drops scripts, styles, images, iframes and event handlers", () => {
    const out = clean(
      '<p>A<script>alert(1)</script><style>p{}</style><img src=x onerror="alert(2)"><iframe src="https://evil"></iframe>B</p>' +
        '<svg><script>alert(3)</script></svg><form><input value="x"></form>',
    );
    expect(out).toBe("<p>AB</p>");
    expect(out).not.toMatch(/alert|onerror|src|iframe|svg|input/i);
  });

  it("turns links into plain text", () => {
    expect(clean('<p>Lihat <a href="javascript:alert(1)">situs</a> dan <a href="https://x.test">ini</a></p>')).toBe(
      "<p>Lihat situs dan ini</p>",
    );
  });

  it("unwraps unknown tags and tones headings down", () => {
    expect(clean("<div><span>Halo</span></div><div>dunia</div>")).toBe("Halo dunia ");
    expect(clean("<h1>Judul</h1><p>Isi</p>")).toBe("<p>Judul</p><p>Isi</p>");
  });

  it("decodes entities and escapes text", () => {
    expect(clean("Tom &amp; Jerry &lt;script&gt;")).toBe("Tom &amp; Jerry &lt;script&gt;");
    expect(clean("<p>5 &lt; 6</p>")).toBe("<p>5 &lt; 6</p>");
  });

  it("formats plain text into paragraphs", () => {
    expect(clean("Baris satu\nbaris dua\n\nParagraf baru")).toBe("<p>Baris satu<br>baris dua</p><p>Paragraf baru</p>");
    expect(clean("x < y dan <b>tebal</b>?")).toBe("x &lt; y dan <strong>tebal</strong>?");
  });

  it("returns empty for nothing readable", () => {
    expect(clean(null)).toBe("");
    expect(clean("   ")).toBe("");
    expect(clean('<p><img src="cover.jpg"></p>')).toBe("");
    expect(clean("<script>x</script>")).toBe("");
  });
});
