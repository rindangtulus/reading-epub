import type { ComponentType, SVGProps } from "react";
import { IconLibrary, IconSettings, IconStats, IconVocab } from "./lib/icons";

export type AppPage = "library" | "vocab" | "stats" | "settings";

const ITEMS: ReadonlyArray<{
  page: AppPage;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}> = [
  { page: "library", label: "Library", Icon: IconLibrary },
  { page: "vocab", label: "Vocab", Icon: IconVocab },
  { page: "stats", label: "Statistik", Icon: IconStats },
  { page: "settings", label: "Pengaturan", Icon: IconSettings },
];

interface AppNavProps {
  current: AppPage;
  onNavigate(page: AppPage): void;
}

/** Thin left navigation sidebar (icon + label), see CLAUDE.md "Navigasi aplikasi". */
export function AppNav({ current, onNavigate }: AppNavProps) {
  return (
    <nav
      aria-label="Navigasi utama"
      className="flex w-20 shrink-0 flex-col items-stretch gap-1 border-r border-line bg-panel px-2 py-3"
    >
      {ITEMS.map(({ page, label, Icon }) => {
        const active = page === current;
        return (
          <button
            key={page}
            type="button"
            onClick={() => onNavigate(page)}
            aria-current={active ? "page" : undefined}
            className={
              "flex flex-col items-center gap-1 rounded-md px-1 py-2 text-label font-medium transition-colors " +
              "focus-visible:outline-2 focus-visible:outline-accent " +
              (active ? "bg-accent/15 text-accent" : "text-muted hover:bg-line/60 hover:text-ink")
            }
          >
            <Icon width={22} height={22} />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
