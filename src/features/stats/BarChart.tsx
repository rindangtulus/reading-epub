import { useId, useRef, useState, type KeyboardEvent } from "react";
import { useElementWidth } from "../../lib/useElementSize";

export interface ChartBar {
  key: string;
  value: number;
  /** Label under the bar; "" for none (only some bars are labeled). */
  axisLabel: string;
  /** What the bar is ("Sen, 14 Des"), for the tooltip and the table. */
  name: string;
  /** The value as text ("42 m", "2 buku"). */
  valueText: string;
}

interface BarChartProps {
  /** Heading above the chart, and its id (the section's aria-labelledby). */
  title: string;
  titleId: string;
  /** Small text right of the heading ("30 hari terakhir · 23 j"). */
  subtitle: string;
  /** Accessible name, e.g. "Waktu baca per hari, 30 hari terakhir". */
  label: string;
  bars: readonly ChartBar[];
  /** Gridline values (axisTicks), from 0 up to the top of the axis. */
  ticks: readonly number[];
  formatTick(value: number): string;
  /** Column titles of the table view. */
  tableHeaders: readonly [string, string];
  height?: number;
}

const AXIS_WIDTH = 44;
const LABEL_HEIGHT = 22;
const TOP = 8;
/** Bars: at most 24px thick, 4px rounded at the top, square on the baseline (dataviz specs). */
const MAX_BAR = 24;
const RADIUS = 4;

/** A column: rounded data end at the top, square at the baseline. */
function barPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(RADIUS, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** Roughly how wide a caption label is (12px Inter), to keep the edge labels inside the chart. */
const labelWidth = (text: string) => text.length * 6.5;

/** An axis label centered under its bar, or aligned to the chart's edge where it would overflow. */
function labelPlace(x: number, text: string, width: number): { x: number; textAnchor: "start" | "middle" | "end" } {
  const half = labelWidth(text) / 2;
  if (x + half > width) return { x: width, textAnchor: "end" };
  if (x - half < AXIS_WIDTH) return { x: AXIS_WIDTH, textAnchor: "start" };
  return { x, textAnchor: "middle" };
}

/**
 * Column chart drawn as SVG in the theme's colors (CLAUDE.md "Statistik membaca"). One series:
 * no legend. Hover or keyboard focus (←/→, Home/End) shows a bar's tooltip; "Tabel" shows every
 * value as a table, so nothing needs the pointer.
 */
export function BarChart({ title, titleId, subtitle, label, bars, ticks, formatTick, tableHeaders, height = 180 }: BarChartProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(wrapRef);
  const [active, setActive] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [table, setTable] = useState(false);
  const tooltipId = useId();

  const top = ticks[ticks.length - 1] || 1;
  const plotW = Math.max(0, width - AXIS_WIDTH);
  const plotH = height - TOP - LABEL_HEIGHT;
  const band = bars.length ? plotW / bars.length : 0;
  const barW = Math.max(2, Math.min(MAX_BAR, band - 4));
  const y = (v: number) => TOP + plotH - (v / top) * plotH;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = bars.length - 1;
    const current = active ?? last;
    let next: number | null = null;
    if (e.key === "ArrowLeft") next = Math.max(0, current - 1);
    else if (e.key === "ArrowRight") next = Math.min(last, current + 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else if (e.key === "Escape") setActive(null);
    if (next !== null) {
      e.preventDefault();
      setActive(next);
    }
  };

  const shown = active !== null ? bars[active] : null;
  const tipX = active !== null ? AXIS_WIDTH + band * (active + 0.5) : 0;
  const tipY = shown ? y(shown.value) : 0;

  return (
    <div ref={wrapRef}>
      <div className="mb-3 flex items-baseline gap-3">
        <h2 id={titleId} className="min-w-0 flex-1 text-heading font-semibold">
          {title}
        </h2>
        <p className="text-caption text-muted tabular-nums">{subtitle}</p>
        <button
          type="button"
          onClick={() => setTable((t) => !t)}
          aria-pressed={table}
          className="rounded-md px-2 py-0.5 text-caption text-muted hover:bg-panel hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          {table ? "Grafik" : "Tabel"}
        </button>
      </div>
      {table ? (
        <div className="max-h-64 overflow-auto rounded-md border border-line">
          <table className="w-full text-caption tabular-nums">
            <caption className="sr-only">{label}</caption>
            <thead className="sticky top-0 bg-panel text-muted">
              <tr>
                <th scope="col" className="px-3 py-1.5 text-left font-medium">
                  {tableHeaders[0]}
                </th>
                <th scope="col" className="px-3 py-1.5 text-right font-medium">
                  {tableHeaders[1]}
                </th>
              </tr>
            </thead>
            <tbody>
              {[...bars].reverse().map((b) => (
                <tr key={b.key} className="border-t border-line">
                  <td className="px-3 py-1">{b.name}</td>
                  <td className="px-3 py-1 text-right">{b.valueText}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className="relative rounded-md outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent"
          tabIndex={0}
          role="group"
          aria-label={`${label}. Panah kiri/kanan untuk melihat tiap nilai.`}
          aria-describedby={shown && focused ? tooltipId : undefined}
          onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            setActive(null);
          }}
          onPointerLeave={() => !focused && setActive(null)}
        >
          <svg width={width} height={height} className="block" aria-hidden="true">
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={AXIS_WIDTH}
                  x2={width}
                  y1={Math.round(y(t)) + 0.5}
                  y2={Math.round(y(t)) + 0.5}
                  className="stroke-line"
                  strokeWidth={1}
                />
                <text
                  x={AXIS_WIDTH - 8}
                  y={y(t)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-muted text-caption tabular-nums"
                >
                  {formatTick(t)}
                </text>
              </g>
            ))}
            {bars.map((b, i) => {
              const x = AXIS_WIDTH + band * i + (band - barW) / 2;
              const h = (b.value / top) * plotH;
              return (
                <g key={b.key}>
                  {h > 0 && (
                    <path
                      d={barPath(x, TOP + plotH - h, barW, h)}
                      className="fill-accent"
                      opacity={active === i ? 0.7 : 1}
                    />
                  )}
                  {b.axisLabel && (
                    <text
                      {...labelPlace(AXIS_WIDTH + band * (i + 0.5), b.axisLabel, width)}
                      y={height - 6}
                      className="fill-muted text-caption tabular-nums"
                    >
                      {b.axisLabel}
                    </text>
                  )}
                  {/* The whole column is the hit target, not just the painted bar. */}
                  <rect
                    x={AXIS_WIDTH + band * i}
                    y={TOP}
                    width={band}
                    height={plotH}
                    fill="transparent"
                    onPointerEnter={() => setActive(i)}
                  />
                </g>
              );
            })}
          </svg>
          {shown && (
            <div
              id={tooltipId}
              role="tooltip"
              className="pointer-events-none absolute z-10 rounded-md border border-line bg-app px-2.5 py-1.5 text-caption whitespace-nowrap shadow-md"
              style={{
                left: Math.min(Math.max(tipX, 70), Math.max(70, width - 70)),
                top: Math.max(0, tipY - 8),
                transform: "translate(-50%, -100%)",
              }}
            >
              <span className="block font-semibold text-ink tabular-nums">{shown.valueText}</span>
              <span className="block text-muted">{shown.name}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
