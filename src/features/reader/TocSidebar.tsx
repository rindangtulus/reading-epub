import { useEffect, useRef, useState } from "react";
import type { TocItem } from "foliate-js/view.js";
import { IconChevronRight } from "../../lib/icons";

interface TocSidebarProps {
  toc: TocItem[];
  /** The TOC entry for the current reading position (same object as in `toc`). */
  activeItem: TocItem | null | undefined;
  onNavigate(href: string): void;
}

const keyOf = (item: TocItem): string => (item.id != null ? `#${item.id}` : item.href);

/** Keys of the ancestors of `target`, outermost first; null when not found. */
function findAncestors(items: TocItem[], target: TocItem): string[] | null {
  for (const item of items) {
    if (item === target) return [];
    if (item.subitems?.length) {
      const path = findAncestors(item.subitems, target);
      if (path) return [keyOf(item), ...path];
    }
  }
  return null;
}

export function TocSidebar({ toc, activeItem, onNavigate }: TocSidebarProps) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const activeRef = useRef<HTMLButtonElement | null>(null);

  // Reveal the current chapter: expand its parents, then scroll it into view.
  useEffect(() => {
    if (!activeItem) return;
    const ancestors = findAncestors(toc, activeItem) ?? [];
    setExpanded((prev) =>
      ancestors.every((k) => prev.has(k)) ? prev : new Set([...prev, ...ancestors]),
    );
  }, [toc, activeItem]);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [activeItem, expanded]);

  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const renderItems = (items: TocItem[], depth: number) => (
    <ul className="m-0 list-none p-0">
      {items.map((item) => {
        const key = keyOf(item);
        const children = item.subitems?.length ? item.subitems : null;
        const isOpen = expanded.has(key);
        const isActive = item === activeItem;
        return (
          <li key={key}>
            <div className="flex items-start" style={{ paddingInlineStart: 8 + depth * 14 }}>
              {children ? (
                <button
                  type="button"
                  className="mt-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                  onClick={() => toggle(key)}
                  aria-expanded={isOpen}
                  aria-label={`${isOpen ? "Tutup" : "Buka"} subbab ${item.label}`}
                >
                  <IconChevronRight
                    width={14}
                    height={14}
                    className={`transition-transform ${isOpen ? "rotate-90" : ""}`}
                  />
                </button>
              ) : (
                <span className="w-6 shrink-0" aria-hidden />
              )}
              <button
                type="button"
                ref={isActive ? activeRef : undefined}
                className={
                  "min-w-0 flex-1 rounded px-2 py-1.5 text-left text-body " +
                  "hover:bg-line/60 focus-visible:outline-2 focus-visible:outline-accent " +
                  (isActive ? "font-medium text-accent" : "text-ink")
                }
                onClick={() => onNavigate(item.href)}
                aria-current={isActive ? "location" : undefined}
              >
                {item.label?.trim() || "(Tanpa judul)"}
              </button>
            </div>
            {children && isOpen && renderItems(children, depth + 1)}
          </li>
        );
      })}
    </ul>
  );

  return (
    <nav
      aria-label="Daftar isi"
      className="flex h-full w-72 shrink-0 flex-col border-r border-line bg-panel"
    >
      <h2 className="px-4 pt-4 pb-2 text-label font-semibold tracking-label text-muted uppercase">Daftar isi</h2>
      <div className="min-h-0 flex-1 overflow-y-auto pr-2 pb-4">
        {toc.length ? (
          renderItems(toc, 0)
        ) : (
          <p className="px-4 text-body text-muted">Buku ini tidak punya daftar isi.</p>
        )}
      </div>
    </nav>
  );
}
