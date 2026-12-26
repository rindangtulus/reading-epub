/**
 * Minimal type declarations for the vendored foliate-js (src/vendor/foliate-js).
 * Imported as "foliate-js/*", aliased in vite.config.ts. Only the parts the app uses are typed;
 * extend as features need more of the API.
 */
declare module "foliate-js/view.js" {
  /** A string, or a map of language code → string (EPUB metadata can be localized). */
  export type LanguageMap = string | Record<string, string>;

  export interface Contributor {
    name: LanguageMap;
    sortAs?: LanguageMap;
    role?: string[];
  }

  /** A series or collection the book belongs to. `position` may be "2.2.1" in EPUB. */
  export interface Collection {
    name?: LanguageMap;
    position?: string | number;
  }

  export interface BookMetadata {
    title?: LanguageMap;
    subtitle?: LanguageMap;
    author?: string | Contributor | Array<string | Contributor>;
    language?: string | string[];
    publisher?: string | Contributor | Array<string | Contributor>;
    published?: string;
    description?: string;
    identifier?: string;
    /** foliate-js may give an array (EPUB 3) or a single object (Calibre metadata) for series. */
    belongsTo?: {
      collection?: Collection[] | null;
      series?: Collection[] | Collection | null;
    };
  }

  export interface TocItem {
    /** Assigned by foliate-js when the book is opened. */
    id?: number;
    label: string;
    href: string;
    subitems?: TocItem[] | null;
  }

  export interface Section {
    id: string | number;
    linear?: string;
    size?: number;
    /** A link in this section, as a path inside the book (unchanged when external). */
    resolveHref?(href: string): string;
    /** Parses the section's document (not rendered); missing for sections without one. */
    createDocument?(): Promise<Document>;
  }

  export interface Book {
    metadata?: BookMetadata;
    toc?: TocItem[] | null;
    pageList?: TocItem[] | null;
    sections: Section[];
    dir?: "ltr" | "rtl";
    rendition?: { layout?: "reflowable" | "pre-paginated" };
    getCover?(): Promise<Blob | null> | null;
    /** EPUB only: the parsed package document. */
    resources?: { opf?: Document };
    /** Where resources are announced before they become blob URLs ("load", "data" events). */
    transformTarget?: EventTarget;
    /** A file inside the book as text; null when it doesn't exist. */
    loadText?(uri: string): Promise<string | null>;
    isExternal?(uri: string): boolean;
    /** Frees the book's blob URLs and loader (EPUB). */
    destroy?(): void;
  }

  export interface RelocateDetail {
    /** Progress through the whole book, 0–1. */
    fraction: number;
    section?: { current: number; total: number };
    location?: { current: number; next: number; total: number };
    /** Remaining size in foliate-js "time units" (1600 bytes): to the end of the section, of the book. */
    time?: { section: number; total: number };
    tocItem?: TocItem | null;
    pageItem?: TocItem | null;
    cfi: string;
    range?: Range;
  }

  export interface LoadDetail {
    doc: Document;
    index: number;
  }

  export interface ExternalLinkDetail {
    a: HTMLAnchorElement;
    href_: string;
  }

  /** The paginator (`<foliate-paginator>`) or fixed-layout (`<foliate-fxl>`) renderer. */
  /** Where to go inside a section; `anchor` returns a Range/Element or a fraction (0 = start). */
  export interface ResolvedTarget {
    index: number;
    anchor?: (doc: Document) => Range | Element | number | null | undefined;
  }

  export interface Renderer extends HTMLElement {
    setStyles?(styles: string | [string, string]): void;
    goTo(target: ResolvedTarget): Promise<void>;
    /** Paginator only: on the last page of the last linear section. */
    readonly atEnd?: boolean;
    next(distance?: number): Promise<void>;
    prev(distance?: number): Promise<void>;
    /** The documents shown now (the paginator: one section; fixed layout: one or two pages). */
    getContents?(): Array<{ doc: Document; index?: number; overlayer?: import("foliate-js/overlayer.js").Overlayer }>;
    /** Paginator only: lays the section out again, keeping the reading position (its anchor). */
    render?(): void;
    /** Paginator only: scrolled mode, and the visible part of the section (px along the flow). */
    readonly scrolled?: boolean;
    readonly start?: number;
    readonly end?: number;
    readonly viewSize?: number;
  }

  export interface ViewEventMap extends HTMLElementEventMap {
    relocate: CustomEvent<RelocateDetail>;
    load: CustomEvent<LoadDetail>;
    "external-link": CustomEvent<ExternalLinkDetail>;
    link: CustomEvent<{ a: HTMLAnchorElement; href: string }>;
    /** A section's overlayer was created (the section was rendered): draw its annotations. */
    "create-overlay": CustomEvent<{ index: number }>;
    /** addAnnotation resolved the annotation's range: paint it with `draw`. */
    "draw-annotation": CustomEvent<DrawAnnotationDetail>;
    /** An annotation was clicked. */
    "show-annotation": CustomEvent<{ value: string; index: number; range: Range }>;
  }

