/** Shared button styles for the Library page. */
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export const primaryButton =
  "inline-flex items-center gap-2 rounded-md bg-accent px-3 py-2 text-body font-medium text-on-accent " +
  `hover:brightness-95 ${focus} disabled:pointer-events-none disabled:opacity-50`;

/** A button that deletes or replaces data. */
export const dangerButton =
  "inline-flex shrink-0 items-center gap-2 rounded-md bg-error px-3 py-1.5 text-body font-medium text-app " +
  `hover:bg-error/90 ${focus} disabled:pointer-events-none disabled:opacity-50`;

export const secondaryButton =
  "inline-flex shrink-0 items-center gap-2 rounded-md border border-line px-3 py-1.5 text-body font-medium " +
  `hover:bg-panel ${focus} disabled:pointer-events-none disabled:opacity-50`;
