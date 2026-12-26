import { describe, expect, it } from "vitest";
import { dbProblemText, type DbProblem, type DbStatus } from "./dbStatus";

const status = (problem: DbProblem | null, extra: Partial<DbStatus> = {}): DbStatus => ({
  problem,
  detail: null,
  dbPath: "C:\\data\\library.db",
  backupsDir: "C:\\data\\backups",
  backup: null,
  backupMade: false,
  dbVersion: 9,
  appVersion: 10,
  ...extra,
});

describe("dbProblemText", () => {
  it("has a title, what happened, and what to do for every problem", () => {
    for (const p of ["openFailed", "newerVersion", "backupFailed", "migrationFailed", "restoreIncomplete"] as const) {
      const t = dbProblemText(status(p));
      expect(t.title.length).toBeGreaterThan(0);
      expect(t.body.length).toBeGreaterThan(0);
      expect(t.hint.length).toBeGreaterThan(0);
    }
  });

  it("names both versions for a database from a newer app", () => {
    const t = dbProblemText(status("newerVersion", { dbVersion: 12, appVersion: 10 }));
    expect(t.body).toContain("database versi 12");
    expect(t.body).toContain("sampai versi 10");
  });

  it("says the data didn't change when a backup or a migration failed", () => {
    expect(dbProblemText(status("backupFailed")).body).toContain("pembaruan tidak dijalankan");
    expect(dbProblemText(status("migrationFailed")).body).toContain("sudah dibatalkan");
  });
});
