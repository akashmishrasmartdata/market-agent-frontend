import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { day, plain, price } from "../../lib/format";
import type { CandleRow, PathPoint } from "../../lib/types";

// Daily closes as a line with a light area wash, optional 50/200-day averages, and the forecast (likely path and its
// 10-90% band) to the right of the last close. One y-axis; a crosshair snaps to the nearest day and its tooltip
// lists every series there; arrow keys move it too. Series colours follow the validated order.

type Props = {
  candles: CandleRow[]; // the full history the page has (averages are computed on it, then the window is cut)
  days: number; // how many trading days to show
  currency?: string;
  forecast?: PathPoint[];
  showSma50?: boolean;
  showSma200?: boolean;
  height?: number;
};

type Pt = { i: number; date: string; close?: number; open?: number; high?: number; low?: number; sma50?: number; sma200?: number; likely?: number; lo?: number; hi?: number };

function sma(values: number[], n: number): (number | undefined)[] {
  const out: (number | undefined)[] = new Array(values.length).fill(undefined);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

function niceTicks(min: number, max: number, count = 5): number[] {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) || 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function axisDate(iso: string, long: boolean): string {
  const [y, m, d] = iso.split("-").map(Number);
  return long ? `${MONTHS[m - 1]} ${String(y).slice(2)}` : `${d} ${MONTHS[m - 1]}`;
}

export function PriceChart({ candles, days, currency, forecast, showSma50, showSma200, height = 320 }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(320, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = useMemo<Pt[]>(() => {
    const closes = candles.map((c) => c[4]);
    const s50 = showSma50 ? sma(closes, 50) : [];
    const s200 = showSma200 ? sma(closes, 200) : [];
    const start = Math.max(0, candles.length - days);
    const hist: Pt[] = candles.slice(start).map((c, k) => ({
      i: k,
      date: c[0],
      open: c[1],
      high: c[2],
      low: c[3],
      close: c[4],
      sma50: s50[start + k],
      sma200: s200[start + k],
    }));
    if (forecast?.length && hist.length) {
      const last = hist[hist.length - 1];
      // The forecast starts at the last close, so its line and band leave from the price line.
      last.likely = last.close;
      last.lo = last.close;
      last.hi = last.close;
      forecast.forEach((p) => hist.push({ i: hist.length, date: p.date, likely: p.likely, lo: p.low, hi: p.high }));
    }
    return hist;
  }, [candles, days, forecast, showSma50, showSma200]);

  const lastHist = pts.findLastIndex((p) => p.close !== undefined);
  const hasForecast = pts.some((p) => p.likely !== undefined && p.close === undefined);

  const margin = { top: 12, right: 64, bottom: 28, left: 8 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const values: number[] = [];
  for (const p of pts) for (const v of [p.close, p.sma50, p.sma200, p.lo, p.hi]) if (v !== undefined) values.push(v);
  let lo = values.length ? Math.min(...values) : 0;
  let hi = values.length ? Math.max(...values) : 1;
  const padY = (hi - lo || hi || 1) * 0.06;
  lo -= padY;
  hi += padY;
  const ticks = niceTicks(lo, hi, 5);

  const n = Math.max(1, pts.length - 1);
  const X = (i: number) => margin.left + (i / n) * plotW;
  const Y = (v: number) => margin.top + (1 - (v - lo) / (hi - lo)) * plotH;

  const line = (key: keyof Pt) => {
    let d = "";
    let pen = false;
    for (const p of pts) {
      const v = p[key] as number | undefined;
      if (v === undefined) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${X(p.i).toFixed(1)},${Y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };

  const closeLine = line("close");
  const area =
    lastHist > 0 ? `${closeLine}L${X(lastHist).toFixed(1)},${(margin.top + plotH).toFixed(1)}L${X(0).toFixed(1)},${(margin.top + plotH).toFixed(1)}Z` : "";
  const fc = pts.filter((p) => p.likely !== undefined);
  const band = fc.length
    ? fc.map((p, k) => `${k ? "L" : "M"}${X(p.i).toFixed(1)},${Y(p.hi!).toFixed(1)}`).join("") +
      [...fc].reverse().map((p) => `L${X(p.i).toFixed(1)},${Y(p.lo!).toFixed(1)}`).join("") +
      "Z"
    : "";

  const long = days > 130;
  const xTickCount = Math.max(2, Math.min(7, Math.floor(plotW / 110)));
  const xTicks = Array.from({ length: xTickCount }, (_, k) => Math.round((k / (xTickCount - 1)) * (pts.length - 1)));

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const i = Math.round(((x - margin.left) / plotW) * n);
    setHover(Math.max(0, Math.min(pts.length - 1, i)));
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      setHover((h) => {
        const cur = h ?? pts.length - 1;
        return Math.max(0, Math.min(pts.length - 1, cur + (e.key === "ArrowLeft" ? -1 : 1)));
      });
    }
  };

  const h = hover !== null ? pts[hover] : null;
  const fcEnd = fc.length > 1 ? fc[fc.length - 1] : null;

  const series = [
    { key: "close", label: "Close", color: "var(--series-1)", show: true },
    { key: "forecast", label: "Forecast (likely, 10–90% range)", color: "var(--series-2)", show: hasForecast },
    { key: "sma50", label: "50-day average", color: "var(--series-3)", show: !!showSma50 },
    { key: "sma200", label: "200-day average", color: "var(--series-4)", show: !!showSma200 },
  ].filter((s) => s.show);

  return (
    <div ref={wrap} className="relative w-full">
      {series.length > 1 && (
        <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <svg
        width={width}
        height={height}
        className="block touch-none select-none outline-none"
        role="img"
        aria-label={`Price chart, last ${pts.length} points${hasForecast ? " with the forecast" : ""}. Use the arrow keys to read values.`}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={margin.left} x2={margin.left + plotW} y1={Y(t)} y2={Y(t)} stroke="var(--line)" strokeWidth={1} />
            {/* the forecast's end label sits in this column: drop a tick label it would cover */}
            {!(fcEnd && Math.abs(Y(t) - Y(fcEnd.likely!)) < 16) && (
              <text x={margin.left + plotW + 8} y={Y(t)} dy="0.32em" fontSize={11} fill="var(--ink-2)" className="num">
                {plain(t, currency, t >= 1000 ? 0 : 2)}
              </text>
            )}
          </g>
        ))}
        <line x1={margin.left} x2={margin.left + plotW} y1={margin.top + plotH} y2={margin.top + plotH} stroke="var(--axis)" strokeWidth={1} />
        {xTicks.map((i) => (
          <text key={i} x={X(i)} y={height - 8} fontSize={11} fill="var(--ink-2)" textAnchor={i === 0 ? "start" : i === pts.length - 1 ? "end" : "middle"}>
            {pts[i] ? axisDate(pts[i].date, long) : ""}
          </text>
        ))}

        {area && <path d={area} fill="var(--series-1)" opacity={0.08} />}
        {band && <path d={band} fill="var(--series-2)" opacity={0.14} />}
        {showSma200 && <path d={line("sma200")} fill="none" stroke="var(--series-4)" strokeWidth={2} strokeLinejoin="round" />}
        {showSma50 && <path d={line("sma50")} fill="none" stroke="var(--series-3)" strokeWidth={2} strokeLinejoin="round" />}
        <path d={closeLine} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hasForecast && <path d={line("likely")} fill="none" stroke="var(--series-2)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}

        {hasForecast && lastHist >= 0 && (
          <g>
            <line x1={X(lastHist)} x2={X(lastHist)} y1={margin.top} y2={margin.top + plotH} stroke="var(--axis)" strokeWidth={1} />
            <text x={X(lastHist) + 6} y={margin.top + 11} fontSize={11} fill="var(--ink-2)">
              Forecast
            </text>
          </g>
        )}

        {lastHist >= 0 && pts[lastHist].close !== undefined && (
          <circle cx={X(lastHist)} cy={Y(pts[lastHist].close!)} r={4} fill="var(--series-1)" stroke="var(--surface)" strokeWidth={2} />
        )}
        {fcEnd && (
          <g>
            <circle cx={X(fcEnd.i)} cy={Y(fcEnd.likely!)} r={4} fill="var(--series-2)" stroke="var(--surface)" strokeWidth={2} />
            <rect x={X(fcEnd.i) + 6} y={Y(fcEnd.likely!) - 10} width={56} height={20} rx={4} fill="var(--surface)" opacity={0.9} />
            <text x={X(fcEnd.i) + 8} y={Y(fcEnd.likely!)} dy="0.32em" fontSize={11} fontWeight={600} fill="var(--ink)" className="num">
              {plain(fcEnd.likely, currency, fcEnd.likely! >= 1000 ? 0 : 2)}
            </text>
          </g>
        )}

        {h && (
          <g pointerEvents="none">
            <line x1={X(h.i)} x2={X(h.i)} y1={margin.top} y2={margin.top + plotH} stroke="var(--ink-3)" strokeWidth={1} />
            {h.close !== undefined && <circle cx={X(h.i)} cy={Y(h.close)} r={4} fill="var(--series-1)" stroke="var(--surface)" strokeWidth={2} />}
            {h.close === undefined && h.likely !== undefined && <circle cx={X(h.i)} cy={Y(h.likely)} r={4} fill="var(--series-2)" stroke="var(--surface)" strokeWidth={2} />}
          </g>
        )}
      </svg>

      {h && (
        <div
          className="pointer-events-none absolute z-10 min-w-[170px] rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg"
          style={{
            top: (series.length > 1 ? 28 : 0) + 8,
            left: X(h.i) > width / 2 ? X(h.i) - 186 : X(h.i) + 14,
          }}
        >
          <div className="mb-1.5 font-medium text-ink-2">
            {day(h.date)}
            {h.close === undefined ? " · forecast" : ""}
          </div>
          {h.close !== undefined && (
            <>
              <TipRow color="var(--series-1)" label="Close" value={price(h.close, currency)} />
              <div className="num mb-1 pl-5 text-[11px] text-ink-3">
                O {price(h.open, currency)} · H {price(h.high, currency)} · L {price(h.low, currency)}
              </div>
            </>
          )}
          {h.sma50 !== undefined && <TipRow color="var(--series-3)" label="50-day avg" value={price(h.sma50, currency)} />}
          {h.sma200 !== undefined && <TipRow color="var(--series-4)" label="200-day avg" value={price(h.sma200, currency)} />}
          {h.close === undefined && h.likely !== undefined && (
            <>
              <TipRow color="var(--series-2)" label="Likely" value={price(h.likely, currency)} />
              <div className="num pl-5 text-[11px] text-ink-3">
                10–90%: {price(h.lo, currency)} – {price(h.hi, currency)}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function TipRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-0.5">
      <span className="inline-flex items-center gap-1.5 text-ink-2">
        <span className="inline-block h-0.5 w-3.5 rounded" style={{ background: color }} />
        {label}
      </span>
      <span className="num font-semibold text-ink">{value}</span>
    </div>
  );
}

/** The chart's table view: the last rows and the forecast, so no value depends on hovering. */
export function PriceTable({ candles, forecast, currency, rows = 10 }: { candles: CandleRow[]; forecast?: PathPoint[]; currency?: string; rows?: number }) {
  const last = candles.slice(-rows).reverse();
  return (
    <div className="table-wrap mt-3 rounded-lg border border-line">
      <table className="w-full text-left text-[13px]">
        <thead className="bg-surface-2 text-xs text-ink-2">
          <tr>
            <th className="px-3 py-2 font-medium">Date</th>
            <th className="px-3 py-2 text-right font-medium">Open</th>
            <th className="px-3 py-2 text-right font-medium">High</th>
            <th className="px-3 py-2 text-right font-medium">Low</th>
            <th className="px-3 py-2 text-right font-medium">Close</th>
            <th className="px-3 py-2 text-right font-medium">Volume</th>
          </tr>
        </thead>
        <tbody className="num">
          {forecast?.map((p) => (
            <tr key={`f${p.date}`} className="border-t border-line bg-[color-mix(in_srgb,var(--series-2)_6%,transparent)]">
              <td className="px-3 py-1.5 text-ink-2">{day(p.date)} (forecast)</td>
              <td className="px-3 py-1.5 text-right text-ink-3" colSpan={2}>
                10–90%: {price(p.low, currency)} – {price(p.high, currency)}
              </td>
              <td className="px-3 py-1.5 text-right text-ink-3">—</td>
              <td className="px-3 py-1.5 text-right font-medium">{price(p.likely, currency)}</td>
              <td className="px-3 py-1.5 text-right text-ink-3">—</td>
            </tr>
          ))}
          {last.map((c) => (
            <tr key={c[0]} className="border-t border-line">
              <td className="px-3 py-1.5 text-ink-2">{day(c[0])}</td>
              <td className="px-3 py-1.5 text-right">{price(c[1], currency)}</td>
              <td className="px-3 py-1.5 text-right">{price(c[2], currency)}</td>
              <td className="px-3 py-1.5 text-right">{price(c[3], currency)}</td>
              <td className="px-3 py-1.5 text-right font-medium">{price(c[4], currency)}</td>
              <td className="px-3 py-1.5 text-right text-ink-2">{c[5] ? c[5].toLocaleString("en-IN") : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
