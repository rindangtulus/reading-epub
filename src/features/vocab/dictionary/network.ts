import { useEffect, useState, useSyncExternalStore } from "react";
import { getSetting, setSetting } from "../../../lib/settings";
import type { DictSource } from "./types";

/**
 * Whether the dictionaries can be reached (CLAUDE.md "Mencari arti"): `navigator.onLine`, and the
 * last request. There is no separate test request: a lookup that gets no answer within 5 seconds
 * is the test, and the app then counts itself offline for a while (or until the system says it
 * is online again), so it doesn't keep waiting on every selection.
 */
export const OFFLINE_HOLD_MS = 30_000;

const QUOTA_KEY = "dictionary.quotaUntil";

let offlineUntil = 0;
let quotaUntil: Partial<Record<DictSource, number>> = {};
let quotaLoaded = false;
const listeners = new Set<() => void>();
let version = 0;

function notify() {
  version++;
  for (const fn of listeners) fn();
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    offlineUntil = 0;
    notify();
  });
  window.addEventListener("offline", notify);
}

const systemOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;

export function isOnline(now = Date.now()): boolean {
  return systemOnline() && now >= offlineUntil;
}

/** A request got no answer: offline for OFFLINE_HOLD_MS. */
export function markOffline(now = Date.now()): void {
  offlineUntil = now + OFFLINE_HOLD_MS;
  notify();
  setTimeout(notify, OFFLINE_HOLD_MS + 50);
}

/** A request was answered. */
export function markOnline(): void {
  if (offlineUntil === 0) return;
  offlineUntil = 0;
  notify();
}

/** The next midnight UTC: when a daily quota without a stated time is assumed back. */
export function nextUtcMidnight(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

const isQuotaMap = (v: unknown): v is Partial<Record<DictSource, number>> =>
  !!v && typeof v === "object" && Object.values(v).every((x) => typeof x === "number");

/** Reads the quota state kept from earlier sessions (once), so a restart doesn't ask again. */
export async function loadQuota(): Promise<void> {
  if (quotaLoaded) return;
  quotaLoaded = true;
  try {
    quotaUntil = { ...(await getSetting(QUOTA_KEY, isQuotaMap)), ...quotaUntil };
  } catch (err) {
    console.error("Dictionary quota state not loaded", err);
  }
}

export function quotaExhausted(source: DictSource, now = Date.now()): boolean {
  return (quotaUntil[source] ?? 0) > now;
}

/** A dictionary's daily quota is used up until `until` (else the next midnight UTC). */
export function markQuota(source: DictSource, until?: number, now = Date.now()): void {
  quotaUntil = { ...quotaUntil, [source]: until && until > now ? until : nextUtcMidnight(now) };
  setSetting(QUOTA_KEY, quotaUntil).catch((err: unknown) => console.error("Quota state not saved", err));
  notify();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Whether the dictionaries can be reached, as React state (changes re-render). */
export function useOnline(): boolean {
  useSyncExternalStore(subscribe, () => version);
  // Re-check when the offline hold runs out.
  const [, tick] = useState(0);
  const online = isOnline();
  useEffect(() => {
    if (online || !systemOnline()) return;
    const t = setTimeout(() => tick((n) => n + 1), Math.max(0, offlineUntil - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [online]);
  return online;
}
