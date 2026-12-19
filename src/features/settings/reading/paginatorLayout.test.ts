import { describe, expect, it } from "vitest";
import { marginToGap, paginatorLayout, SPREAD_MIN_WINDOW_WIDTH } from "./paginatorLayout";
import { DEFAULT_READING_SETTINGS, type ReadingSettings } from "./readingSettings";

const layout = (patch: Partial<ReadingSettings>, width = 1200, area = 1100) =>
  paginatorLayout({ ...DEFAULT_READING_SETTINGS, ...patch }, width, area);

describe("paginatorLayout", () => {
  it("shows one page by default, paginated, ~70 characters per line", () => {
    expect(layout({})).toEqual({
      flow: "paginated", gap: "12%", maxColumnCount: 1, maxInlineSize: "720px", spreadSuppressed: false,
    });
    expect(layout({ fontSize: 24 }).maxInlineSize).toBe("960px");
  });

  it("shows two pages side by side from a window width of 900px", () => {
    expect(layout({ pageLayout: "spread" }, SPREAD_MIN_WINDOW_WIDTH)).toMatchObject({ maxColumnCount: 2, spreadSuppressed: false });
    expect(layout({ pageLayout: "spread" }, SPREAD_MIN_WINDOW_WIDTH - 1)).toMatchObject({ maxColumnCount: 1, spreadSuppressed: true });
    expect(layout({ pageLayout: "single" }, 500).spreadSuppressed).toBe(false);
  });

  it("keeps two pages when the reading area is narrower than two full columns", () => {
    // foliate shows 2 columns only when the area is wider than max-inline-size
    expect(layout({ pageLayout: "spread", fontSize: 19 }, 1200, 744).maxInlineSize).toBe("372px");
    expect(layout({ pageLayout: "spread" }, 1920, 1800).maxInlineSize).toBe("720px");
    // one page, or scrolling (a single column): the normal line length
    expect(layout({ pageLayout: "single", fontSize: 19 }, 1200, 744).maxInlineSize).toBe("760px");
    expect(layout({ pageLayout: "spread", flow: "scrolled" }, 1200, 744).maxInlineSize).toBe("720px");
  });

  it("passes the reading mode", () => {
    expect(layout({ flow: "scrolled" }).flow).toBe("scrolled");
  });

  it("gives the same margin on each side in both modes", () => {
    // paginated: each side gets gap / 2; scrolled: gap / (1 - gap)
    for (const m of [0, 0.06, 0.2]) {
      expect(marginToGap(m, "paginated") / 2).toBeCloseTo(m);
      const g = marginToGap(m, "scrolled");
      expect(g / (1 - g)).toBeCloseTo(m);
    }
    expect(layout({ margin: 0 }).gap).toBe("0%");
    expect(layout({ margin: 20 }).gap).toBe("40%");
    expect(layout({ margin: 6, flow: "scrolled" }).gap).toBe("5.6604%");
  });
});
