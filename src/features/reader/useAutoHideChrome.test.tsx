// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHROME_ATTR, CHROME_EDGE_PX, CHROME_IDLE_MS, useAutoHideChrome, type AutoHideChrome } from "./useAutoHideChrome";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let state: AutoHideChrome;
function Harness({ active, pinned }: { active: boolean; pinned: boolean }) {
  state = useAutoHideChrome(active, pinned);
  return (
    <header {...{ [CHROME_ATTR]: "" }}>
      <button type="button">Daftar isi</button>
    </header>
  );
}

let host: HTMLDivElement;
let root: Root;
const render = (active: boolean, pinned = false) => act(() => root.render(<Harness active={active} pinned={pinned} />));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const moveTo = (clientY: number) =>
  act(() => {
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: 300, clientY }));
  });
const button = () => host.querySelector("button")!;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("useAutoHideChrome", () => {
  it("shows everything outside full screen", () => {
    render(false);
    wait(CHROME_IDLE_MS * 3);
    expect(state).toEqual({ chromeVisible: true, cursorHidden: false });
  });

  it("hides bars and cursor after 2 seconds without mouse movement", () => {
    render(true);
    expect(state.chromeVisible).toBe(true);
    wait(CHROME_IDLE_MS - 50);
    expect(state.chromeVisible).toBe(true);
    wait(100);
    expect(state).toEqual({ chromeVisible: false, cursorHidden: true });
  });

  it("brings the bars back only near the top or bottom edge; any movement shows the cursor", () => {
    render(true);
    wait(CHROME_IDLE_MS + 10);
    moveTo(window.innerHeight / 2);
    expect(state).toEqual({ chromeVisible: false, cursorHidden: false });
    moveTo(CHROME_EDGE_PX);
    expect(state.chromeVisible).toBe(true);
    wait(CHROME_IDLE_MS + 10);
    moveTo(window.innerHeight - CHROME_EDGE_PX + 1);
    expect(state.chromeVisible).toBe(true);
  });

  it("keeps the bars while a panel is open, and hides them 2 seconds after it closes", () => {
    render(true, true);
    wait(CHROME_IDLE_MS * 3);
    expect(state.chromeVisible).toBe(true);
    render(true, false);
    wait(CHROME_IDLE_MS + 10);
    expect(state.chromeVisible).toBe(false);
  });

  it("keeps the bars while keyboard focus (Tab) is in them", () => {
    render(true);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
      button().focus();
    });
    wait(CHROME_IDLE_MS * 3);
    expect(state.chromeVisible).toBe(true);
    expect(document.activeElement).toBe(button());
  });

  it("hides the bars despite a clicked button's focus, and takes that focus away", () => {
    render(true);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
      window.dispatchEvent(new Event("pointerdown"));
      button().focus();
      // Esc after the click: in Chromium the button would now match :focus-visible
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    wait(CHROME_IDLE_MS + 10);
    expect(state.chromeVisible).toBe(false);
    expect(document.activeElement).not.toBe(button());
  });
});
