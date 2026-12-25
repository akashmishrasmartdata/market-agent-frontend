import { cx } from "../ui";

// Dot-and-interval rows (one model per row, one reference line) and coverage bars against a target. Plain HTML with
// percentage positions, so they reflow with the card; every value is printed in the row (and in the table below them).

export type IntervalRow = { key: string; label: string; value: number; lo?: number | null; hi?: number | null; muted?: boolean; note?: string };

export function IntervalChart({ rows, reference = 1, refLabel, format = (x: number) => x.toFixed(3), cap = 2 }: { rows: IntervalRow[]; reference?: number; refLabel: string; format?: (x: number) => string; cap?: number }) {
  if (!rows.length) return null;
  const all = rows.flatMap((r) => [r.value, r.lo ?? r.value, r.hi ?? r.value]).concat(reference);
  const min = Math.min(...all);
  const max = Math.min(cap, Math.max(...all));
  const pad = (max - min || 0.2) * 0.08;
  const lo = Math.max(0, min - pad);
  const hi = max + pad;
  const P = (v: number) => `${(100 * (Math.min(v, hi) - lo)) / (hi - lo)}%`;
  const ticks = niceSteps(lo, hi);
  return (
    <div className="text-[13px]">
      <div className="grid grid-cols-[minmax(120px,190px)_1fr_64px] items-end gap-x-3 pb-1">
        <div />
        <div className="relative h-5 text-[11px] text-ink-3">
          {ticks.map((t) => (
            <span key={t} className="num absolute -translate-x-1/2" style={{ left: P(t) }}>
              {t}
            </span>
          ))}
        </div>
        <div />
      </div>
      {rows.map((r) => {
        const clipped = r.value > hi || (r.hi ?? 0) > hi;
        return (
          <div key={r.key} className="grid grid-cols-[minmax(120px,190px)_1fr_64px] items-center gap-x-3 py-1.5" title={`${r.label}: ${format(r.value)}${r.lo != null && r.hi != null ? ` (95% ${format(r.lo)} – ${format(r.hi)})` : ""}${r.note ? ` · ${r.note}` : ""}`}>
            <div className={cx("truncate", r.muted ? "text-ink-2" : "font-medium text-ink")}>{r.label}</div>
            <div className="relative h-6">
              {ticks.map((t) => (
                <span key={t} className="absolute inset-y-0 w-px bg-line" style={{ left: P(t) }} />
              ))}
              <span className="absolute inset-y-0 w-0.5 bg-ink-3" style={{ left: P(reference) }} />
              {r.lo != null && r.hi != null && (
                <span className={cx("absolute top-1/2 h-0.5 -translate-y-1/2 rounded", r.muted ? "bg-ink-3" : "bg-[var(--series-1)]")} style={{ left: P(r.lo), width: `calc(${P(r.hi)} - ${P(r.lo)})` }} />
              )}
              <span
                className={cx("absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface", r.muted ? "bg-ink-3" : "bg-[var(--series-1)]")}
                style={{ left: P(r.value) }}
              />
              {clipped && <span className="absolute right-0 top-1/2 -translate-y-1/2 text-xs text-ink-2">›</span>}
            </div>
            <div className="num text-right font-medium text-ink">{format(r.value)}</div>
          </div>
        );
      })}
      <div className="grid grid-cols-[minmax(120px,190px)_1fr_64px] gap-x-3 pt-1">
        <div />
        <div className="relative h-4 text-[11px] text-ink-2">
          <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: P(reference) }}>
            ▲ {refLabel}
          </span>
        </div>
        <div />
      </div>
    </div>
  );
}

function niceSteps(lo: number, hi: number): number[] {
  const span = hi - lo;
  const step = span > 2 ? 0.5 : span > 1 ? 0.25 : span > 0.4 ? 0.1 : 0.05;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(2)));
  return out;
}

export type BarRow = { key: string; label: string; value: number; muted?: boolean };

/** Bars on a 0–100% scale with a target line (e.g. 80% for a 10–90% range). */
export function TargetBars({ rows, target, targetLabel }: { rows: BarRow[]; target: number; targetLabel: string }) {
  return (
    <div className="text-[13px]">
      {rows.map((r) => (
        <div key={r.key} className="grid grid-cols-[minmax(120px,190px)_1fr_48px] items-center gap-x-3 py-1.5" title={`${r.label}: ${Math.round(r.value * 100)}% (target ${Math.round(target * 100)}%)`}>
          <div className={cx("truncate", r.muted ? "text-ink-2" : "font-medium text-ink")}>{r.label}</div>
          <div className="relative h-5">
            <span className="absolute inset-y-1 left-0 right-0 rounded bg-surface-2" />
            <span className={cx("absolute left-0 top-1/2 h-2.5 -translate-y-1/2 rounded-r", r.muted ? "bg-ink-3" : "bg-[var(--series-1)]")} style={{ width: `${Math.min(1, r.value) * 100}%` }} />
            <span className="absolute inset-y-0 w-0.5 bg-ink-2" style={{ left: `${target * 100}%` }} />
          </div>
          <div className="num text-right font-medium text-ink">{Math.round(r.value * 100)}%</div>
        </div>
      ))}
      <div className="grid grid-cols-[minmax(120px,190px)_1fr_48px] gap-x-3 pt-1">
        <div />
        <div className="relative h-4 text-[11px] text-ink-2">
          <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${target * 100}%` }}>
            ▲ {targetLabel}
          </span>
        </div>
        <div />
      </div>
    </div>
  );
}

/** A signed value as a bar from a centre line: right = positive, left = negative. Arrow and sign carry the meaning. */
export function CentredBar({ value, max }: { value: number; max: number }) {
  const w = Math.min(1, Math.abs(value) / (max || 1)) * 50;
  return (
    <div className="relative h-2 w-24 rounded-full bg-surface-2" aria-hidden>
      <span className="absolute inset-y-[-2px] left-1/2 w-px bg-axis" />
      <span
        className={cx("absolute inset-y-0 rounded-full", value >= 0 ? "bg-[var(--status-good)]" : "bg-[var(--status-critical)]")}
        style={value >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }}
      />
    </div>
  );
}
