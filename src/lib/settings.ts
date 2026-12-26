import { useCallback, useEffect, useState } from "react";
import { trackWrite } from "./closeGuard";
import { getDb } from "./db";

/**
 * App settings in the `settings` table (key → JSON value). Reads are cached per session;
 * writes go straight to the DB.
 */
const cache = new Map<string, unknown>();
/** useSetting hooks per key: a value set by one of them reaches the others at once. */
const listeners = new Map<string, Set<(value: unknown) => void>>();

export async function getSetting<T>(key: string, isValid: (v: unknown) => v is T): Promise<T | undefined> {
  if (cache.has(key)) {
    const v = cache.get(key);
    return isValid(v) ? v : undefined;
  }
  const db = await getDb();
  const rows = await db.select<Array<{ value: string }>>("SELECT value FROM settings WHERE key = $1", [key]);
  let value: unknown;
  try {
    value = rows[0] ? JSON.parse(rows[0].value) : undefined;
  } catch {
    value = undefined; // corrupt value: fall back to the default
  }
  cache.set(key, value);
  return isValid(value) ? value : undefined;
}

export function setSetting(key: string, value: unknown): Promise<void> {
  cache.set(key, value);
  return trackWrite(
    getDb().then(async (db) => {
      await db.execute(
        "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [key, JSON.stringify(value)],
      );
    }),
  );
}

/**
 * A persisted setting as React state. `loaded` turns true once the stored value is known, so a
 * view can wait for it instead of flashing the default first. Invalid stored values are ignored.
 */
export function useSetting<T>(
  key: string,
  defaultValue: T,
  isValid: (v: unknown) => v is T,
): [value: T, setValue: (v: T) => void, loaded: boolean] {
  const [state, setState] = useState<{ value: T; loaded: boolean }>(() => {
    const cached = cache.get(key);
    return cache.has(key)
      ? { value: isValid(cached) ? cached : defaultValue, loaded: true }
      : { value: defaultValue, loaded: false };
  });

  useEffect(() => {
    if (state.loaded) return;
    let cancelled = false;
    getSetting(key, isValid)
      .then((v) => !cancelled && setState({ value: v ?? defaultValue, loaded: true }))
      .catch((err: unknown) => {
        console.error(`Setting ${key} not loaded`, err);
        if (!cancelled) setState((s) => ({ ...s, loaded: true }));
      });
    return () => {
      cancelled = true;
    };
    // defaultValue/isValid are expected to be stable for a given key, so they are not deps.
  }, [key, state.loaded]);

  // Another useSetting of the same key (e.g. the Pengaturan page) set a new value.
  useEffect(() => {
    const onChange = (v: unknown) => setState({ value: isValid(v) ? v : defaultValue, loaded: true });
    const set = listeners.get(key) ?? new Set();
    listeners.set(key, set);
    set.add(onChange);
    return () => {
      set.delete(onChange);
    };
    // defaultValue/isValid are expected to be stable for a given key, so they are not deps.
  }, [key]);

  const setValue = useCallback(
    (v: T) => {
      setState({ value: v, loaded: true });
      setSetting(key, v).catch((err: unknown) => console.error(`Setting ${key} not saved`, err));
      for (const fn of listeners.get(key) ?? []) fn(v);
    },
    [key],
  );

  return [state.value, setValue, state.loaded];
}
