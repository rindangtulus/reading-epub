import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useRef, useState } from "react";

export interface WindowFullscreen {
  /** The window really is full screen (no title bar, no taskbar). */
  fullscreen: boolean;
  setFullscreen(on: boolean): void;
  toggleFullscreen(): void;
}

/**
 * The window's full-screen state through the Tauri window API (permissions
 * `core:window:allow-set-fullscreen` and `core:window:allow-is-fullscreen` only). The state is
 * read again after every resize, so it stays right whatever changed it. With `exitOnUnmount`,
 * leaving the component leaves full screen (the Reader: back to the Library).
 */
export function useWindowFullscreen({ exitOnUnmount = false } = {}): WindowFullscreen {
  const [fullscreen, setState] = useState(false);
  const wanted = useRef(false);

  useEffect(() => {
    const win = getCurrentWindow();
    let alive = true;
    const sync = () => {
      win
        .isFullscreen()
        .then((on) => {
          if (!alive) return;
          wanted.current = on;
          setState(on);
        })
        .catch(console.error);
    };
    sync();
    window.addEventListener("resize", sync);
    return () => {
      alive = false;
      window.removeEventListener("resize", sync);
      if (exitOnUnmount && wanted.current) {
        wanted.current = false;
        win.setFullscreen(false).catch(console.error);
      }
    };
  }, [exitOnUnmount]);

  const setFullscreen = useCallback((on: boolean) => {
    wanted.current = on;
    setState(on); // at once, so the Reader's chrome switches with the window
    getCurrentWindow()
      .setFullscreen(on)
      .catch((err) => {
        console.error(err);
        getCurrentWindow().isFullscreen().then(setState, console.error);
      });
  }, []);

  const toggleFullscreen = useCallback(() => setFullscreen(!wanted.current), [setFullscreen]);

  return { fullscreen, setFullscreen, toggleFullscreen };
}
