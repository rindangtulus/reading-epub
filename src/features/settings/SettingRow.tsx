import type { ReactNode } from "react";

/** The buttons on the right of a settings row. */
export const settingButton =
  "h-8 shrink-0 rounded-md border border-line bg-app px-3 text-body font-medium hover:bg-panel " +
  "focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:text-muted";

/** One setting: its name and explanation on the left, its control on the right. */
export function SettingRow({ label, description, children }: { label: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body">{label}</span>
        {description && <span className="text-caption text-muted">{description}</span>}
      </span>
      {children}
    </div>
  );
}
