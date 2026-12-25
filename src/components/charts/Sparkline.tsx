// A small trend line for tables and tiles: one quiet line in the secondary ink, the last point marked in the accent.

export function Sparkline({ values, width = 96, height = 28, label }: { values: number[] | undefined; width?: number; height?: number; label?: string }) {
  if (!values || values.length < 2) return <svg width={width} height={height} aria-hidden />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 3;
  const x = (i: number) => pad + (i / (values.length - 1)) * (width - 2 * pad);
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - 2 * pad);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const last = values[values.length - 1];
  const first = values[0];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label || `Trend: ${last >= first ? "up" : "down"} over the period`}>
      <path d={d} fill="none" stroke="var(--ink-3)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(last)} r={2.75} fill="var(--series-1)" stroke="var(--surface)" strokeWidth={1.5} />
    </svg>
  );
}

/** Where today's price sits in its 52-week range: a thin track with a marker. */
export function RangePosition({ low, high, value, className }: { low?: number; high?: number; value?: number; className?: string }) {
  if (low === undefined || high === undefined || value === undefined || high <= low) return <span className="text-ink-3">—</span>;
  const p = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return (
    <div className={className} title={`${Math.round(p * 100)}% of the way from the 52-week low to the high`}>
      <div className="relative h-1.5 w-full rounded-full bg-surface-3">
        <div className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-[var(--series-1)]" style={{ left: `${p * 100}%` }} />
      </div>
    </div>
  );
}
