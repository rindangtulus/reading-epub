import { describe, expect, it } from "vitest";
import { EPUB } from "foliate-js/epub.js";
import { EXTERNAL_PREFIX, hideWebHref, isWebHref, originalHref } from "./externalHref";

describe("external hrefs", () => {
  it("recognizes web links the way the browser's URL parser does", () => {
    for (const h of ["http://a.test", "HTTPS://a.test", "//a.test/x", " \n//a.test", "ht\ttp://a.test", "\\\\a.test", "/\\a.test"])
      expect(isWebHref(h), h).toBe(true);
    for (const h of ["", "#a", "/a", "a//b", "http.xhtml", "bab.xhtml?u=http://a.test", "mailto:a@b.test", "h ttp://a.test"])
      expect(isWebHref(h), h).toBe(false);
  });

  it("gives back exactly the book's URL", () => {
    for (const h of ["http://a.test/?q=%20 x&y#z", "  https://a.test ", "//a.test/é", "#a", "bab2.xhtml"])
      expect(originalHref(hideWebHref(h))).toBe(h);
    expect(hideWebHref(hideWebHref("http://a.test"))).toBe(`${EXTERNAL_PREFIX}http://a.test`);
  });

  it("is still an external link for foliate-js", () => {
    const isExternal = (h: string) => EPUB.prototype.isExternal.call(null, h);
    expect(isExternal(hideWebHref("http://a.test"))).toBe(true);
    expect(isExternal(hideWebHref("//a.test"))).toBe(true);
    expect(isExternal("bab2.xhtml")).toBe(false);
  });
});
