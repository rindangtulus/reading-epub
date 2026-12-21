// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGlobalShortcuts } from "../../lib/useGlobalShortcuts";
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

  it("names Ctrl on Windows and Linux, ⌘ on a Mac", () => {
    const combo = READER_SHORTCUTS[1].combos[0];
    expect(keyCaps(combo, false)).toEqual(["Ctrl", "="]);
    expect(keyCaps(combo, true)).toEqual(["⌘", "="]);
    expect(keyCaps(READER_SHORTCUTS[3].combos[0], true)).toEqual(["T"]);
  });
});
