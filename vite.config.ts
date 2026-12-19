/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import process from "node:process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const host = process.env.TAURI_DEV_HOST;
/** Dev server port: 1420 normally; `npm run tauri:test` uses another so both can run at once. */
const port = Number(process.env.READING_EPUB_DEV_PORT) || 1420;

/**
 * Tauri only injects its CSP when it serves the built assets; during `tauri dev` on desktop the
 * webview loads Vite directly and would run with no CSP at all. So the dev server sends the
 * production CSP from tauri.conf.json (single source of truth), plus only what HMR needs:
 * - script-src: the hash of the one inline script Vite injects, the React Refresh preamble
 *   (computed from @vitejs/plugin-react's own preambleCode, so it follows plugin updates);
 * - connect-src: the Vite HMR websocket.
 */
function devContentSecurityPolicy(): string {
  const confPath = fileURLToPath(new URL("./src-tauri/tauri.conf.json", import.meta.url));
  const conf = JSON.parse(readFileSync(confPath, "utf8")) as {
    app: { security: { csp: Record<string, string> } };
  };
  const csp = { ...conf.app.security.csp };
  const preamble = react.preambleCode.replace("__BASE__", "/");
  const preambleHash = createHash("sha256").update(preamble).digest("base64");
  const hmrSocket = host ? `ws://${host}:${port + 1}` : `ws://localhost:${port}`;
  csp["script-src"] = `${csp["script-src"]} 'sha256-${preambleHash}'`;
  csp["connect-src"] = `${csp["connect-src"]} ${hmrSocket}`;
  return Object.entries(csp)
    .map(([directive, sources]) => `${directive} ${sources}`)
    .join("; ");
}

/**
 * pdf.js was removed from the vendored foliate-js (EPUB-only app, see VENDOR.md), but view.js
 * still has `await import('./pdf.js')`. Resolve that one import to a stub so foliate-js stays
 * unmodified and opening a PDF fails with a clear error instead of breaking the build.
 */
function foliateWithoutPdf(): Plugin {
  const STUB_ID = "\0foliate-pdf-stub";
  return {
    name: "foliate-without-pdf",
    enforce: "pre",
    resolveId(source, importer) {
      if (source === "./pdf.js" && importer && /[\\/]foliate-js[\\/]view\.js$/.test(importer)) {
        return STUB_ID;
      }
      return null;
    },
    load(id) {
      if (id !== STUB_ID) return null;
      return 'export const makePDF = () => { throw new Error("PDF tidak didukung: aplikasi ini khusus EPUB.") }';
    },
  };
}

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [foliateWithoutPdf(), react(), tailwindcss()],

  resolve: {
    // Vendored foliate-js, imported as "foliate-js/view.js" (types in src/types/foliate.d.ts).
    alias: {
      "foliate-js": fileURLToPath(new URL("./src/vendor/foliate-js", import.meta.url)),
    },
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    headers: { "Content-Security-Policy": devContentSecurityPolicy() },
    port,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: port + 1,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
  test: {
    // Vitest empties CSS imports unless listed; a test compares global.css with themes.ts.
    css: { include: [/[\\/]styles[\\/]global\.css/] },
  },
  build: {
    // foliate-js uses top-level await; WebView2 (Chromium) and WebKitGTK/WKWebView support it.
    target: ["es2022", "chrome111", "safari16"],
  },
}));
