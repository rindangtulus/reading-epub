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
  onHighlight: vi.fn(),
  onHighlightNote: vi.fn(),
  onSaveWord: vi.fn(),
  onToggleSidebar: vi.fn(),
  onToggleBookmark: vi.fn(),
  onFind: vi.fn(),
  onFindStep: vi.fn(),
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

describe("useReaderKeys: H and N", () => {
  it("highlights (H) and highlights with a note (N), once per press, any case", () => {
    press({ key: "h" });
    press({ key: "N" });
    press({ key: "h", repeat: true });
    expect(handlers.onHighlight).toHaveBeenCalledTimes(1);
    expect(handlers.onHighlightNote).toHaveBeenCalledTimes(1);
  });

  it("does nothing while typing (the note box) or with a modifier", () => {
    const textarea = document.createElement("textarea");
    document.body.append(textarea);
    act(() => {
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "n", bubbles: true, cancelable: true }));
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "h", bubbles: true, cancelable: true }));
    });
    press({ key: "h", ctrlKey: true });
    press({ key: "n", altKey: true });
    textarea.remove();
    expect(handlers.onHighlight).not.toHaveBeenCalled();
    expect(handlers.onHighlightNote).not.toHaveBeenCalled();
  });
});

describe("useReaderKeys: sidebar and bookmark", () => {
  it("opens the sidebar with S and marks the page with Ctrl/Cmd + B, once per press", () => {
    press({ key: "s" });
    press({ key: "b", ctrlKey: true });
    press({ key: "B", metaKey: true });
    press({ key: "b", ctrlKey: true, repeat: true });
    press({ key: "b", ctrlKey: true, shiftKey: true });
    expect(handlers.onToggleSidebar).toHaveBeenCalledTimes(1);
    expect(handlers.onToggleBookmark).toHaveBeenCalledTimes(2);
  });

  it("leaves S and B to a text field (the highlight search)", () => {
    const input = document.createElement("input");
    document.body.append(input);
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "s", bubbles: true, cancelable: true }));
    });
    input.remove();
    press({ key: "b" });
    expect(handlers.onToggleSidebar).not.toHaveBeenCalled();
    expect(handlers.onToggleBookmark).not.toHaveBeenCalled();
  });
});

describe("useReaderKeys: search", () => {
  const fromInput = (init: KeyboardEventInit) => {
    const input = document.createElement("input");
    document.body.append(input);
    const e = new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true });
    act(() => {
      input.dispatchEvent(e);
    });
    input.remove();
    return e;
  };

  it("opens the search with Ctrl/Cmd + F, also from a text field, and stops the browser's own", () => {
    press({ key: "f", ctrlKey: true });
    press({ key: "F", metaKey: true });
    press({ key: "f", ctrlKey: true, repeat: true });
    press({ key: "f" });
    const e = fromInput({ key: "f", ctrlKey: true });
    expect(e.defaultPrevented).toBe(true);
    expect(handlers.onFind).toHaveBeenCalledTimes(3);
  });

  it("steps through the hits with F3 and Shift+F3, also from the search box", () => {
    press({ key: "F3" });
    press({ key: "F3", shiftKey: true });
    fromInput({ key: "F3" });
    expect(handlers.onFindStep.mock.calls).toEqual([[1], [-1], [1]]);
  });

  it("leaves Ctrl/Cmd + F to an open dialog", () => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);
    press({ key: "f", ctrlKey: true });
    dialog.remove();
    expect(handlers.onFind).not.toHaveBeenCalled();
  });
});
