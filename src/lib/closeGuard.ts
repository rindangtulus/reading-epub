import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/**
 * Changes that aren't in the database yet (the reading position, a note being typed, settings):
 * they are written before the app closes, and before a backup or a restore. The Rust side holds
 * the close button's request, emits `app:close-requested`, and closes the window when
 * `finish_close` is called, or after a short timeout if the page doesn't answer.
 */
interface Pending {
  flush(): Promise<unknown>;
  /** True while a change is still not saved, e.g. after a failed write. */
  unsaved?(): boolean;
}

const registered = new Set<Pending>();
/** Writes under way that belong to nothing registered (any more). */
const writes = new Set<Promise<unknown>>();
let installed = false;

/** Registers `flush` to run before the app closes or a backup; returns the unregister function. */
export function beforeAppClose(flush: () => Promise<unknown>, unsaved?: () => boolean): () => void {
  const pending: Pending = { flush, unsaved };
  registered.add(pending);
  return () => registered.delete(pending);
}

/** A write the app must wait for before it closes or makes a backup. Returns the same promise. */
export function trackWrite<T>(write: Promise<T>): Promise<T> {
  writes.add(write);
  const done = () => writes.delete(write);
  write.then(done, done);
  return write;
}

/** Writes every pending change now. False when something could not be saved. */
export async function flushPendingChanges(): Promise<boolean> {
  let saved = true;
  const wait = async (list: Promise<unknown>[]) => {
    const results = await Promise.allSettled(list);
    if (results.some((r) => r.status === "rejected")) saved = false;
  };
  await wait([...writes, ...[...registered].map((p) => p.flush())]);
  // A flush may start a write of its own.
  while (writes.size) await wait([...writes]);
  return saved && ![...registered].some((p) => p.unsaved?.());
}

/** Starts listening for the close request; call once at startup. */
export function installCloseGuard(): void {
  if (installed) return;
  installed = true;
  void listen("app:close-requested", async () => {
    await flushPendingChanges();
    await invoke("finish_close");
  });
}
