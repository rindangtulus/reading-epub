import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/**
 * Work that must finish before the app closes (e.g. writing the reading position). The Rust
 * side holds the close button's request, emits `app:close-requested`, and closes the window
 * when `finish_close` is called, or after a short timeout if the page doesn't answer.
 */
type Flusher = () => Promise<void>;

const flushers = new Set<Flusher>();
let installed = false;

/** Registers `flush` to run before the app closes; returns the unregister function. */
export function beforeAppClose(flush: Flusher): () => void {
  flushers.add(flush);
  return () => flushers.delete(flush);
}

/** Starts listening for the close request; call once at startup. */
export function installCloseGuard(): void {
  if (installed) return;
  installed = true;
  void listen("app:close-requested", async () => {
    await Promise.allSettled([...flushers].map((flush) => flush()));
    await invoke("finish_close");
  });
}
