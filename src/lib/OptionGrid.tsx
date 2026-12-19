import { useRef, type CSSProperties, type KeyboardEvent } from "react";

export interface GridOption<T extends string> {
  value: T;
  label: string;
  /** e.g. a font button shown in its own font. */
  style?: CSSProperties;
  /** Span the whole row. */
  wide?: boolean;
}

interface OptionGridProps<T extends string> {
  label: string;
  options: ReadonlyArray<GridOption<T>>;
  value: T;
  onChange(value: T): void;
  columns?: 2 | 3;
  disabled?: boolean;
}

const COLUMNS = { 2: "grid-cols-2", 3: "grid-cols-3" } as const;

/** Row and column of each option as laid out: a wide option takes a row of its own. */
function layout(options: ReadonlyArray<{ wide?: boolean }>, columns: number) {
  const cells: Array<{ row: number; col: number }> = [];
  let row = 0;
  let col = 0;
  for (const o of options) {
    if (o.wide && col > 0) [row, col] = [row + 1, 0];
    cells.push({ row, col });
    if (o.wide || col === columns - 1) [row, col] = [row + 1, 0];
    else col += 1;
  }
  return cells;
}

/** The option one row up (-1) or down (+1) from `index`, in the nearest column. */
export function rowNeighbor(
  options: ReadonlyArray<{ wide?: boolean }>,
  columns: number,
  index: number,
  direction: -1 | 1,
): number {
  const cells = layout(options, columns);
  const { row, col } = cells[index];
  const inRow = cells.map((c, i) => ({ ...c, i })).filter((c) => c.row === row + direction);
  if (inRow.length === 0) return index;
  return inRow.reduce((best, c) => (Math.abs(c.col - col) < Math.abs(best.col - col) ? c : best)).i;
}

/**
 * A fixed choice shown as a grid of buttons (the "Aa" panel's fonts). A radio group: Tab
 * reaches the selected option; arrows move left/right and up/down a row, Home/End to the ends.
 */
export function OptionGrid<T extends string>({
  label,
  options,
  value,
  onChange,
  columns = 2,
  disabled = false,
}: OptionGridProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const selected = Math.max(0, options.findIndex((o) => o.value === value));

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = options.length - 1;
    const moves: Record<string, () => number> = {
      ArrowRight: () => Math.min(last, selected + 1),
      ArrowLeft: () => Math.max(0, selected - 1),
      ArrowDown: () => rowNeighbor(options, columns, selected, 1),
      ArrowUp: () => rowNeighbor(options, columns, selected, -1),
      Home: () => 0,
      End: () => last,
    };
    const target = moves[e.key]?.() ?? null;
    if (target == null) return;
    e.preventDefault();
    if (target !== selected) onChange(options[target].value);
    refs.current[target]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      onKeyDown={disabled ? undefined : onKeyDown}
      className={`grid gap-1.5 ${COLUMNS[columns]}`}
    >
      {options.map((o, i) => {
        const active = i === selected;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            style={o.style}
            className={
              "truncate rounded-md border px-3 py-2 text-body transition-colors " +
              "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent " +
              "disabled:pointer-events-none disabled:opacity-40 " +
              (o.wide ? "col-span-full " : "") +
              (active ? "border-accent bg-accent/15 text-ink" : "border-line hover:bg-panel")
            }
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
