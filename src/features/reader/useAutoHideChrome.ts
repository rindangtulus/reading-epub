import { useEffect, useState } from "react";

/** Toolbar and footer of the Reader carry this attribute. */
export const CHROME_ATTR = "data-reader-chrome";

/** CLAUDE.md "Mode Layar Penuh": hide after 2 seconds without mouse movement… */
export const CHROME_IDLE_MS = 2000;
/** …and show again when the mouse moves within 60px of the top or bottom of the screen. */
export const CHROME_EDGE_PX = 60;

export interface AutoHideChrome {
  /** Toolbar and footer are shown. */
  chromeVisible: boolean;
  /** The mouse pointer is hidden (idle, and not over the toolbar or footer). */
  cursorHidden: boolean;
}

function focusInChrome(): HTMLElement | null {
  const el = document.activeElement;
  return el instanceof HTMLElement && el.closest(`[${CHROME_ATTR}]`) ? el : null;
}

/**
 * Auto-hiding Reader chrome in full screen. While `active` is false everything is shown. While
 * `pinned` (a panel is open) the bars stay; the idle timer starts again once it is unpinned.
 * Mouse movement inside the book's iframes reaches this through useFoliateView's forwarding.
 */
export function useAutoHideChrome(active: boolean, pinned: boolean): AutoHideChrome {
  const [chromeVisible, setChromeVisible] = useState(true);
  const [cursorHidden, setCursorHidden] = useState(false);

  useEffect(() => {
    setChromeVisible(true);
    setCursorHidden(false);
    if (!active || pinned) return;

    // Focus holds the bars only when it got there with Tab. A clicked button keeps its focus,
    // and any later key press (Esc, F11) would make it count as keyboard focus.
    let tabbedIn = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Tab") tabbedIn = true;
    };
    const onPointerDown = () => {
      tabbedIn = false;
    };

    let timer = 0;
    const restart = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const focused = focusInChrome();
        if (document.querySelector(`[${CHROME_ATTR}]:hover`) || (focused && tabbedIn)) {
          restart(); // look again later; the pointer or focus may leave without moving
          return;
        }
        // No invisible button keeps the focus (Space or Enter would press it unseen).
        focused?.blur();
        setChromeVisible(false);
        setCursorHidden(true);
      }, CHROME_IDLE_MS);
    };
    const onMove = (e: MouseEvent) => {
      setCursorHidden(false);
      const nearEdge = e.clientY <= CHROME_EDGE_PX || e.clientY >= window.innerHeight - CHROME_EDGE_PX;
      if (nearEdge) setChromeVisible(true);
      restart();
    };
    const onFocusIn = (e: FocusEvent) => {
      if (tabbedIn && e.target instanceof Element && e.target.closest(`[${CHROME_ATTR}]`)) {
        setChromeVisible(true);
        restart();
      }
    };
    restart();
    window.addEventListener("mousemove", onMove);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [active, pinned]);

  return { chromeVisible, cursorHidden };
}
