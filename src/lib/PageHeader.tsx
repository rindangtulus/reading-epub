import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  /** Right-aligned actions (e.g. view toggle, import button). */
  actions?: ReactNode;
}

/** Shared header for the top-level pages (Library, Vocab, Pengaturan). */
export function PageHeader({ title, actions }: PageHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line px-6">
      <h1 className="text-lg font-semibold">{title}</h1>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Small uppercase section title, as used across settings panels (CLAUDE.md). */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-xs font-semibold tracking-wider text-muted uppercase">{children}</h2>;
}
