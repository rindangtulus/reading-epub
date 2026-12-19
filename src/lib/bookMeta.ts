import type { BookMetadata, Contributor, LanguageMap } from "foliate-js/view.js";

/** Picks a displayable string from a plain string or a localized { lang: text } map. */
export function formatLanguageMap(value: LanguageMap | undefined | null): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  const first = Object.keys(value)[0];
  return first ? (value[first] ?? "") : "";
}

function formatContributor(c: string | Contributor | null | undefined): string {
  if (!c) return "";
  return (typeof c === "string" ? c : formatLanguageMap(c.name)).trim();
}

const listFormat = new Intl.ListFormat("id", { style: "long", type: "conjunction" });

/** "A", "A dan B", "A, B, dan C" from one or more contributors (authors, publishers). */
export function formatContributors(
  value: string | Contributor | Array<string | Contributor> | null | undefined,
): string {
  if (!value) return "";
  const list = Array.isArray(value) ? value : [value];
  return listFormat.format([...new Set(list.map(formatContributor).filter(Boolean))]);
}

export function formatAuthors(author: BookMetadata["author"]): string {
  return formatContributors(author);
}

export function getBookTitle(metadata: BookMetadata | undefined, fallback: string): string {
  return formatLanguageMap(metadata?.title).trim() || fallback;
}
