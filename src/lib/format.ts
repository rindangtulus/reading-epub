const COUNT = new Intl.NumberFormat("id");

/** A count as shown everywhere in the app: Indonesian digit grouping (1.000, 12.345). */
export function formatCount(n: number): string {
  return COUNT.format(n);
}
