/** One third-party component in the app. */
export interface LicenseItem {
  name: string;
  version: string | null;
  /** SPDX expression, e.g. "MIT OR Apache-2.0". */
  license: string;
  /** Where its source code is. */
  source?: string;
  note?: string;
  /** Indexes in `LicenseList.texts`: many components share the same text. */
  texts: number[];
}

/** Made at build time by scripts/licenses.ts, imported as "virtual:third-party-licenses". */
export interface LicenseList {
  groups: Array<{ title: string; items: LicenseItem[] }>;
  texts: string[];
}

const foldText = (s: string) => s.trim().toLowerCase();

/** The groups with the components whose name or license contains `query`; empty groups are left out. */
export function filterLicenses(list: LicenseList, query: string): LicenseList["groups"] {
  const q = foldText(query);
  if (!q) return list.groups;
  return list.groups
    .map((g) => ({ ...g, items: g.items.filter((i) => foldText(`${i.name} ${i.license}`).includes(q)) }))
    .filter((g) => g.items.length > 0);
}
