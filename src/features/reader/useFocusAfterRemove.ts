import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Keeps the keyboard focus in a list when an item is deleted with its own button: the focus
 * goes to the item now in its place (or the one before; with none left, the selected sidebar tab), not
 * back to the top of the page. Items carry `data-list-item`, their main button `data-list-main`.
 */
export function useFocusAfterRemove(listRef: React.RefObject<HTMLElement | null>) {
  const [pending, setPending] = useState<{ index: number; hadFocus: boolean } | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!pending || !pending.hadFocus) return;
    const items = listRef.current?.querySelectorAll<HTMLElement>("[data-list-item]") ?? [];
    const item = items[Math.min(pending.index, items.length - 1)];
    // The list may be gone (its last item deleted): then the sidebar's selected tab.
    const target =
      item?.querySelector<HTMLElement>("[data-list-main]") ??
      document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    target?.focus();
  }, [pending, listRef]);

  return useCallback(
    async (button: HTMLElement, remove: () => Promise<void>) => {
      const item = button.closest("[data-list-item]");
      const items = Array.from(listRef.current?.querySelectorAll("[data-list-item]") ?? []);
      const index = item ? items.indexOf(item) : 0;
      const hadFocus = button === document.activeElement || button.contains(document.activeElement);
      try {
        await remove();
      } catch (err) {
        console.error(err);
        return;
      }
      if (mounted.current) setPending({ index, hadFocus });
    },
    [listRef],
  );
}
