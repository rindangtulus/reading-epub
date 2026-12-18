import type { BookMetadata, Contributor, LanguageMap } from "foliate-js/view.js";

/** Picks a displayable string from a plain string or a localized { lang: text } map. */
export function formatLanguageMap(value: LanguageMap | undefined | null): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  const first = Object.keys(value)[0];
  return first ? (value[first] ?? "") : "";
}

function formatContributor(c: string | Contributor): string {
  return typeof c === "string" ? c : formatLanguageMap(c.name);
}

const listFormat = new Intl.ListFormat("id", { style: "long", type: "conjunction" });

export function formatAuthors(author: BookMetadata["author"]): string {
  if (!author) return "";
  const list = Array.isArray(author) ? author : [author];
  return listFormat.format(list.map(formatContributor).filter(Boolean));
}

export function getBookTitle(metadata: BookMetadata | undefined, fallback: string): string {
  return formatLanguageMap(metadata?.title).trim() || fallback;
}