  /** What addAnnotation takes: `value` is the CFI; other fields travel to draw-annotation. */
  export interface Annotation {
    value: string;
    [key: string]: unknown;
  }

  export type DrawFunction = (rects: DOMRectList, options?: Record<string, unknown>) => SVGElement;

  export interface DrawAnnotationDetail {
    draw(func: DrawFunction, options?: Record<string, unknown>): void;
    annotation: Annotation;
    doc: Document;
    range: Range;
  }

  export class View extends HTMLElement {
    book?: Book;
    renderer?: Renderer;
    isFixedLayout: boolean;
    /** The book's language, from its metadata. */
    language?: { canonical?: string };
    lastLocation?: RelocateDetail | null;
    open(book: File | Blob | string | Book): Promise<void>;
    close(): void;
    init(options: { lastLocation?: string | null; showTextStart?: boolean }): Promise<void>;
    goTo(target: string | number): Promise<unknown>;
    goToFraction(fraction: number): Promise<void>;
    goLeft(): Promise<void>;
    goRight(): Promise<void>;
    prev(distance?: number): Promise<void>;
    next(distance?: number): Promise<void>;
    /** Where each section starts in the book, 0–1 (plus 1 at the end). */
    getSectionFractions(): number[];
    /** The table-of-contents entry (and page-list entry) a range in section `index` lies in. */
    getProgressOf(index: number, range: Range): { tocItem?: TocItem | null; pageItem?: TocItem | null };
    /** Maps a CFI to its section and an anchor in it; throws on a malformed CFI. */
    resolveCFI(cfi: string): ResolvedTarget;
    /** The CFI of a range in section `index`. */
    getCFI(index: number, range?: Range): string;
    /**
     * Draws an annotation when its section is shown (else nothing). Returns the section and the
     * label of its table-of-contents entry.
     */
    addAnnotation(annotation: Annotation): Promise<{ index: number; label: string } | undefined>;
    deleteAnnotation(annotation: Annotation): Promise<unknown>;
    history: { pushState(target: unknown): void };

    addEventListener<K extends keyof ViewEventMap>(
      type: K,
      listener: (this: View, ev: ViewEventMap[K]) => unknown,
      options?: boolean | AddEventListenerOptions,
    ): void;
    addEventListener(
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ): void;
    removeEventListener<K extends keyof ViewEventMap>(
      type: K,
      listener: (this: View, ev: ViewEventMap[K]) => unknown,
      options?: boolean | EventListenerOptions,
    ): void;
    removeEventListener(
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | EventListenerOptions,
    ): void;
  }

  /** Parses a book file without rendering it (metadata, sections, cover). */
  export function makeBook(file: File): Promise<Book>;

  export class ResponseError extends Error {}
  export class NotFoundError extends Error {}
  export class UnsupportedTypeError extends Error {}
}

interface HTMLElementTagNameMap {
  "foliate-view": import("foliate-js/view.js").View;
}

declare module "foliate-js/overlayer.js" {
  import type { DrawFunction } from "foliate-js/view.js";
  export class Overlayer {
    /** Draws `range` with `draw` under `key` (replacing what was there), and again on layout changes. */
    add(key: string, range: Range, draw: DrawFunction, options?: Record<string, unknown>): void;
    remove(key: string): void;
    static highlight: DrawFunction;
    static underline: DrawFunction;
    static outline: DrawFunction;
  }
}

declare module "foliate-js/epub.js" {
  export class EPUB {
    isExternal(uri: string): boolean;
  }
}

declare module "foliate-js/epubcfi.js" {
  /** Matches a string of the form epubcfi(…). */
  export const isCFI: RegExp;
  /** Orders two CFIs by position in the book: negative when `a` comes first, 0 when equal. */
  export function compare(a: string, b: string): number;
  /** The start (or with `toEnd`, the end) of a range CFI, as a CFI of one point. */
  export function collapse(cfi: string, toEnd?: boolean): string;
  /** Parses a CFI into its parts (for toRange). */
  export function parse(cfi: string): unknown;
  /** The CFI of a range inside one section document (no spine step). */
  export function fromRange(range: Range): string;
  /** The range a section-level CFI (parsed) points at in `doc`. */
  export function toRange(doc: Document, parts: unknown): Range;
}

declare module "foliate-js/text-walker.js" {
  /** Walks the text nodes of a document or range (passed to searchMatcher). */
  export const textWalker: unknown;
}

declare module "foliate-js/search.js" {
  /** Text around a match: up to 50 characters before and after. */
  export interface SearchExcerpt {
    pre: string;
    match: string;
    post: string;
  }
  export interface SearchMatcherOptions {
    defaultLocale?: string;
    matchCase?: boolean;
    matchDiacritics?: boolean;
    matchWholeWords?: boolean;
  }
  /**
   * A document, or a range of one: the matcher reads the language from `body` and
   * `documentElement`, so a range must carry them.
   */
  export type SearchTarget = Document | (Range & { body: { lang: string }; documentElement: { lang: string } });
  export function searchMatcher(
    textWalker: unknown,
    options: SearchMatcherOptions,
  ): (target: SearchTarget, query: string) => Generator<{ range: Range; excerpt: SearchExcerpt }>;
}
