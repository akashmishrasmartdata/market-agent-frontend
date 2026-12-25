// A date range picker (a broker's P&L calendar): click one day for that day alone, click a second day for every day
// from the first to the second (either order). Presets apply at once; a picked range applies with Apply. Days are
// YYYY-MM-DD (IST); days after `max` cannot be picked; `marked` days (e.g. days with trades) carry a dot.

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, cx } from "./ui";

export type DayRange = { from: string | null; to: string | null };

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const parts = (s: string) => s.split("-").map(Number) as [number, number, number];
const addDays = (s: string, n: number) => {
  const [y, m, d] = parts(s);
  return iso(y, m - 1, d + n);
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEK = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export const dayLabel = (s: string) => {
  const [y, m, d] = parts(s);
  return `${pad(d)} ${SHORT[m - 1]} ${y}`;
};

export const rangeLabel = (r: DayRange) =>
  !r.from ? "All days" : !r.to || r.to === r.from ? dayLabel(r.from) : `${dayLabel(r.from)} – ${dayLabel(r.to)}`;

/** Inclusive: no range is every day. */
export const inRange = (day: string, r: DayRange) => (!r.from || day >= r.from) && (!r.to || day <= (r.to ?? r.from));

function presets(today: string): { label: string; r: DayRange }[] {
  const [y, m] = parts(today);
  const monthStart = `${y}-${pad(m)}-01`;
  const lastMonthEnd = addDays(monthStart, -1);
  const [ly, lm] = parts(lastMonthEnd);
  const yesterday = addDays(today, -1);
  return [
    { label: "All days", r: { from: null, to: null } },
    { label: "Today", r: { from: today, to: today } },
    { label: "Yesterday", r: { from: yesterday, to: yesterday } },
    { label: "Last 7 days", r: { from: addDays(today, -6), to: today } },
    { label: "Last 30 days", r: { from: addDays(today, -29), to: today } },
    { label: "This month", r: { from: monthStart, to: today } },
    { label: "Last month", r: { from: `${ly}-${pad(lm)}-01`, to: lastMonthEnd } },
  ];
}

function Month({ y, m, max, marked, a, b, hover, onPick, onHover }: {
  y: number; m: number; max: string; marked?: Set<string>; a: string | null; b: string | null; hover: string | null;
  onPick: (d: string) => void; onHover: (d: string | null) => void;
}) {
  const first = new Date(Date.UTC(y, m, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const end = b ?? (a && hover ? hover : a);
  const lo = a && end ? (a < end ? a : end) : a;
  const hi = a && end ? (a < end ? end : a) : a;
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => iso(y, m, i + 1))];
  return (
    <div className="w-[15.5rem]">
      <div className="mb-2 text-center text-sm font-semibold text-ink">
        {MONTHS[m]} {y}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-[11px] text-ink-3">
        {WEEK.map((w) => (
          <div key={w} className="py-1">
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5" onMouseLeave={() => onHover(null)}>
        {cells.map((d, i) => {
          if (!d) return <div key={`e${i}`} />;
          const off = d > max;
          const edge = d === lo || d === hi;
          const inside = !!lo && !!hi && d > lo && d < hi;
          const weekend = (lead + Number(d.slice(8)) - 1) % 7 >= 5;
          return (
            <button
              key={d}
              type="button"
              disabled={off}
              onClick={() => onPick(d)}
              onMouseEnter={() => onHover(d)}
              aria-label={dayLabel(d)}
              aria-pressed={edge || inside}
              className={cx(
                "relative h-8 text-[13px] tabular-nums transition-colors",
                edge ? "rounded-md bg-accent font-semibold text-accent-ink" : inside ? "bg-accent-soft text-ink" : "rounded-md hover:bg-surface-2",
                !edge && !inside && (weekend ? "text-ink-3" : "text-ink"),
                off && "cursor-not-allowed opacity-30 hover:bg-transparent",
              )}
            >
              {Number(d.slice(8))}
              {marked?.has(d) && <span className={cx("absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full", edge ? "bg-accent-ink" : "bg-accent")} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export type DayPreset = { label: string; r: DayRange };

export function DateRangePicker({ value, onChange, max, marked, label = "Dates", presets: own }: {
  value: DayRange; onChange: (r: DayRange) => void; max: string; marked?: Set<string>; label?: string;
  /** The quick choices on the left (default: All days, Today, … Last month). */
  presets?: DayPreset[];
}) {
  const [open, setOpen] = useState(false);
  const [a, setA] = useState<string | null>(value.from);
  const [b, setB] = useState<string | null>(value.to);
  const [hover, setHover] = useState<string | null>(null);
  const start = value.to ?? value.from ?? max;
  const [view, setView] = useState<[number, number]>(() => {
    const [y, m] = parts(start);
    return [y, m - 1];
  });
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const show = () => {
    setA(value.from);
    setB(value.to);
    const [y, m] = parts(value.to ?? value.from ?? max);
    setView([y, m - 1]);
    setOpen(!open);
  };
  const pick = (d: string) => {
    if (!a || b) {
      setA(d);
      setB(null);
    } else if (d < a) {
      setB(a);
      setA(d);
    } else {
      setB(d);
    }
  };
  const apply = (r: DayRange) => {
    onChange(r);
    setOpen(false);
  };
  const [vy, vm] = view;
  const prev: [number, number] = vm === 0 ? [vy - 1, 11] : [vy, vm - 1];
  const next: [number, number] = vm === 11 ? [vy + 1, 0] : [vy, vm + 1];
  const [maxY, maxM] = parts(max);
  const atEnd = vy > maxY || (vy === maxY && vm >= maxM - 1);
  const draft: DayRange = { from: a, to: b ?? a };

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={show}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${rangeLabel(value)}`}
        className="mt-1 inline-flex h-9 min-w-[14rem] items-center gap-2 rounded-lg border border-line bg-surface px-3 text-left text-[13px] text-ink hover:bg-surface-2"
      >
        <CalendarDays className="size-4 text-ink-3" />
        <span className="tabular-nums">{rangeLabel(value)}</span>
      </button>
      {open && (
        <div role="dialog" aria-label="Pick dates" className="absolute left-0 top-full z-40 mt-1 flex max-w-[calc(100vw-1.5rem)] flex-col rounded-xl border border-line bg-surface shadow-xl sm:flex-row">
          <div className="flex flex-wrap gap-0.5 border-b border-line p-2 sm:w-36 sm:flex-col sm:flex-nowrap sm:border-b-0 sm:border-r">
            {(own ?? presets(max)).map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => apply(p.r)}
                className={cx(
                  "rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-surface-2",
                  rangeLabel(p.r) === rangeLabel(value) ? "font-semibold text-accent" : "text-ink-2",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="p-3">
            <div className="flex items-start gap-2 sm:gap-4">
              <button type="button" onClick={() => setView(prev)} aria-label="Earlier month" className="mt-0.5 rounded-md p-1 text-ink-2 hover:bg-surface-2">
                <ChevronLeft className="size-4" />
              </button>
              <div className="hidden sm:block">
                <Month y={prev[0]} m={prev[1]} max={max} marked={marked} a={a} b={b} hover={hover} onPick={pick} onHover={setHover} />
              </div>
              <Month y={vy} m={vm} max={max} marked={marked} a={a} b={b} hover={hover} onPick={pick} onHover={setHover} />
              <button
                type="button"
                onClick={() => !atEnd && setView(next)}
                disabled={atEnd}
                aria-label="Later month"
                className="mt-0.5 rounded-md p-1 text-ink-2 hover:bg-surface-2 disabled:opacity-30"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
              <span className="text-xs text-ink-3">
                {!a ? "Click a day, or a first and a last day." : !b ? `${dayLabel(a)}: click Apply for this day, or click a last day.` : rangeLabel(draft)}
              </span>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button size="sm" variant="primary" disabled={!a} onClick={() => apply(draft)}>
                  Apply
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
