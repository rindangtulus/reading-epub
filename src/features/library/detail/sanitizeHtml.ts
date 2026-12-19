/**
 * Book descriptions come from EPUB metadata, i.e. from whoever made the file. They are shown as
 * HTML, so they are rebuilt from scratch: only the tags below survive, with NO attributes at all
 * (no href, src, style, on*, class), and everything else is reduced to its text. Scripts, styles,
 * images, iframes, forms and the like are dropped with their content. Links become plain text,
 * since external links stay blocked in this app.
 */

/** Allowed tag → tag to create (headings are toned down to paragraphs in the detail panel). */
const ALLOWED: Record<string, string> = {
  P: "p",
  BR: "br",
  B: "strong",
  STRONG: "strong",
  I: "em",
  EM: "em",
  CITE: "em",
  U: "u",
  S: "s",
  SMALL: "small",
  SUB: "sub",
  SUP: "sup",
  UL: "ul",
  OL: "ol",
  LI: "li",
  BLOCKQUOTE: "blockquote",
  H1: "p",
  H2: "p",
  H3: "p",
  H4: "p",
  H5: "p",
  H6: "p",
};

/** Dropped together with everything inside them. */
const DROP = new Set([
  "SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "IFRAME", "FRAME", "OBJECT", "EMBED", "SVG", "MATH",
  "IMG", "PICTURE", "VIDEO", "AUDIO", "CANVAS", "FORM", "INPUT", "BUTTON", "SELECT", "TEXTAREA",
  "HEAD", "TITLE", "META", "LINK",
]);

/** Block-ish wrappers that are unwrapped but should still separate their text from the next. */
const BREAKING = new Set(["DIV", "SECTION", "ARTICLE", "HEADER", "FOOTER", "TR", "DD", "DT"]);

const looksLikeHtml = (s: string) => /<\/?[a-z][\s\S]*?>|&[a-z#0-9]+;/i.test(s);

/** Returns safe HTML for a description, or "" when nothing readable is left. */
export function sanitizeDescription(input: string | null | undefined, doc: Document = document): string {
  const source = input?.trim();
  if (!source) return "";

  const out = doc.createElement("div");
  if (!looksLikeHtml(source)) {
    // Plain text: blank lines separate paragraphs, single newlines become <br>.
    for (const para of source.split(/\n\s*\n/)) {
      const p = doc.createElement("p");
      para.split("\n").forEach((line, i) => {
        if (i) p.appendChild(doc.createElement("br"));
        p.appendChild(doc.createTextNode(line.trim()));
      });
      if (p.textContent?.trim()) out.appendChild(p);
    }
    return out.innerHTML;
  }

  const parsed = new DOMParser().parseFromString(source, "text/html");
  copyChildren(parsed.body, out, doc);
  trimEmpty(out);
  return out.textContent?.trim() ? out.innerHTML : "";
}

function copyChildren(from: Node, to: Node, doc: Document): void {
  for (const node of Array.from(from.childNodes)) {
    if (node.nodeType === 3 /* TEXT_NODE */) {
      to.appendChild(doc.createTextNode(node.textContent ?? ""));
      continue;
    }
    if (node.nodeType !== 1 /* ELEMENT_NODE */) continue; // comments, processing instructions
    const tag = (node as Element).tagName.toUpperCase();
    if (DROP.has(tag)) continue;
    const safeTag = ALLOWED[tag];
    if (safeTag) {
      const el = doc.createElement(safeTag);
      if (safeTag !== "br") copyChildren(node, el, doc);
      to.appendChild(el);
    } else {
      copyChildren(node, to, doc); // unknown or disallowed wrapper (a, span, font, …): keep the text
      if (BREAKING.has(tag)) to.appendChild(doc.createTextNode(" "));
    }
  }
}

/** Removes elements that ended up with no text (e.g. a <p> that only held an image). */
function trimEmpty(root: Element): void {
  for (const el of Array.from(root.querySelectorAll("p, li, blockquote, strong, em, u, s, small, sub, sup, ul, ol")).reverse()) {
    if (!el.textContent?.trim() && !el.querySelector("br")) el.remove();
  }
}
