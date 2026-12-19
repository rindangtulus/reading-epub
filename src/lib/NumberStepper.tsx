import type { ReactNode } from "react";
import { snapToStep, stepValue } from "./stepValue";

interface NumberStepperProps {
  /** Accessible name of the setting, e.g. "Ukuran font". */
  label: string;
  /** null: no value of its own (e.g. "Bawaan buku", see `nullLabel`). */
  value: number | null;
  min: number;
  max: number;
  step: number;
  onChange(value: number): void;
  /** Shown between the buttons and read out by screen readers, e.g. 18 → "18 px". */
  format?(value: number): string;
  /** Button contents; default "−" and "+" (e.g. a small and a large "A" for font size). */
  decreaseIcon?: ReactNode;
  increaseIcon?: ReactNode;
  disabled?: boolean;
  /**
   * Shown while the value is null; then decrease sets `min` and increase one step above it,
   * and the slider rests at `min`.
   */
  nullLabel?: string;
}

const stepButton =
  "inline-flex h-8 w-10 items-center justify-center rounded-md border border-line text-body font-medium " +
  "transition-colors hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-1 " +
  "focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-40";

/**
 * A number setting (CLAUDE.md "Pola kontrol UI"): decrease / increase buttons above a slider.
 * Both stay in sync (they show the same value), and a button is disabled at its limit.
 */
export function NumberStepper({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format = String,
  decreaseIcon = "−",
  increaseIcon = "+",
  disabled = false,
  nullLabel = "",
}: NumberStepperProps) {
  const range = { min, max, step };
  const isNull = value === null;
  const current = isNull ? min : snapToStep(value, range);
  const shown = isNull ? nullLabel : format(current);
  const set = (v: number) => {
    const next = snapToStep(v, range);
    if (isNull || next !== current) onChange(next);
  };
  const decrease = () => set(isNull ? min : stepValue(current, -1, range));
  const increase = () => set(isNull ? min + step : stepValue(current, 1, range));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className={stepButton}
          onClick={decrease}
          disabled={disabled || (!isNull && current <= min)}
          aria-label={`Kurangi ${label.toLowerCase()}`}
          title={`Kurangi ${label.toLowerCase()}`}
        >
          {decreaseIcon}
        </button>
        <output className="text-body tabular-nums" aria-hidden>
          {shown}
        </output>
        <button
          type="button"
          className={stepButton}
          onClick={increase}
          disabled={disabled || (!isNull && current >= max)}
          aria-label={`Tambah ${label.toLowerCase()}`}
          title={`Tambah ${label.toLowerCase()}`}
        >
          {increaseIcon}
        </button>
      </div>
      <input
        type="range"
        className="w-full accent-accent disabled:opacity-40"
        min={min}
        max={max}
        step={step}
        value={current}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={shown}
        onChange={(e) => set(Number(e.currentTarget.value))}
      />
    </div>
  );
}
