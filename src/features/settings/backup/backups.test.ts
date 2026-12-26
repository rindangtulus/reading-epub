import { beforeEach, describe, expect, it, vi } from "vitest";
import { backupDate, compareRows, formatBackupTime, startRestore, UNSAVED_CHANGES, type RestorePreview } from "./backups";

const calls: string[] = [];
let failing: string | null = null;
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string) => {
    calls.push(command);
    if (command === failing) throw "gagal";
  }),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));
vi.mock("../../../lib/db", () => ({ closeDb: vi.fn(async () => void calls.push("close database")) }));

const { beforeAppClose } = await import("../../../lib/closeGuard");

beforeEach(() => {
  calls.length = 0;
  failing = null;
});

describe("startRestore", () => {
  it("saves pending changes, backs up, lets go of the database, then restarts", async () => {
    const off = beforeAppClose(async () => void calls.push("save position"));
    await startRestore();
    expect(calls).toEqual(["save position", "restore_start", "close database", "restart_app"]);
    off();
  });

  it("stops when a change can't be saved, or the current data can't be backed up", async () => {
    const off = beforeAppClose(async () => {}, () => true);
    await expect(startRestore()).rejects.toBe(UNSAVED_CHANGES);
    expect(calls).toEqual([]);
    off();
    failing = "restore_start";
    await expect(startRestore()).rejects.toBe("gagal");
    expect(calls).toEqual(["restore_start"]);
  });
});

describe("backup texts", () => {
  it("dates", () => {
    expect(backupDate(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(formatBackupTime(null)).toBe("tidak diketahui");
    expect(formatBackupTime("bukan tanggal")).toBe("tidak diketahui");
    expect(formatBackupTime("2026-12-26T12:00:00Z")).toContain("Desember 2026");
  });

  it("compares the backup with the current data", () => {
    const counts = { books: 1200, highlights: 3, bookmarks: 0, vocab: 7, lastOpened: null };
    const preview: RestorePreview = { file: "x", createdAt: null, appVersion: null, covers: 2, counts, current: null };
    expect(compareRows(preview)[0]).toEqual({ label: "Buku", backup: "1.200", current: "–" });
    expect(compareRows({ ...preview, current: { ...counts, books: 5 } })[0].current).toBe("5");
  });
});
