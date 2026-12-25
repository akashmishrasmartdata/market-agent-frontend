import { useEffect, useMemo, useRef, useState } from "react";
import { compact, plain } from "../../lib/format";
import type { OptionRow } from "../../lib/types";
import { cx } from "../ui";

/**
 * Open interest by strike: calls and puts side by side at each strike (or today's change in OI, which can be negative),
 * with the spot and max pain marked. Hover a strike for its numbers.
 */
export function OiChart({ rows, spot, maxPain, mode, height = 300 }: { rows: OptionRow[]; spot: number; maxPain: number | null; mode: "oi" | "chg"; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver((e) => setWidth(Math.max(320, Math.floor(e[0].contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const val = (r: OptionRow, side: "ce" | "pe") => (mode === "oi" ? r[side].oi : r[side].chg_oi);
  const pad = { l: 52, r: 12, t: 16, b: 30 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const { lo, hi, ticks } = useMemo(() => {
    const vals = rows.flatMap((r) => [val(r, "ce"), val(r, "pe")]);
    let lo = Math.min(0, ...vals);
    let hi = Math.max(0, ...vals);
    if (hi === lo) hi = lo + 1;
    const span = hi - lo;
    const step = niceStep(span / 4);
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    const ticks: number[] = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(v);
    return { lo, hi, ticks };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, mode]);

  const n = rows.length;
  const slot = iw / Math.max(1, n);
  const bw = Math.max(1, Math.min(14, (slot - 4) / 2)); // two bars per strike, a 2px gap between them
  const y = (v: number) => pad.t + ih - ((v - lo) / (hi - lo)) * ih;
  const x0 = (i: number) => pad.l + i * slot + slot / 2;
  const strikes = rows.map((r) => r.strike);
  // Where a price falls between strikes (for the spot and max pain lines).
  const xAt = (p: number) => {
    if (!n) return pad.l;
    if (p <= strikes[0]) return x0(0);
    if (p >= strikes[n - 1]) return x0(n - 1);
    const i = strikes.findIndex((s) => s >= p);
    const a = strikes[i - 1];
    const b = strikes[i];
    return x0(i - 1) + ((p - a) / (b - a)) * slot;
  };
  const every = Math.max(1, Math.ceil(n / Math.floor(iw / 56)));
  const h = hover !== null ? rows[hover] : null;
  const zero = y(0);

  return (
    <div ref={box} className="relative w-full">
      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-s1" aria-hidden /> Calls
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-s2" aria-hidden /> Puts
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 border-l border-dashed border-ink" aria-hidden /> Spot
        </span>
        {maxPain !== null && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 border-l-2 border-dotted border-ink-3" aria-hidden /> Max pain
          </span>
        )}
      </div>
      <svg width={width} height={height} role="img" aria-label={`${mode === "oi" ? "Open interest" : "Change in open interest"} by strike, calls and puts`} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
            <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill="var(--ink-3)">
              {compact(t)}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const c = val(r, "ce");
          const p = val(r, "pe");
          const cx0 = x0(i) - bw - 1;
          const px0 = x0(i) + 1;
          const bar = (x: number, v: number, color: string) => {
            const top = Math.min(y(v), zero);
            const hh = Math.max(v === 0 ? 0 : 1, Math.abs(y(v) - zero));
            const r4 = Math.min(3, bw / 2, hh);
            // Rounded at the data end only (away from the zero line).
            const d =
              v >= 0
                ? `M${x},${top + hh} V${top + r4} Q${x},${top} ${x + r4},${top} H${x + bw - r4} Q${x + bw},${top} ${x + bw},${top + r4} V${top + hh} Z`
                : `M${x},${top} V${top + hh - r4} Q${x},${top + hh} ${x + r4},${top + hh} H${x + bw - r4} Q${x + bw},${top + hh} ${x + bw},${top + hh - r4} V${top} Z`;
            return <path d={d} fill={color} opacity={hover === null || hover === i ? 1 : 0.45} />;
          };
          return (
            <g key={r.strike}>
              {bar(cx0, c, "var(--series-1)")}
              {bar(px0, p, "var(--series-2)")}
              {i % every === 0 && (
                <text x={x0(i)} y={height - 10} textAnchor="middle" fontSize={10} fill="var(--ink-3)">
                  {plain(r.strike, "INR", 0)}
                </text>
              )}
              <rect x={x0(i) - slot / 2} y={pad.t} width={slot} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} />
            </g>
          );
        })}
        <line x1={pad.l} x2={width - pad.r} y1={zero} y2={zero} stroke="var(--axis)" strokeWidth={1} />
        {spot > 0 && (
          <g>
            <line x1={xAt(spot)} x2={xAt(spot)} y1={pad.t} y2={pad.t + ih} stroke="var(--ink)" strokeDasharray="4 3" strokeWidth={1} />
            <text x={xAt(spot) + 4} y={pad.t + 9} fontSize={10} fill="var(--ink)">
              Spot {plain(spot, "INR", 0)}
            </text>
          </g>
        )}
        {maxPain !== null && maxPain >= strikes[0] && maxPain <= strikes[n - 1] && (
          <g>
            <line x1={xAt(maxPain)} x2={xAt(maxPain)} y1={pad.t + 14} y2={pad.t + ih} stroke="var(--ink-3)" strokeDasharray="1 3" strokeWidth={2} />
            <text x={xAt(maxPain) + 4} y={pad.t + 22} fontSize={10} fill="var(--ink-2)">
              Max pain
            </text>
          </g>
        )}
      </svg>
      {h && hover !== null && (
        <div
          className={cx("pointer-events-none absolute top-8 z-10 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg")}
          style={{ left: Math.min(Math.max(0, x0(hover) + 12), width - 180) }}
        >
          <div className="mb-1 font-semibold">Strike {plain(h.strike, "INR", 0)}</div>
          <div className="num flex justify-between gap-4">
            <span className="text-ink-2">Calls OI</span>
            <span>
              {compact(h.ce.oi)} ({h.ce.chg_oi >= 0 ? "+" : ""}
              {compact(h.ce.chg_oi)})
            </span>
          </div>
          <div className="num flex justify-between gap-4">
            <span className="text-ink-2">Puts OI</span>
            <span>
              {compact(h.pe.oi)} ({h.pe.chg_oi >= 0 ? "+" : ""}
              {compact(h.pe.chg_oi)})
            </span>
          </div>
          {h.pcr !== null && (
            <div className="num flex justify-between gap-4">
              <span className="text-ink-2">PCR</span>
              <span>{h.pcr.toFixed(2)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function niceStep(x: number): number {
  if (x <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
