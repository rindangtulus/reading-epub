const XLINK_NS = "http://www.w3.org/1999/xlink";

/**
 * The link a click in a book page landed on, for the kinds foliate-js doesn't handle: image map
 * areas (<area href>) and SVG links written with xlink:href. foliate-js handles every `a[href]`
 * itself (SVG 2 links included), so those give null here.
 */
export function findExtraLink(target: EventTarget | null): { element: Element; href: string } | null {
  if (!target || typeof (target as Element).closest !== "function") return null;
  const el = target as Element;
  if (el.closest("a[href]")) return null;
  const area = el.closest("area[href]");
  if (area) return { element: area, href: area.getAttribute("href") ?? "" };
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (node.localName === "a") {
      const href = node.getAttributeNS(XLINK_NS, "href");
      if (href !== null) return { element: node, href };
    }
  }
  return null;
}
