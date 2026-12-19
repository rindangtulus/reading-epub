export interface StepRange {
  min: number;
  max: number;
  step: number;
}

const decimals = (n: number) => (String(n).split(".")[1] ?? "").length;

/**
 * `value` snapped to the step grid from `min` and clamped to the range, without floating-point
 * leftovers (1.5 + 0.1 is 1.6, not 1.6000000000000001).
 */
export function snapToStep(value: number, { min, max, step }: StepRange): number {
  if (!Number.isFinite(value)) return min;
  const steps = Math.round((value - min) / step);
  const snapped = Number((min + steps * step).toFixed(Math.max(decimals(step), decimals(min))));
  return Math.min(max, Math.max(min, snapped));
}

/** One step down (-1) or up (+1) from `value`, within the range. */
export function stepValue(value: number, direction: -1 | 1, range: StepRange): number {
  return snapToStep(snapToStep(value, range) + direction * range.step, range);
}
