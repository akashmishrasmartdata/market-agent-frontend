// Charts for the Trades & P&L page, drawn as thin SVG marks on the app's chart chrome.
// Profit is blue and loss red: the validated diverging pair (green and red cannot be told apart by red-green
// colour-blind readers). Bars grow from one zero baseline, so the side of the line says profit or loss too.
// Every chart answers hover and keyboard focus (arrow keys) with the same readout; the page gives each a table view.

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { compact } from "../../lib/format";

export const GAIN = "var(--pnl-gain)";
export const LOSS = "var(--pnl-loss)";
export const signColor = (v: number) => (v < 0 ? LOSS : GAIN);

/** "+₹1.2L" / "−₹950" / "₹0" (signed, Indian short form). */
export function money(x: number | null | undefined): string {
  if (x == null || !Number.isFinite(x)) return "—";
  if (x === 0) return "₹0";
  return `${x > 0 ? "+" : "−"}₹${compact(Math.abs(x))}`;
}

/** Axis ticks: "₹10K", "−₹5K", "0". */
export function axisMoney(x: number): string {
  if (x === 0) return "0";
  return `${x < 0 ? "−" : ""}₹${compact(Math.abs(x))}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ms = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
/** "14 Aug" or, over a long range, "Aug 26". */
export function shortDay(iso: string, long = false): string {
  const m = MONTHS[+iso.slice(5, 7) - 1];
  return long ? `${m} ${iso.slice(2, 4)}` : `${+iso.slice(8, 10)} ${m}`;
}

function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * p) return m * p;
  return 10 * p;
}

/** Round ticks covering lo..hi, always through 0. */
export function niceTicks(lo: number, hi: number, count = 4): number[] {
  lo = Math.min(lo, 0);
  hi = Math.max(hi, 0);
  if (lo === hi) hi = lo + 1;
  const step = niceStep((hi - lo) / count);
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + step / 2; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

export type TipRow = { label: string; value: string; color?: string };
export type TipContent = { title: string; rows: TipRow[] };

/** The readout: values lead (strong), names follow; a short line in the mark's colour keys a row. */
function Tip({ left, width, tip, top = 0 }: { left: number; width: number; tip: TipContent; top?: number }) {
  const w = 200;
  const x = Math.min(Math.max(left + 12, 0), Math.max(0, width - w));
  return (
    <div className="pointer-events-none absolute z-10 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs shadow-lg" style={{ left: x, top, width: w }}>
      <div className="mb-1 text-ink-3">{tip.title}</div>
      {tip.rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 py-px">
          {r.color ? <span className="h-0.5 w-3 shrink-0 rounded" style={{ background: r.color }} /> : <span className="w-3 shrink-0" />}
          <span className="num font-semibold text-ink">{r.value}</span>
          <span className="truncate text-ink-3">{r.label}</span>
        </div>
      ))}
    </div>
  );
}

function useCursor(n: number) {
  const [i, setI] = useState<number | null>(null);
  const onKey = (e: KeyboardEvent) => {
    if (!n) return;
    const cur = i ?? n - 1;
    const next = e.key === "ArrowLeft" || e.key === "ArrowUp" ? cur - 1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? cur + 1 : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (next === null) return;
    e.preventDefault();
    setI(Math.max(0, Math.min(n - 1, next)));
  };
  return { i, setI, onKey, onFocus: () => setI((v) => v ?? n - 1), onBlur: () => setI(null) };
}

const AXIS_TEXT = "fill-[var(--ink-3)] text-[11px] tabular-nums";

// --- line over time ---------------------------------------------------------------------------------------------------

/** One series over time (days placed by date): a 2px line, a 10% wash down to zero, the last value at the line's end. */
export function LineChart({ points, label, color = "var(--series-1)", height = 220, tip, fmt = axisMoney, endFmt = money }: {
  points: { t: string; v: number }[];
  label: string;
  color?: string;
  height?: number;
  tip: (i: number) => TipContent;
  fmt?: (v: number) => string;
  endFmt?: (v: number) => string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const n = points.length;
  const cur = useCursor(n);
  const pad = { l: 56, r: 68, t: 12, b: 26 };
  const w = Math.max(0, width - pad.l - pad.r);
  const h = height - pad.t - pad.b;
  const ticks = niceTicks(Math.min(...points.map((p) => p.v)), Math.max(...points.map((p) => p.v)));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const t0 = n ? ms(points[0].t) : 0;
  const t1 = n ? ms(points[n - 1].t) : 1;
  const xs = points.map((p) => pad.l + (t1 === t0 ? w / 2 : ((ms(p.t) - t0) / (t1 - t0)) * w));
  const y = (v: number) => pad.t + ((hi - v) / (hi - lo || 1)) * h;
  const line = xs.map((x, k) => `${k ? "L" : "M"}${x.toFixed(1)},${y(points[k].v).toFixed(1)}`).join("");
  const wash = n ? `${line}L${xs[n - 1].toFixed(1)},${y(0).toFixed(1)}L${xs[0].toFixed(1)},${y(0).toFixed(1)}Z` : "";
  const long = t1 - t0 > 300 * 86400000;
  const xTicks = n ? [...new Set([0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1])] : [];
  const nearest = (px: number) => {
    let best = 0;
    for (let k = 1; k < n; k++) if (Math.abs(xs[k] - px) < Math.abs(xs[best] - px)) best = k;
    return best;
  };
  const i = cur.i;
  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && n > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${label}: from ${points[0].t} to ${points[n - 1].t}, last ${endFmt(points[n - 1].v)}. Use the arrow keys to read each day.`}
          tabIndex={0}
          className="outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          onKeyDown={cur.onKey}
          onFocus={cur.onFocus}
          onBlur={cur.onBlur}
          onPointerLeave={() => cur.setI(null)}
          onPointerMove={(e) => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            cur.setI(nearest(e.clientX - r.left));
          }}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={pad.l + w} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--axis)" : "var(--line)"} strokeWidth={1} />
              <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className={AXIS_TEXT}>
                {fmt(v)}
              </text>
            </g>
          ))}
          {xTicks.map((k) => (
            <text key={k} x={xs[k]} y={height - 6} textAnchor={k === 0 ? "start" : k === n - 1 ? "end" : "middle"} className={AXIS_TEXT}>
              {shortDay(points[k].t, long)}
            </text>
          ))}
          <path d={wash} fill={color} opacity={0.1} />
          <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={xs[n - 1]} cy={y(points[n - 1].v)} r={4} fill={color} stroke="var(--surface)" strokeWidth={2} />
          <text x={xs[n - 1] + 8} y={y(points[n - 1].v) + 4} className="fill-[var(--ink)] text-[11px] font-medium tabular-nums">
            {endFmt(points[n - 1].v)}
          </text>
          {i !== null && (
            <g>
              <line x1={xs[i]} x2={xs[i]} y1={pad.t} y2={pad.t + h} stroke="var(--axis)" strokeWidth={1} />
              <circle cx={xs[i]} cy={y(points[i].v)} r={4} fill={color} stroke="var(--surface)" strokeWidth={2} />
            </g>
          )}
        </svg>
      )}
      {i !== null && n > 0 && <Tip left={xs[i]} width={width} tip={tip(i)} />}
    </div>
  );
}

