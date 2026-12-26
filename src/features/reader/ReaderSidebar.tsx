import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { formatCount } from "../../lib/format";

export const SIDEBAR_TABS = ["toc", "highlights", "bookmarks", "search"] as const;
export type SidebarTab = (typeof SIDEBAR_TABS)[number];
export const isSidebarTab = (v: unknown): v is SidebarTab => SIDEBAR_TABS.includes(v as SidebarTab);

const TAB_LABELS: Readonly<Record<SidebarTab, string>> = {
  toc: "Daftar Isi",
  highlights: "Highlight",
  bookmarks: "Bookmark",
  search: "Cari",
};

/** The sidebar carries this id: the Reader checks whether the focus is inside it. */
export const SIDEBAR_ID = "reader-sidebar";

interface ReaderSidebarProps {
  tab: SidebarTab;
  onTab(tab: SidebarTab): void;
  /** Shown next to the tab names (not for the table of contents). */
  counts: Partial<Record<SidebarTab, number>>;
  /** Esc inside the sidebar. */
  onClose(): void;
  /** Changes when the selected tab should take the focus (the sidebar opened from the keyboard). */
  focusRequest: number;
  children: ReactNode;
}

/**
 * The Reader's left sidebar: tabs for the table of contents, highlights, bookmarks and search (ARIA tabs:
 * ←/→, Home and End move between them, Tab goes into the list). Esc inside it closes it.
 */
export function ReaderSidebar({ tab, onTab, counts, onClose, focusRequest, children }: ReaderSidebarProps) {
  const tabRefs = useRef<Partial<Record<SidebarTab, HTMLButtonElement | null>>>({});

  useEffect(() => {
    if (focusRequest) tabRefs.current[tab]?.focus();
    // Only when asked, not on every change of tab (`tab` is read, not watched).
  }, [focusRequest]);

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = SIDEBAR_TABS.indexOf(tab);
    const next =
      e.key === "ArrowRight" ? SIDEBAR_TABS[(i + 1) % SIDEBAR_TABS.length]
      : e.key === "ArrowLeft" ? SIDEBAR_TABS[(i + SIDEBAR_TABS.length - 1) % SIDEBAR_TABS.length]
      : e.key === "Home" ? SIDEBAR_TABS[0]
      : e.key === "End" ? SIDEBAR_TABS[SIDEBAR_TABS.length - 1]
      : null;
    if (!next) return;
    // Handled here: the arrows don't also turn the page.
    e.preventDefault();
    onTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <aside
      id={SIDEBAR_ID}
      aria-label="Sidebar buku"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.preventDefault();
          onClose();
        }
      }}
      className="flex h-full w-[21rem] shrink-0 flex-col border-r border-line bg-panel"
    >
      <div role="tablist" aria-label="Isi sidebar" className="flex shrink-0 gap-1 border-b border-line px-2 pt-2">
        {SIDEBAR_TABS.map((t) => {
          const selected = t === tab;
          const count = counts[t];
          return (
            <button
              key={t}
              ref={(el) => {
                tabRefs.current[t] = el;
              }}
              type="button"
              role="tab"
              id={`${SIDEBAR_ID}-tab-${t}`}
              aria-selected={selected}
              aria-controls={`${SIDEBAR_ID}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onTab(t)}
              onKeyDown={onTabKeyDown}
              className={
                "-mb-px flex min-w-0 flex-auto items-center justify-center gap-1 rounded-t-md border-b-2 px-1.5 py-2 text-body whitespace-nowrap " +
                "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent " +
                (selected ? "border-accent font-semibold text-ink" : "border-transparent text-muted hover:text-ink")
              }
            >
              {TAB_LABELS[t]}
              {count !== undefined && count > 0 && (
                <span className="text-caption font-normal text-muted tabular-nums">{formatCount(count)}</span>
              )}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`${SIDEBAR_ID}-panel`}
        aria-labelledby={`${SIDEBAR_ID}-tab-${tab}`}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {children}
      </div>
    </aside>
  );
}
