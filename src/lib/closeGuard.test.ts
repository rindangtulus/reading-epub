import { describe, expect, it, vi } from "vitest";
import { beforeAppClose, flushPendingChanges, trackWrite } from "./closeGuard";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));

describe("flushPendingChanges", () => {
  it("runs every registered flush, and none that was unregistered", async () => {
    const a = vi.fn(async () => {});
    const b = vi.fn(async () => {});
    const offA = beforeAppClose(a);
    beforeAppClose(b)();
    expect(await flushPendingChanges()).toBe(true);
    expect(a).toHaveBeenCalledOnce();
    expect(b).not.toHaveBeenCalled();
    offA();
  });

  it("waits for writes under way, also those a flush starts", async () => {
    let written = 0;
    const slow = () =>
      trackWrite(new Promise<void>((resolve) => setTimeout(() => resolve(void (written += 1)), 10)));
    void slow();
    const off = beforeAppClose(async () => void slow());
    expect(await flushPendingChanges()).toBe(true);
    expect(written).toBe(2);
    off();
  });

  it("says so when something could not be saved", async () => {
    let unsaved = true;
    const off = beforeAppClose(async () => {}, () => unsaved);
    expect(await flushPendingChanges()).toBe(false);
    unsaved = false;
    expect(await flushPendingChanges()).toBe(true);
    off();
    trackWrite(Promise.reject(new Error("disk full"))).catch(() => {});
    expect(await flushPendingChanges()).toBe(false);
    expect(await flushPendingChanges()).toBe(true);
  });
});