// --- columns ------------------------------------------------------------------------------------------------------------

function barPath(x0: number, x1: number, base: number, end: number): string {
  const up = end < base;
  const r = Math.min(4, (x1 - x0) / 2, Math.abs(base - end));
  if (up) return `M${x0},${base}L${x0},${end + r}Q${x0},${end} ${x0 + r},${end}L${x1 - r},${end}Q${x1},${end} ${x1},${end + r}L${x1},${base}Z`;
  return `M${x0},${base}L${x0},${end - r}Q${x0},${end} ${x0 + r},${end}L${x1 - r},${end}Q${x1},${end} ${x1},${end - r}L${x1},${base}Z`;
}

export type Column = { key: string; label: string; v: number; color?: string };

/** Columns from one zero baseline (≤24px, 4px rounded at the data end, square at the baseline, 2px gaps). */
export function ColumnChart({ bars, label, height = 220, tip, fmt = axisMoney, valueFmt = money, labels = false, maxLabels = 8 }: {
  bars: Column[];
  label: string;
  height?: number;
  tip: (i: number) => TipContent;
  fmt?: (v: number) => string;
  valueFmt?: (v: number) => string;
  labels?: boolean;
  maxLabels?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const n = bars.length;
  const cur = useCursor(n);
  const pad = { l: 56, r: 8, t: labels ? 22 : 10, b: labels ? 40 : 26 };
  const w = Math.max(0, width - pad.l - pad.r);
  const h = height - pad.t - pad.b;
  const ticks = niceTicks(Math.min(...bars.map((b) => b.v)), Math.max(...bars.map((b) => b.v)));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const y = (v: number) => pad.t + ((hi - v) / (hi - lo || 1)) * h;
  const slot = n ? w / n : 0;
  const bw = Math.max(1, Math.min(24, slot - 2));
  // labels never collide: an axis label every k bars where k leaves room for the longest one, values only when each fits
  const textW = (t: string) => t.length * 6.4 + 8;
  const every = Math.max(1, Math.ceil(n / maxLabels), Math.ceil(Math.max(0, ...bars.map((b) => textW(b.label))) / (slot || 1)));
  const showValues = labels && bars.every((b) => textW(valueFmt(b.v)) <= slot);
  const i = cur.i;
  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && n > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${label}: ${n} bars. Use the arrow keys to read each one.`}
          tabIndex={0}
          className="outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          onKeyDown={cur.onKey}
          onFocus={cur.onFocus}
          onBlur={cur.onBlur}
          onPointerLeave={() => cur.setI(null)}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={pad.l + w} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
              <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className={AXIS_TEXT}>
                {fmt(v)}
              </text>
            </g>
          ))}
          {bars.map((b, k) => {
            const cx = pad.l + slot * k + slot / 2;
            const x0 = cx - bw / 2;
            const end = y(b.v);
            const base = y(0);
            return (
              <g key={b.key}>
                {Math.abs(end - base) >= 0.5 && (
                  <path d={barPath(x0, x0 + bw, base, end)} fill={b.color ?? signColor(b.v)} style={k === i ? { filter: "brightness(1.18)" } : undefined} />
                )}
                {showValues && b.v !== 0 && (
                  <text x={cx} y={b.v > 0 ? end - 6 : end + 14} textAnchor="middle" className="fill-[var(--ink-2)] text-[11px] tabular-nums">
                    {valueFmt(b.v)}
                  </text>
                )}
                {k % every === 0 && (
                  <text x={cx} y={height - (labels ? 22 : 6)} textAnchor="middle" className={AXIS_TEXT}>
                    {b.label}
                  </text>
                )}
                <rect x={pad.l + slot * k} y={pad.t} width={slot} height={h} fill="transparent" onPointerEnter={() => cur.setI(k)} onPointerMove={() => cur.setI(k)} />
              </g>
            );
          })}
          <line x1={pad.l} x2={pad.l + w} y1={y(0)} y2={y(0)} stroke="var(--axis)" strokeWidth={1} />
        </svg>
      )}
      {i !== null && n > 0 && <Tip left={pad.l + slot * i + slot / 2} width={width} tip={tip(i)} />}
    </div>
  );
}

// --- ranked horizontal bars ------------------------------------------------------------------------------------------------

export type HBar = { key: string; name: string; v: number };

/** One row per part, bars from a shared zero line (right = profit, left = loss), the value at the bar's tip. */
export function HBarChart({ rows, label, tip, nameWidth = 112 }: { rows: HBar[]; label: string; tip: (i: number) => TipContent; nameWidth?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const n = rows.length;
  const cur = useCursor(n);
  const rowH = 30;
  const height = n * rowH + 8;
  const neg = rows.some((r) => r.v < 0);
  const pos = rows.some((r) => r.v > 0);
  const left = nameWidth + 8 + (neg ? 64 : 0);
  const right = width - (pos ? 64 : 8);
  const lo = Math.min(0, ...rows.map((r) => r.v));
  const hi = Math.max(0, ...rows.map((r) => r.v));
  const x = (v: number) => left + ((v - lo) / (hi - lo || 1)) * Math.max(0, right - left);
  const zero = x(0);
  const bh = 14;
  const maxChars = Math.floor(nameWidth / 7);
  const i = cur.i;
  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && n > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${label}: ${n} rows. Use the arrow keys to read each one.`}
          tabIndex={0}
          className="outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          onKeyDown={cur.onKey}
          onFocus={cur.onFocus}
          onBlur={cur.onBlur}
          onPointerLeave={() => cur.setI(null)}
        >
          {rows.map((r, k) => {
            const cy = 4 + k * rowH + rowH / 2;
            const end = x(r.v);
            const x0 = Math.min(zero, end);
            const x1 = Math.max(zero, end);
            const rr = Math.min(4, (x1 - x0) / 2, bh / 2);
            const d =
              r.v >= 0
                ? `M${x0},${cy - bh / 2}L${x1 - rr},${cy - bh / 2}Q${x1},${cy - bh / 2} ${x1},${cy - bh / 2 + rr}L${x1},${cy + bh / 2 - rr}Q${x1},${cy + bh / 2} ${x1 - rr},${cy + bh / 2}L${x0},${cy + bh / 2}Z`
                : `M${x1},${cy - bh / 2}L${x0 + rr},${cy - bh / 2}Q${x0},${cy - bh / 2} ${x0},${cy - bh / 2 + rr}L${x0},${cy + bh / 2 - rr}Q${x0},${cy + bh / 2} ${x0 + rr},${cy + bh / 2}L${x1},${cy + bh / 2}Z`;
            const name = r.name.length > maxChars ? `${r.name.slice(0, maxChars - 1)}…` : r.name;
            return (
              <g key={r.key}>
                {k === i && <rect x={0} y={cy - rowH / 2 + 1} width={width} height={rowH - 2} rx={6} fill="var(--surface-2)" />}
                <text x={0} y={cy + 4} className="fill-[var(--ink-2)] text-[12px]">
                  <title>{r.name}</title>
                  {name}
                </text>
                {x1 - x0 >= 0.5 && <path d={d} fill={signColor(r.v)} />}
                <text x={r.v >= 0 ? x1 + 6 : x0 - 6} y={cy + 4} textAnchor={r.v >= 0 ? "start" : "end"} className="fill-[var(--ink)] text-[11px] tabular-nums">
                  {money(r.v)}
                </text>
                <rect x={0} y={cy - rowH / 2} width={width} height={rowH} fill="transparent" onPointerEnter={() => cur.setI(k)} onPointerMove={() => cur.setI(k)} />
              </g>
            );
          })}
          <line x1={zero} x2={zero} y1={2} y2={height - 2} stroke="var(--axis)" strokeWidth={1} />
        </svg>
      )}
      {i !== null && n > 0 && <Tip left={Math.max(0, Math.min(width - 212, nameWidth))} top={4 + (i + 1) * rowH} width={width} tip={tip(i)} />}
    </div>
  );
}

/** The legend of profit / loss charts (rect keys, like the bars). */
export function GainLossLegend({ extra }: { extra?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-ink-2">
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm" style={{ background: GAIN }} />
        Profit
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm" style={{ background: LOSS }} />
        Loss
      </span>
      {extra}
    </div>
  );
}
