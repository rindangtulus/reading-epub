/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" only under `npm run tauri:test`: installs the test hooks (src/lib/testHooks.ts). */
  readonly VITE_TEST_HOOKS?: string;
}
