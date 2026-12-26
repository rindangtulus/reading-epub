/**
 * WebView2 connects to a link's host as soon as the mouse button goes down on it, before any click
 * handler can stop it. Links out of the book therefore get a scheme the browser can't connect to
 * (sanitizeSection adds it, every reader of the href takes it off again).
 *
 * The scheme has no hyphen: foliate-js recognizes external links with /^\w+:/ and must keep
 * treating these as such.
 */
export const EXTERNAL_PREFIX = "readingepubexternal:";

/**
 * Whether the browser would leave the book for this href: http:, https: or "//host". Like the URL
 * parser it skips leading control characters and spaces, ignores tabs and newlines, and reads
 * "\" as "/".
 */
export const isWebHref = (href: string) =>
  /^(?:https?:|[\\/]{2})/i.test(href.replace(/^[\u0000-\u0020]+/, "").replace(/[\t\n\r]/g, ""));

/** The href to put in the page: prefixed when it is a web link, untouched otherwise. */
export const hideWebHref = (href: string) => (isWebHref(href) ? EXTERNAL_PREFIX + href : href);

/** The href exactly as the book has it. */
export const originalHref = (href: string) =>
  href.startsWith(EXTERNAL_PREFIX) ? href.slice(EXTERNAL_PREFIX.length) : href;
