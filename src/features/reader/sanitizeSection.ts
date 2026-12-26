/**
 * Book chapters are web pages, and a few kinds of markup in them can still reach the network or
 * run code even under the app's CSP (resource hints connect before any request is made, meta
 * refresh navigates the page). Every section is cleaned before foliate-js turns it into a page.
 *
 * Everything is neutralized IN PLACE: no node is added, removed or moved and no text changes.
 * EPUB CFIs count element and text node positions and character offsets, so highlights,
 * bookmarks and reading positions saved before stay where they were.
 *
 * - <link> resource hints (preconnect, dns-prefetch, prefetch, preload, prerender, modulepreload):
 *   those rel tokens are dropped; a link with no other rel left also loses its href. A
 *   stylesheet link keeps working ("preload stylesheet" becomes "stylesheet").
 * - <meta http-equiv> (refresh, x-dns-prefetch-control, …): http-equiv and content removed.
 *   Content-Type is kept: it only declares the text encoding.
 * - <script> (HTML and SVG): src/href removed, a type no browser runs, contents emptied.
 * - on* event handler attributes: removed.
 * - javascript: URLs in href, xlink:href, src, action, formaction, data, poster and background:
 *   the attribute is removed.
 * - Links out of the book (http:, https:, "//host") in <a> and <area>, href and xlink:href: the
 *   URL gets a scheme the browser can't connect to (see externalHref). Links inside the book
 *   stay as they are.
 */

import { hideWebHref } from "./externalHref";

export const SECTION_TYPES = ["application/xhtml+xml", "text/html", "image/svg+xml"] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

export const isSectionType = (type: unknown): type is SectionType =>
  typeof type === "string" && (SECTION_TYPES as readonly string[]).includes(type);

const HINT_RELS = new Set(["preconnect", "dns-prefetch", "prefetch", "preload", "prerender", "modulepreload"]);
const URL_ATTRS = new Set(["href", "src", "action", "formaction", "data", "poster", "background"]);
const BLOCKED_SCRIPT_TYPE = "text/x-reading-epub-blocked";

/** Browsers drop ASCII tab and newline anywhere in a URL and C0 controls/space around it. */
const isJavascriptUrl = (value: string) => /^javascript:/i.test(value.replace(/[\u0000-\u0020]/g, ""));

/** Neutralizes one element; true when something changed. */
function neutralize(el: Element): boolean {
  let changed = false;
  const name = el.localName.toLowerCase();

  for (const attr of [...el.attributes]) {
    const local = attr.localName.toLowerCase();
    if (local.startsWith("on") || (URL_ATTRS.has(local) && isJavascriptUrl(attr.value))) {
      el.removeAttributeNode(attr);
      changed = true;
    } else if (local === "href" && (name === "a" || name === "area")) {
      const hidden = hideWebHref(attr.value);
      if (hidden !== attr.value) {
        attr.value = hidden;
        changed = true;
      }
    }
  }

  if (name === "link") {
    const rel = el.getAttribute("rel");
    if (rel !== null) {
      const tokens = rel.split(/[\t\n\f\r ]+/).filter(Boolean);
      const kept = tokens.filter((t) => !HINT_RELS.has(t.toLowerCase()));
      if (kept.length < tokens.length) {
        changed = true;
        if (kept.length) el.setAttribute("rel", kept.join(" "));
        else {
          el.removeAttribute("rel");
          el.removeAttribute("href");
          el.removeAttribute("imagesrcset");
        }
      }
    }
  } else if (name === "meta") {
    const equiv = el.getAttribute("http-equiv");
    if (equiv !== null && equiv.trim().toLowerCase() !== "content-type") {
      el.removeAttribute("http-equiv");
      el.removeAttribute("content");
      changed = true;
    }
  } else if (name === "script") {
    for (const attr of [...el.attributes]) {
      if (attr.localName === "src" || attr.localName === "href") el.removeAttributeNode(attr);
    }
    if (el.getAttribute("type") !== BLOCKED_SCRIPT_TYPE) el.setAttribute("type", BLOCKED_SCRIPT_TYPE);
    while (el.firstChild) el.removeChild(el.firstChild);
    changed = true;
  }
  return changed;
}

/** An HTML document as HTML (the way it will be parsed again), keeping doctype and comments. */
function serializeHtml(doc: Document): string {
  // The parser drops one newline right after these start tags and outerHTML doesn't put it back:
  // text starting with a newline would lose a character (and shift the CFIs in it).
  for (const el of doc.querySelectorAll("pre, listing, textarea")) {
    const first = el.firstChild;
    if (first?.nodeType === Node.TEXT_NODE && (first as Text).data.startsWith("\n")) {
      (first as Text).data = `\n${(first as Text).data}`;
    }
  }
  let out = "";
  for (const node of doc.childNodes) {
    if (node.nodeType === Node.DOCUMENT_TYPE_NODE) {
      const { name, publicId, systemId } = node as DocumentType;
      out += `<!DOCTYPE ${name}${publicId ? ` PUBLIC "${publicId}"` : ""}${systemId ? `${publicId ? "" : " SYSTEM"} "${systemId}"` : ""}>`;
    } else if (node.nodeType === Node.COMMENT_NODE) {
      out += `<!--${(node as Comment).data}-->`;
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      out += (node as Element).outerHTML;
    }
  }
  return out;
}

/** Neutralizes every element of `doc` in place (see the top of this file); true when anything changed. */
export function neutralizeDocument(doc: Document): boolean {
  let changed = false;
  for (const el of doc.querySelectorAll("*")) if (neutralize(el)) changed = true;
  return changed;
}

/**
 * The cleaned section. Returns `markup` itself when nothing needed cleaning. Throws when an XML
 * section can't be parsed (foliate-js already parsed and serialized it, so this means something
 * is badly wrong): the caller then shows an error instead of the uncleaned chapter.
 */
export function sanitizeSection(markup: string, type: SectionType): string {
  const doc = new DOMParser().parseFromString(markup, type);
  if (type !== "text/html" && doc.querySelector("parsererror")) {
    throw new Error("Section is not well-formed XML");
  }
  if (!neutralizeDocument(doc)) return markup;
  return type === "text/html" ? serializeHtml(doc) : new XMLSerializer().serializeToString(doc);
}
