import { describe, expect, it, vi } from "vitest";
import {
  getSaveProblems,
  reportSaveDropped,
  reportSaveFailure,
  reportSaveRecovered,
  retryFailedSaves,
  saveErrorReason,
} from "./saveProblems";

describe("saveErrorReason", () => {
  it("names the common causes in plain words", () => {
    expect(saveErrorReason("error returned from database: (code: 13) database or disk is full")).toBe("disk penuh");
    expect(saveErrorReason(new Error("attempt to write a readonly database"))).toBe("database hanya-baca");
    expect(saveErrorReason("error returned from database: (code: 5) database is locked")).toBe("database sedang dipakai");
  });
  it("says nothing for other errors (the toast shows them in its tooltip)", () => {
    expect(saveErrorReason(new Error("no such column: reread_chars"))).toBeNull();
  });
});

describe("save problem reports", () => {
  it("counts failing savers; all saved again shows 'recovered'", () => {
    const a = {};
    const b = {};
    const retryA = vi.fn();
    reportSaveFailure(a, "database or disk is full", retryA);
    reportSaveFailure(b, "database is locked", () => {});
    expect(getSaveProblems()).toMatchObject({ failing: 2, reason: "database sedang dipakai", recovered: false });
    retryFailedSaves();
    expect(retryA).toHaveBeenCalledOnce();
    reportSaveRecovered(a);
    expect(getSaveProblems()).toMatchObject({ failing: 1, recovered: false });
    reportSaveRecovered(b);
    expect(getSaveProblems()).toMatchObject({ failing: 0, recovered: true });
  });

  it("a saver that hands its position to a new Reader is not 'saved again'", () => {
    const a = {};
    reportSaveFailure(a, "disk is full", () => {});
    const version = getSaveProblems().version;
    reportSaveDropped(a);
    expect(getSaveProblems()).toMatchObject({ failing: 0, recovered: false });
    expect(getSaveProblems().version).toBe(version + 1);
    reportSaveRecovered(a); // unknown by now: no change
    expect(getSaveProblems().version).toBe(version + 1);
  });
});
