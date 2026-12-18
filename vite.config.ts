import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import process from "node:process";
import { fileURLToPath } from "node:url";

const host = process.env.TAURI_DEV_HOST;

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
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
  build: {
    // foliate-js uses top-level await; WebView2 (Chromium) and WebKitGTK/WKWebView support it.
    target: ["es2022", "chrome111", "safari16"],
  },
}));
