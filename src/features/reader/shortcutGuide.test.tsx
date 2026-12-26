// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHORTCUT_PANEL_ATTR, useGlobalShortcuts } from "../../lib/useGlobalShortcuts";
import { keyCaps, READER_SHORTCUTS } from "./shortcutGuide";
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
const onImport = vi.fn();
const onOpenVocab = vi.fn();

function Harness() {
  useReaderKeys(handlers);
  useGlobalShortcuts({ onImport, onOpenVocab });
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

const calls = () => ({
  ...Object.fromEntries(Object.entries(handlers).map(([k, fn]) => [k, fn.mock.calls.length])),
  import: onImport.mock.calls.length,
  vocab: onOpenVocab.mock.calls.length,
});

describe("READER_SHORTCUTS", () => {
  it("lists only shortcuts that do what the guide says", () => {
    for (const entry of READER_SHORTCUTS) {
      for (const combo of entry.combos) {
        vi.clearAllMocks();
        press(combo.event);
        const fired = Object.entries(calls()).filter(([, n]) => n > 0).map(([k]) => k);
        // ← and → share one entry: left and right
        const expected = combo.event.key === "ArrowRight" ? "onRight" : entry.action;
        expect(fired, `${entry.label}: ${combo.keys.join("+")}`).toEqual([expected]);
      }
    }
  });

  it("shows the font size keys with the step they take", () => {
    const [bigger, smaller] = READER_SHORTCUTS[1].combos;
    press(bigger.event);
    press(smaller.event);
    press(READER_SHORTCUTS[2].combos[0].event);
    expect(handlers.onFontSize.mock.calls).toEqual([[1], [-1], [0]]);
  });

  it("while the Aa panel is open, only font size, theme and full screen act (Esc closes the panel)", () => {
    const panel = document.createElement("dialog");
    panel.setAttribute("open", "");
    panel.setAttribute(SHORTCUT_PANEL_ATTR, "");
    document.body.append(panel);
    try {
      const allowed = new Set(["onFontSize", "onNextTheme", "onToggleFullscreen"]);
      for (const entry of READER_SHORTCUTS) {
        for (const combo of entry.combos) {
          vi.clearAllMocks();
          press(combo.event);
          const fired = Object.entries(calls()).filter(([, n]) => n > 0).map(([k]) => k);
          const action = combo.event.key === "ArrowRight" ? "onRight" : entry.action;
          expect(fired, `${entry.label}: ${combo.keys.join("+")}`).toEqual(allowed.has(action) ? [action] : []);
        }
      }
      // Shift+T and Ctrl+Shift+= ("+") too; Alt never
      vi.clearAllMocks();
      press({ key: "T", shiftKey: true });
      press({ key: "+", ctrlKey: true, shiftKey: true });
      press({ key: "t", altKey: true });
      expect(calls()).toMatchObject({ onNextTheme: 1, onFontSize: 1 });
    } finally {
      panel.remove();
    }
    // closed again: everything acts
    vi.clearAllMocks();
    press({ key: "ArrowRight" });
    press({ key: "o", ctrlKey: true });
    expect(calls()).toMatchObject({ onRight: 1, import: 1 });
  });

  it("names Ctrl on Windows and Linux, ⌘ on a Mac", () => {
    const combo = READER_SHORTCUTS[1].combos[0];
    expect(keyCaps(combo, false)).toEqual(["Ctrl", "="]);
    expect(keyCaps(combo, true)).toEqual(["⌘", "="]);
    expect(keyCaps(READER_SHORTCUTS[3].combos[0], true)).toEqual(["T"]);
  });
});
