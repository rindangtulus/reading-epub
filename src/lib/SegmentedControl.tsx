import { useRef, type KeyboardEvent, type ReactNode } from "react";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  /** Longer name (tooltip and accessible name) for a short visible label, e.g. "Rata". */
  title?: string;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  options: ReadonlyArray<SegmentOption<T>>;
  value: T;
  onChange(value: T): void;
  /** Show only icons (labels stay as tooltips and accessible names). */
  iconOnly?: boolean;
  /** Stretch over the available width, options sharing it equally. */
  fullWidth?: boolean;
  disabled?: boolean;
}

/**
 * Segmented buttons for a fixed set of choices (CLAUDE.md "Pola kontrol UI"): the active option
 * uses the accent color. A radio group: Tab reaches the active option, arrow keys move.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  iconOnly = false,
  fullWidth = false,
  disabled = false,
}: SegmentedControlProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const current = options.findIndex((o) => o.value === value);
    const next = (current + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      onKeyDown={disabled ? undefined : onKeyDown}
      className={`${fullWidth ? "flex w-full" : "inline-flex"} rounded-md border border-line bg-panel p-0.5`}
    >
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={o.title ?? (iconOnly ? o.label : undefined)}
            title={o.title ?? (iconOnly ? o.label : undefined)}
            tabIndex={active ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={
              "inline-flex items-center justify-center gap-1.5 rounded px-2.5 py-1 text-body font-medium transition-colors " +
              (fullWidth ? "min-w-0 flex-1 " : "") +
              "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent " +
              "disabled:pointer-events-none disabled:opacity-40 " +
              (active ? "bg-accent text-on-accent shadow-sm" : "text-muted hover:text-ink")
            }
          >
            {o.icon}
            {!iconOnly && o.label}
          </button>
        );
      })}
    </div>
  );
}
