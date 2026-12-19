import type { ReactNode } from "react";
import { snapToStep, stepValue } from "./stepValue";

interface NumberStepperProps {
  /** Accessible name of the setting, e.g. "Ukuran font". */
  label: string;
  value: number;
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
}: NumberStepperProps) {
  const range = { min, max, step };
  const current = snapToStep(value, range);
  const set = (v: number) => {
    const next = snapToStep(v, range);
    if (next !== current) onChange(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className={stepButton}
          onClick={() => set(stepValue(current, -1, range))}
          disabled={disabled || current <= min}
          aria-label={`Kurangi ${label.toLowerCase()}`}
          title={`Kurangi ${label.toLowerCase()}`}
        >
          {decreaseIcon}
        </button>
        <output className="text-body tabular-nums" aria-hidden>
          {format(current)}
        </output>
        <button
          type="button"
          className={stepButton}
          onClick={() => set(stepValue(current, 1, range))}
          disabled={disabled || current >= max}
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
        aria-valuetext={format(current)}
        onChange={(e) => set(Number(e.currentTarget.value))}
      />
    </div>
  );
}
