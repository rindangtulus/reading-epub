/** Pure helpers for the Library views: search, sort, and "terakhir dibaca" labels. */

export type SortKey = "title" | "author" | "last_opened" | "added" | "progress" | "shelf";
export type SortDir = "asc" | "desc";
export interface SortState {
  key: SortKey;
  dir: SortDir;
}

export const SORT_OPTIONS: ReadonlyArray<{ key: SortKey; label: string; defaultDir: SortDir }> = [
  { key: "title", label: "Judul", defaultDir: "asc" },
  { key: "author", label: "Penulis", defaultDir: "asc" },
  { key: "last_opened", label: "Terakhir dibaca", defaultDir: "desc" },
  { key: "added", label: "Tanggal ditambahkan", defaultDir: "desc" },
  { key: "progress", label: "Progres", defaultDir: "desc" },
  { key: "shelf", label: "Urutan rak", defaultDir: "asc" },
];

/** "Urutan rak" is always ascending (the first shelf first): its direction can't be changed. */
export const hasDirection = (key: SortKey) => key !== "shelf";

export const DEFAULT_SORT: SortState = { key: "title", dir: "asc" };

export const isSortState = (v: unknown): v is SortState =>
  typeof v === "object" &&
  v !== null &&
  SORT_OPTIONS.some((o) => o.key === (v as SortState).key) &&
  ((v as SortState).dir === "asc" || (v as SortState).dir === "desc");

/** The fields the list needs; BookRecord satisfies it. */
export interface ListableBook {
  id: number;
  title: string;
  author: string | null;
  progress: number;
  added_at: string;
  last_opened_at: string | null;
  /** Position on the shelves ("Urutan rak"); books without one sort as 0. */
  shelf_order?: number;
}

/** Lowercase, without diacritics, so "eneas" finds "Enéas". */
export function foldForSearch(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Books whose title or author contains every word of the query (any order). */
export function filterBooks<T extends ListableBook>(books: readonly T[], query: string): T[] {
  const words = foldForSearch(query).split(/\s+/).filter(Boolean);
  if (!words.length) return books.slice();
  return books.filter((b) => {
    const haystack = foldForSearch(`${b.title} ${b.author ?? ""}`);
    return words.every((w) => haystack.includes(w));
  });
}

const collator = new Intl.Collator("id", { numeric: true, sensitivity: "base" });

/**
 * Sorted copy. Missing values (no author, never opened) always go last whatever the direction;
 * ties fall back to title, then id, so the order is stable. "Urutan rak" uses `shelfOrderOf`
 * when given (a collection's own shelf order), else `shelf_order`.
 */
export function sortBooks<T extends ListableBook>(
  books: readonly T[],
  sort: SortState,
  shelfOrderOf: (book: T) => number = (b) => b.shelf_order ?? 0,
): T[] {
  const sign = sort.dir === "asc" || !hasDirection(sort.key) ? 1 : -1;
  const byTitle = (a: T, b: T) => collator.compare(a.title, b.title) || a.id - b.id;

  const primary = (a: T, b: T): number | null => {
    switch (sort.key) {
      case "title":
        return null;
      case "author":
        return compareMissingLast(a.author, b.author, (x, y) => sign * collator.compare(x, y));
      case "last_opened":
        return compareMissingLast(a.last_opened_at, b.last_opened_at, (x, y) => sign * compareIso(x, y));
      case "added":
        return sign * compareIso(a.added_at, b.added_at);
      case "progress":
        return sign * (a.progress - b.progress);
      case "shelf":
        return shelfOrderOf(a) - shelfOrderOf(b);
    }
  };

  return books.slice().sort((a, b) => {
    const p = primary(a, b);
    if (p) return p;
    return sort.key === "title" ? sign * byTitle(a, b) : byTitle(a, b);
  });
}

function compareMissingLast<V>(a: V | null, b: V | null, cmp: (a: V, b: V) => number): number {
  if (a == null || a === "") return b == null || b === "" ? 0 : 1;
  if (b == null || b === "") return -1;
  return cmp(a, b);
}

/** ISO 8601 UTC strings (as stored) compare correctly as text; Date parsing covers the rest. */
function compareIso(a: string, b: string): number {
  return Date.parse(a) - Date.parse(b) || (a < b ? -1 : a > b ? 1 : 0);
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "baru saja", "5 menit lalu", "kemarin", "2 hari lalu", … or "Belum dibaca". */
export function formatRelative(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "Belum dibaca";
  const then = new Date(iso);
  const ms = now.getTime() - then.getTime();
  if (Number.isNaN(ms)) return "";
  if (ms < MINUTE) return "baru saja";
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} menit lalu`;

  // Calendar days in local time, so 23:50 → 00:10 reads "kemarin", not "20 menit lalu" → "1 hari".
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(then)) / DAY);
  if (days <= 0) return `${Math.floor(ms / HOUR)} jam lalu`;
  if (days === 1) return "kemarin";
  if (days < 7) return `${days} hari lalu`;
  if (days < 30) return `${Math.floor(days / 7)} minggu lalu`;
  if (days < 365) return `${Math.max(1, Math.floor(days / 30))} bulan lalu`;
  return `${Math.floor(days / 365)} tahun lalu`;
}

/** Progress 0–1 → "45%" (whole numbers; anything above 0 shows at least 1%). */
export function formatProgress(progress: number): string {
  const p = Math.min(1, Math.max(0, progress || 0));
  return `${p > 0 && p < 0.01 ? 1 : Math.floor(p * 100)}%`;
}
