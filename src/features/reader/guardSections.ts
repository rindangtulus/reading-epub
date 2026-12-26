import { isSectionType, sanitizeSection, type SectionType } from "./sanitizeSection";

/** What foliate-js's loader dispatches before a resource becomes a blob URL ("data" event). */
export interface SectionDataDetail {
  data: unknown;
  type: unknown;
  readonly name: string;
}

/** foliate-js's loader asks before loading a resource ("load" event); scripts are refused. */
interface ResourceLoadDetail {
  isScript?: boolean;
  allow: boolean | Promise<boolean>;
}

/** Shown instead of a chapter that couldn't be cleaned (never the uncleaned chapter). */
export const SECTION_ERROR_ATTR = "data-reading-epub-section-error";
export const SECTION_ERROR_PAGE =
  '<?xml version="1.0" encoding="utf-8"?>\n' +
  `<html xmlns="http://www.w3.org/1999/xhtml" lang="id" ${SECTION_ERROR_ATTR}="">` +
  "<head><title>Bab tidak bisa ditampilkan</title></head><body>" +
  "<h1>Bab ini tidak bisa ditampilkan</h1>" +
  "<p>Isinya gagal diperiksa dari kode yang bisa menghubungi internet, jadi tidak ditampilkan. " +
  "Bab lain tetap bisa dibaca.</p></body></html>";

/**
 * Replaces `detail.data` with the cleaned section. When cleaning throws, the chapter becomes
 * SECTION_ERROR_PAGE and `onFailed` gets its href; a section that failed to load at all keeps
 * failing the way foliate-js handles it.
 */
export function cleanSectionData(
  detail: SectionDataDetail,
  onFailed: (href: string, err: unknown) => void,
  sanitize: (markup: string, type: SectionType) => string = sanitizeSection,
): void {
  const type = detail.type;
  if (!isSectionType(type)) return;
  const result = Promise.resolve(detail.data).then((data) => {
    try {
      return { data: sanitize(String(data), type), type: type as string };
    } catch (err) {
      onFailed(detail.name, err);
      return { data: SECTION_ERROR_PAGE, type: "application/xhtml+xml" };
    }
  });
  detail.data = result.then((r) => r.data);
  detail.type = result.then(
    (r) => r.type,
    () => type,
  );
}

interface GuardableBook {
  transformTarget?: EventTarget;
  sections: Array<{ id: string | number }>;
}

const failedSections = new WeakMap<object, Set<string>>();

/**
 * Cleans every section of `book` before it is rendered (see sanitizeSection) and refuses its
 * script files. False when the book has no hook for that (old MOBI): it must not be shown.
 */
export function guardBookSections(book: GuardableBook): boolean {
  const target = book.transformTarget;
  if (!target) return false;
  const failed = new Set<string>();
  failedSections.set(book, failed);
  target.addEventListener("load", (e) => {
    const detail = (e as CustomEvent<ResourceLoadDetail>).detail;
    if (detail.isScript) detail.allow = false;
  });
  target.addEventListener("data", (e) => {
    cleanSectionData((e as CustomEvent<SectionDataDetail>).detail, (href, err) => {
      failed.add(href);
      console.error(`Section not shown: cleaning ${href} failed`, err);
    });
  });
  return true;
}

/** Whether section `index` of `book` is showing SECTION_ERROR_PAGE (its position isn't saved). */
export function sectionFailed(book: GuardableBook | null | undefined, index: number | undefined): boolean {
  if (!book || index === undefined) return false;
  const id = book.sections[index]?.id;
  return id !== undefined && (failedSections.get(book)?.has(String(id)) ?? false);
}
