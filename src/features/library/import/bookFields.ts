import type { BookMetadata, Collection, Section } from "foliate-js/view.js";
import { formatContributors, formatLanguageMap } from "../../../lib/bookMeta";

/** Metadata columns of the `books` table, derived purely from what foliate-js parsed. */
export interface BookFields {
  title: string;
  author: string | null;
  description: string | null;
  publisher: string | null;
  language: string | null;
  published_date: string | null;
  series: string | null;
  series_index: number | null;
  length_estimate: number;
}

const orNull = (s: string | null | undefined): string | null => {
  const t = s?.trim();
  return t ? t : null;
};

/** File name without folders and without the .epub extension. */
export function titleFromFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  return base.replace(/\.epub$/i, "").trim() || base;
}

/**
 * Book length in bytes of the linear spine documents (markup included). Used to size spines
 * and estimate pages; 0 when foliate-js reports no sizes.
 */
export function lengthEstimate(sections: readonly Section[]): number {
  return sections.reduce(
    (sum, s) => sum + (s.linear !== "no" && typeof s.size === "number" && s.size > 0 ? s.size : 0),
    0,
  );
}

/**
 * First series with a name. foliate-js gives an array for EPUB 3 metadata, a single object for
 * Calibre metadata, and (because of an operator-precedence quirk in epub.js) sometimes an object
 * without a name; all are handled here.
 */
export function pickSeries(
  series: Collection[] | Collection | null | undefined,
): { name: string; index: number | null } | null {
  const list = Array.isArray(series) ? series : series ? [series] : [];
  for (const s of list) {
    const name = formatLanguageMap(s?.name).trim();
    if (!name) continue;
    const pos = typeof s.position === "number" ? s.position : parseFloat(String(s.position ?? ""));
    return { name, index: Number.isFinite(pos) ? pos : null };
  }
  return null;
}

/**
 * EPUB 3 series straight from the package document. Needed because foliate-js (epub.js
 * getMetadata) loses it: `series?.map(...) ?? calibre ? {calibre} : null` parses as
 * `(series ?? calibre) ? {calibre} : null`, so an EPUB 3 series comes back without a name.
 */
export function seriesFromOpf(opf: Document | undefined): Collection | null {
  if (!opf) return null;
  const metas = Array.from(opf.getElementsByTagNameNS("*", "meta"));
  const refining = (id: string, property: string) =>
    metas
      .find((m) => m.getAttribute("refines") === `#${id}` && m.getAttribute("property") === property)
      ?.textContent?.trim();
  for (const meta of metas) {
    if (meta.getAttribute("property") !== "belongs-to-collection") continue;
    const id = meta.getAttribute("id");
    if (!id || refining(id, "collection-type") !== "series") continue;
    const name = meta.textContent?.trim();
    if (name) return { name, position: refining(id, "group-position") };
  }
  return null;
}

/** ISO date/datetime → "YYYY-MM-DD" (or "YYYY-MM" / "YYYY"); other strings are kept as-is. */
export function normalizeDate(value: string | null | undefined): string | null {
  const t = orNull(value);
  if (!t) return null;
  const m = /^(\d{4})(-\d{2})?(-\d{2})?/.exec(t);
  return m ? m[0] : t;
}

export function bookFieldsFrom(
  metadata: BookMetadata | undefined,
  sections: readonly Section[],
  fileName: string,
  opf?: Document,
): BookFields {
  const series = pickSeries(metadata?.belongsTo?.series) ?? pickSeries(seriesFromOpf(opf));
  const language = Array.isArray(metadata?.language) ? metadata.language[0] : metadata?.language;
  return {
    title: formatLanguageMap(metadata?.title).trim() || titleFromFileName(fileName),
    author: orNull(formatContributors(metadata?.author)),
    description: orNull(metadata?.description),
    publisher: orNull(formatContributors(metadata?.publisher)),
    language: orNull(language),
    published_date: normalizeDate(metadata?.published),
    series: series?.name ?? null,
    series_index: series?.index ?? null,
    length_estimate: lengthEstimate(sections),
  };
}
