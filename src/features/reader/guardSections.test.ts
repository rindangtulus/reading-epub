// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import {
  cleanSectionData,
  guardBookSections,
  sectionFailed,
  SECTION_ERROR_PAGE,
  type SectionDataDetail,
} from "./guardSections";

const detail = (data: unknown, type: string, name = "OEBPS/c0.xhtml"): SectionDataDetail => {
  const d = { data, type } as SectionDataDetail;
  Object.defineProperty(d, "name", { value: name });
  return d;
};

describe("cleanSectionData", () => {
  it("replaces section markup with the cleaned markup", async () => {
    const d = detail("<x/>", "application/xhtml+xml");
    cleanSectionData(d, () => {}, (m) => m.replace("x", "y"));
    expect(await d.data).toBe("<y/>");
    expect(await d.type).toBe("application/xhtml+xml");
  });

  it("shows an error page, never the uncleaned chapter, when cleaning fails", async () => {
    const onFailed = vi.fn();
    const d = detail("<p onclick='x()'>rahasia</p>", "text/html");
    cleanSectionData(d, onFailed, () => {
      throw new Error("boom");
    });
    expect(await d.data).toBe(SECTION_ERROR_PAGE);
    expect(await d.type).toBe("application/xhtml+xml");
    expect(onFailed).toHaveBeenCalledWith("OEBPS/c0.xhtml", expect.any(Error));
    expect(String(await d.data)).not.toContain("rahasia");
  });

  it("leaves other resources alone", async () => {
    const css = "p { color: red }";
    const d = detail(css, "text/css");
    const sanitize = vi.fn();
    cleanSectionData(d, () => {}, sanitize);
    expect(d.data).toBe(css);
    expect(sanitize).not.toHaveBeenCalled();
  });

  it("keeps a section that failed to load failing", async () => {
    const d = detail(Promise.reject(new Error("missing")), "application/xhtml+xml");
    const onFailed = vi.fn();
    cleanSectionData(d, onFailed);
    await expect(d.data).rejects.toThrow("missing");
    expect(await d.type).toBe("application/xhtml+xml");
    expect(onFailed).not.toHaveBeenCalled();
  });
});

describe("guardBookSections", () => {
  it("refuses a book without the loader hook", () => {
    expect(guardBookSections({ sections: [] })).toBe(false);
  });

  it("cleans sections, refuses script files and remembers failed sections", async () => {
    const target = new EventTarget();
    const book = { transformTarget: target, sections: [{ id: "a.xhtml" }, { id: "b.xhtml" }] };
    expect(guardBookSections(book)).toBe(true);

    const load = { isScript: true, allow: true };
    target.dispatchEvent(new CustomEvent("load", { detail: load }));
    expect(load.allow).toBe(false);
    const css = { isScript: false, allow: true };
    target.dispatchEvent(new CustomEvent("load", { detail: css }));
    expect(css.allow).toBe(true);

    const ok = detail('<p onclick="x()">t</p>', "text/html", "a.xhtml");
    target.dispatchEvent(new CustomEvent("data", { detail: ok }));
    expect(String(await ok.data)).not.toContain("onclick");

    const bad = detail("<p>tidak ditutup", "application/xhtml+xml", "b.xhtml");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    target.dispatchEvent(new CustomEvent("data", { detail: bad }));
    expect(await bad.data).toBe(SECTION_ERROR_PAGE);
    error.mockRestore();
    expect(sectionFailed(book, 1)).toBe(true);
    expect(sectionFailed(book, 0)).toBe(false);
    expect(sectionFailed(book, undefined)).toBe(false);
  });
});
