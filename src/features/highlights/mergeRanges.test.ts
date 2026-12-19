// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { mergeNotes, mergeOverlapping, rangesOverlap } from "./mergeRanges";

let p1: Text;
let p2: Text;
beforeEach(() => {
  document.body.innerHTML = "<p>Dan angin berhembus dari arah laut</p><p>membawa aroma garam</p>";
  const ps = document.querySelectorAll("p");
  p1 = ps[0].firstChild as Text;
  p2 = ps[1].firstChild as Text;
});

/** A range over `text` (its first occurrence) in node `t`, or across nodes with `to`. */
function over(t: Text, text: string, to?: { node: Text; text: string }): Range {
  const r = document.createRange();
  const start = t.data.indexOf(text);
  r.setStart(t, start);
  if (to) r.setEnd(to.node, to.node.data.indexOf(to.text) + to.text.length);
  else r.setEnd(t, start + text.length);
  return r;
}

describe("rangesOverlap", () => {
  it("is true for shared text, false for ranges that only touch or are apart", () => {
    expect(rangesOverlap(over(p1, "angin berhembus"), over(p1, "berhembus dari"))).toBe(true);
    expect(rangesOverlap(over(p1, "angin"), over(p1, "Dan angin berhembus"))).toBe(true);
    expect(rangesOverlap(over(p1, "Dan"), over(p1, " angin"))).toBe(false);
    expect(rangesOverlap(over(p1, "Dan"), over(p1, "laut"))).toBe(false);
    expect(rangesOverlap(over(p1, "laut", { node: p2, text: "membawa" }), over(p2, "membawa aroma"))).toBe(true);
  });
});

describe("mergeOverlapping", () => {
  it("covers the new range and every highlight it overlaps", () => {
    const existing = [
      { id: 1, range: over(p1, "Dan angin berhembus") },
      { id: 2, range: over(p1, "arah laut", { node: p2, text: "membawa" }) },
      { id: 3, range: over(p2, "garam") },
    ];
    const { merged, union } = mergeOverlapping(over(p1, "berhembus dari arah"), existing);
    expect(merged.map((m) => m.id)).toEqual([1, 2]);
    expect(union.toString()).toBe("Dan angin berhembus dari arah laut" + "membawa");
  });

  it("gives the existing highlight back for a selection inside it (a color change)", () => {
    const existing = [{ id: 1, range: over(p1, "Dan angin berhembus") }];
    const { merged, union } = mergeOverlapping(over(p1, "angin"), existing);
    expect(merged.map((m) => m.id)).toEqual([1]);
    expect(union.toString()).toBe("Dan angin berhembus");
  });

  it("leaves the range as it is when nothing overlaps", () => {
    const { merged, union } = mergeOverlapping(over(p1, "laut"), [{ id: 1, range: over(p2, "garam") }]);
    expect(merged).toEqual([]);
    expect(union.toString()).toBe("laut");
  });
});

describe("mergeNotes", () => {
  it("keeps every note, in order", () => {
    expect(mergeNotes([null, "satu", "  ", "dua"])).toBe("satu\n\ndua");
    expect(mergeNotes([null, null])).toBeNull();
  });
});
