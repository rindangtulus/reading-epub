// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReaderKeys, type ReaderKeyHandlers } from "./useReaderKeys";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const handlers = {
  onLeft: vi.fn(),
  onRight: vi.fn(),
  onFontSize: vi.fn(),
  onNextTheme: vi.fn(),
  onToggleFullscreen: vi.fn(),
  onEscape: vi.fn(),
} satisfies ReaderKeyHandlers;

function Harness() {
  useReaderKeys(handlers);
  return null;
}

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.clearAllMocks();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Harness />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const press = (init: KeyboardEventInit) =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true }));
  });

describe("useReaderKeys: F11 and Esc", () => {
  it("leaves Esc to an open dialog", () => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);
    press({ key: "Escape" });
    expect(handlers.onEscape).not.toHaveBeenCalled();
    dialog.remove();
    press({ key: "Escape" });
    expect(handlers.onEscape).toHaveBeenCalledTimes(1);
  });

  it("toggles full screen once per press of F11, also from a text field", () => {
    const input = document.createElement("input");
    document.body.append(input);
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "F11", bubbles: true, cancelable: true }));
    });
    press({ key: "F11", repeat: true });
    expect(handlers.onToggleFullscreen).toHaveBeenCalledTimes(1);
    // …while T in the field is typing, not a theme change
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "t", bubbles: true, cancelable: true }));
    });
    expect(handlers.onNextTheme).not.toHaveBeenCalled();
    input.remove();
  });
});
