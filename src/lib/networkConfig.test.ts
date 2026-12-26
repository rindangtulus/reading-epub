import { describe, expect, it } from "vitest";
import conf from "../../src-tauri/tauri.conf.json";
import capability from "../../src-tauri/capabilities/default.json";

// The network rules of CLAUDE.md, locked: a change here must be a deliberate decision.

describe("network configuration", () => {
  it("keeps the CSP to 'self', blob:, data: and IPC, with scripts from the app only", () => {
    const csp: Record<string, string> = conf.app.security.csp;
    expect(csp["script-src"]).toBe("'self'");
    const allowed = new Set(["'self'", "'none'", "'unsafe-inline'", "blob:", "data:", "ipc:", "http://ipc.localhost"]);
    for (const [directive, value] of Object.entries(csp)) {
      for (const source of value.split(/\s+/)) {
        expect(allowed.has(source), `${directive}: ${source}`).toBe(true);
      }
    }
    expect(csp["style-src"]).not.toContain("http");
    expect(csp["connect-src"].split(/\s+/).filter((s) => /^https?:/.test(s))).toEqual(["http://ipc.localhost"]);
  });

  it("allows HTTP only to the dictionaries, and checks every redirect against that list", () => {
    const http = capability.permissions.find(
      (p): p is { identifier: string; allow: Array<{ url: string }> } =>
        typeof p === "object" && p.identifier === "http:default",
    );
    expect(http?.allow.map((a) => a.url)).toEqual([
      "https://api.dictionaryapi.dev/*",
      "https://api.mymemory.translated.net/*",
      "https://ssl.gstatic.com/dictionary/static/sounds/*",
    ]);
    expect(conf.plugins.http.scopeRedirects).toBe(true);
  });
});
