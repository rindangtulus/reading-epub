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

  export interface BookMetadata {
    title?: LanguageMap;
    subtitle?: LanguageMap;
    author?: string | Contributor | Array<string | Contributor>;
    language?: string | string[];
    publisher?: string | Contributor;
    description?: string;
    identifier?: string;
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
  }

  export interface Book {
    metadata?: BookMetadata;
    toc?: TocItem[] | null;
    pageList?: TocItem[] | null;
    sections: Section[];
    dir?: "ltr" | "rtl";
    rendition?: { layout?: "reflowable" | "pre-paginated" };
    getCover?(): Promise<Blob | null> | null;
  }

  export interface RelocateDetail {
    /** Progress through the whole book, 0–1. */
    fraction: number;
    section?: { current: number; total: number };
    location?: { current: number; next: number; total: number };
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
  export interface Renderer extends HTMLElement {
    setStyles?(styles: string | [string, string]): void;
    next(distance?: number): Promise<void>;
    prev(distance?: number): Promise<void>;
  }

  export interface ViewEventMap extends HTMLElementEventMap {
    relocate: CustomEvent<RelocateDetail>;
    load: CustomEvent<LoadDetail>;
    "external-link": CustomEvent<ExternalLinkDetail>;
    link: CustomEvent<{ a: HTMLAnchorElement; href: string }>;
  }

  export class View extends HTMLElement {
    book?: Book;
    renderer?: Renderer;
    isFixedLayout: boolean;
    lastLocation?: RelocateDetail | null;
    open(book: File | Blob | string): Promise<void>;
    close(): void;
    init(options: { lastLocation?: string | null; showTextStart?: boolean }): Promise<void>;
    goTo(target: string | number): Promise<unknown>;
    goToFraction(fraction: number): Promise<void>;
    goLeft(): Promise<void>;
    goRight(): Promise<void>;
    prev(distance?: number): Promise<void>;
    next(distance?: number): Promise<void>;
    getSectionFractions(): number[];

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

  export class ResponseError extends Error {}
  export class NotFoundError extends Error {}
  export class UnsupportedTypeError extends Error {}
}

interface HTMLElementTagNameMap {
  "foliate-view": import("foliate-js/view.js").View;
}
