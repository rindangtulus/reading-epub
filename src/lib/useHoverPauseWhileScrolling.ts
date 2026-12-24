import { useEffect, type RefObject } from "react";

/**
 * While `scrollRef` scrolls, its content takes no pointer events, so rows passing under a still
 * cursor don't each turn hovered (style changes, transitions, mouseenter handlers) on every
 * frame; that made fast scrolling stutter. Hover comes back `delay` ms after scrolling stops.
 * Done on the DOM directly: no React render per scroll event.
 */
export function useHoverPauseWhileScrolling(
  scrollRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  delay = 150,
) {
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      const content = contentRef.current;
      if (!content) return;
      content.style.pointerEvents = "none";
      clearTimeout(timer);
      timer = setTimeout(() => (content.style.pointerEvents = ""), delay);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      clearTimeout(timer);
      if (contentRef.current) contentRef.current.style.pointerEvents = "";
    };
  }, [scrollRef, contentRef, delay]);
}
