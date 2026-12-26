// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPendingChanges } from "../../lib/closeGuard";
import { normalizeNote } from "./highlightsRepo";
import { useDebouncedSave, type SaveStatus } from "./useDebouncedSave";

vi.mock("../../lib/db", () => ({ getDb: vi.fn() }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const save = vi.fn(async (_: string | null) => {});
let status: SaveStatus = "idle";
function Harness({ value }: { value: string | null }) {
  status = useDebouncedSave(value, save, 500).status;
  return null;
}

let host: HTMLDivElement;
let root: Root;
const render = (value: string | null) => act(() => root.render(<Harness value={value} />));
beforeEach(() => {
  vi.useFakeTimers();
  save.mockClear();
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useDebouncedSave", () => {
  it("saves once, 500 ms after the last change", async () => {
    render("a");
    render("ab");
    await act(() => vi.advanceTimersByTimeAsync(300));
    render("abc");
    await act(() => vi.advanceTimersByTimeAsync(499));
    expect(save).not.toHaveBeenCalled();
    expect(status).toBe("pending");
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(save.mock.calls).toEqual([["abc"]]);
    expect(status).toBe("saved");
    act(() => root.unmount());
    expect(save).toHaveBeenCalledTimes(1); // nothing new to save on close
  });

  it("saves what is still waiting when it closes", async () => {
    render("x");
    render("xy");
    act(() => root.unmount());
    await act(() => vi.runAllTimersAsync());
    expect(save.mock.calls).toEqual([["xy"]]);
  });

  it("saves no note (null) when the text is emptied", async () => {
    render("note");
    render(normalizeNote("  \n "));
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(save.mock.calls).toEqual([[null]]);
    act(() => root.unmount());
  });
});

describe("normalizeNote", () => {
  it("trims, and an empty note is none", () => {
    expect(normalizeNote("  satu \n")).toBe("satu");
    expect(normalizeNote(" \n\t")).toBeNull();
  });

  it("saves what is being typed when the app closes, or before a backup", async () => {
    render("a");
    render("ab");
    await act(async () => expect(await flushPendingChanges()).toBe(true));
    expect(save).toHaveBeenCalledExactlyOnceWith("ab");
  });

  it("reports a note that can't be saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render("a");
    save.mockRejectedValueOnce(new Error("disk full"));
    render("ab");
    await act(async () => expect(await flushPendingChanges()).toBe(false));
    await act(async () => expect(await flushPendingChanges()).toBe(true)); // saved the second time
    vi.restoreAllMocks();
  });
});
