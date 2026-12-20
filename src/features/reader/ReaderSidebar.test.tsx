// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReaderSidebar, type SidebarTab } from "./ReaderSidebar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const onClose = vi.fn();
const pageKeys = vi.fn();
function Harness({ focusRequest }: { focusRequest: number }) {
  const [tab, setTab] = useState<SidebarTab>("toc");
  return (
    <ReaderSidebar tab={tab} onTab={setTab} counts={{ highlights: 3 }} onClose={onClose} focusRequest={focusRequest}>
      <input aria-label="cari" />
    </ReaderSidebar>
  );
}

let host: HTMLDivElement;
let root: Root;
const onWindowKey = (e: KeyboardEvent) => {
  if (!e.defaultPrevented) pageKeys(e.key);
};
beforeEach(() => {
  vi.clearAllMocks();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  window.addEventListener("keydown", onWindowKey);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.removeEventListener("keydown", onWindowKey);
});

const tabs = () => [...host.querySelectorAll<HTMLButtonElement>("[role=tab]")];
const key = (el: Element, k: string) =>
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  });

describe("ReaderSidebar", () => {
  it("focuses the selected tab when asked, and moves between tabs with the arrows, Home and End", () => {
    act(() => root.render(<Harness focusRequest={1} />));
    expect(document.activeElement).toBe(tabs()[0]);
    expect(tabs()[1].textContent).toBe("Highlight3");
    key(tabs()[0], "ArrowRight");
    expect(tabs()[1].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabs()[1]);
    key(tabs()[1], "End");
    expect(tabs()[3].textContent).toBe("Cari");
    key(tabs()[3], "ArrowRight");
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
    key(tabs()[0], "ArrowLeft");
    expect(tabs()[3].getAttribute("aria-selected")).toBe("true");
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, -1, -1, 0]);
    // the arrows changed tabs only: no page was turned
    expect(pageKeys).not.toHaveBeenCalled();
  });

  it("doesn't take the focus when not asked", () => {
    act(() => root.render(<Harness focusRequest={0} />));
    expect(document.activeElement).not.toBe(tabs()[0]);
  });

  it("closes on Esc from inside, and the Esc goes no further", () => {
    act(() => root.render(<Harness focusRequest={0} />));
    key(host.querySelector("input")!, "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(pageKeys).not.toHaveBeenCalled();
  });
});
