import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  hint?: ReactNode;
  icon?: ReactNode;
  /** Actions under the text (e.g. import buttons). */
  children?: ReactNode;
}

/** Centered message for an empty page or list, the same everywhere in the app. */
export function EmptyState({ title, hint, icon, children }: EmptyStateProps) {
  return (
    <div className="flex h-full flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      {icon && <div className="text-muted">{icon}</div>}
      <div className="flex max-w-sm flex-col gap-1">
        <p className="text-heading">{title}</p>
        {hint && <p className="text-secondary text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
