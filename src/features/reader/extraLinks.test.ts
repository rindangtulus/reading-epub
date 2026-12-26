// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { findExtraLink, findLink } from "./extraLinks";

const doc = new DOMParser().parseFromString(
  '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink"><body>' +
    '<p><a id="html" href="http://a.test/"><b id="inA">x</b></a></p>' +
    '<map name="m"><area id="area" shape="rect" coords="0,0,1,1" href="http://b.test/"/><area id="nohref" shape="rect" coords="1,1,2,2"/></map>' +
    '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<a id="svgx" xlink:href="http://c.test/"><rect id="inX"/></a>' +
    '<a id="svg2" href="bab2.xhtml"><rect id="in2"/></a>' +
    '<rect id="plain"/></svg></body></html>',
  "application/xhtml+xml",
);
const el = (id: string) => doc.getElementById(id);

describe("findExtraLink", () => {
  it("finds image map areas and SVG xlink:href links", () => {
    expect(findExtraLink(el("area"))).toEqual({ element: el("area"), href: "http://b.test/" });
    expect(findExtraLink(el("inX"))).toEqual({ element: el("svgx"), href: "http://c.test/" });
    expect(findExtraLink(el("svgx"))?.href).toBe("http://c.test/");
  });

  it("leaves foliate-js's own links (a[href], SVG 2 included) and non-links alone", () => {
    expect(findExtraLink(el("inA"))).toBeNull();
    expect(findExtraLink(el("in2"))).toBeNull();
    expect(findExtraLink(el("plain"))).toBeNull();
    expect(findExtraLink(el("nohref"))).toBeNull();
    expect(findExtraLink(null)).toBeNull();
  });
});

describe("findLink", () => {
  it("finds every kind of link", () => {
    expect(findLink(el("inA"))).toEqual({ element: el("html"), href: "http://a.test/" });
    expect(findLink(el("in2"))?.href).toBe("bab2.xhtml");
    expect(findLink(el("area"))?.href).toBe("http://b.test/");
    expect(findLink(el("inX"))?.href).toBe("http://c.test/");
    expect(findLink(el("plain"))).toBeNull();
    expect(findLink(null)).toBeNull();
  });
});
