// Pieces shared by the auto trader, trade history, strategies and learning pages: times in IST, a trade's
// minute-by-minute path, and a trade's full report (in a side panel or on its own page).
import { Check, Maximize2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { price, signed } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import type { PlanChange, PositionPlan, Check as RiskCheck, TradePlanStory, TradingTrade } from "../lib/types";
import { Badge, ErrorNote, Loading, Notice, Row, Switch, cx } from "./ui";

export const rs = (x: number | null | undefined, d = 2) => price(x, "INR", d);
export const pnlTone = (x: number | null | undefined) => (x === null || x === undefined || Math.abs(x) < 1e-9 ? "" : x > 0 ? "text-up" : "text-down");
export const rText = (x: number | null | undefined) => (x === null || x === undefined ? "—" : `${signed(x, 2)}R`);

/** "09:31" in IST from an ISO time or epoch seconds. */
export function istTime(t: string | number | null | undefined, seconds = false): string {
  if (t === null || t === undefined || t === "") return "—";
  const d = typeof t === "number" ? new Date(t * 1000) : new Date(t);
  if (Number.isNaN(d.getTime())) return String(t);
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: seconds ? "2-digit" : undefined, hour12: false, timeZone: "Asia/Kolkata" });
}

/** "11 Dec, 09:31" in IST. */
export function istDateTime(t: string | number | null | undefined): string {
  if (t === null || t === undefined || t === "") return "—";
  const d = typeof t === "number" ? new Date(t * 1000) : new Date(t);
  if (Number.isNaN(d.getTime())) return String(t);
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });
}

export const minutesBetween = (a: string | null, b: string | null) => (a && b ? Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000)) : null);

/** A switch with its label shown beside it (clicking the words flips it too). */
export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className={cx("inline-flex cursor-pointer items-center gap-2 text-sm text-ink", disabled && "cursor-not-allowed opacity-60")}>
      <Switch on={on} onChange={onChange} label={label} disabled={disabled} />
      <span>{label}</span>
    </label>
  );
}

export function SideBadge({ side }: { side: string }) {
  return <Badge tone={side === "long" ? "up" : "down"}>{side === "long" ? "Long" : "Short"}</Badge>;
}

const PLAN_TONE: Record<string, "up" | "down" | "neutral" | "warn" | "accent"> = { strong: "up", "on track": "accent", slow: "warn", "at risk": "down" };
const PLAN_LABEL: Record<string, string> = { strong: "Strong", "on track": "On track", slow: "Slow", "at risk": "At risk" };

/** How an open trade is doing against its plan. */
export function PlanBadge({ plan }: { plan?: PositionPlan | null }) {
  if (!plan?.status) return null;
  return (
    <Badge tone={PLAN_TONE[plan.status] || "neutral"} title={plan.notes?.join("; ") || undefined}>
      {PLAN_LABEL[plan.status] || plan.status}
    </Badge>
  );
}

const CHANGE_LABEL: Record<string, string> = { exit: "Early exit", stop: "Stop", hold: "Time", extend: "Run further" };
export const planChangeLabel = (c: PlanChange) => CHANGE_LABEL[c.do] || c.do;

const INSTRUMENT: Record<string, string> = { equity: "Stock", future: "Futures", option: "Option" };
export const instrumentLabel = (i: string) => INSTRUMENT[i] || i;

export const STAGES: Record<string, string> = {
  settings: "Agent settings",
  data: "Price data",
  levels: "Stop / target",
  strategy: "Strategy status",
  regime: "Market regime",
  models: "AI models",
  learning: "Learning",
  risk: "Risk rules",
  execution: "Fill",
  plan: "Trade plan",
  selection: "Best-signal choice",
  quality: "Quality score",
  watchlist: "Watchlist (quality 70–79)",
  intelligence: "Market intelligence",
  shadow: "Shadow only (not approved)",
  validation: "Not approved",
};
export const stageLabel = (s?: string) => (s ? STAGES[s] || s : "—");

export function QualityBadge({ quality }: { quality?: string | null }) {
  if (!quality) return null;
  const tone = quality === "good" ? "up" : quality === "poor" ? "down" : "warn";
  return <Badge tone={tone}>{quality === "good" ? "Good decision" : quality === "poor" ? "Poor decision" : "Mixed decision"}</Badge>;
}

/** A trade a data gap touched: its exit price still waits for Upstox's 1-minute bars, was put right from them, or it was held a while with no price. */
export function GapBadge({ t }: { t: Pick<TradingTrade, "gap_minutes" | "price_pending" | "repriced"> }) {
  if (t.price_pending)
    return (
      <Badge tone="warn" title="No price could be read at its exit: booked for now at the last price seen, and priced again from Upstox's 1-minute bars when they can be read.">
        Price pending
      </Badge>
    );
  if (t.repriced) return <Badge title="Its exit was priced from Upstox's 1-minute bars after a data gap.">Priced from bars</Badge>;
  if (t.gap_minutes)
    return (
      <Badge tone="warn" title={`Held ${Math.round(t.gap_minutes)} minutes with no price (a data gap): kept apart from the clean trades in the paper-run results.`}>
        Data gap
      </Badge>
    );
  return null;
}

export function OutcomeBadge({ outcome }: { outcome?: string | null }) {
  if (!outcome) return null;
  return <Badge tone={outcome === "win" ? "up" : outcome === "loss" ? "down" : "neutral"}>{outcome === "win" ? "Win" : outcome === "loss" ? "Loss" : "Flat"}</Badge>;
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** The trade minute by minute in R (1R = the planned risk): the close as a line, each minute's high-low as a band,
 *  with the stop (−1R), the entry (0) and the target marked. */
export function TradePath({ path, targetR, height = 180 }: { path: number[][]; targetR: number | null; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 40, r: 70, t: 10, b: 22 };
  const n = path.length;
  const lo = Math.min(-1.1, ...path.map((p) => p[1]));
  const hi = Math.max(targetR ? targetR + 0.15 : 1, ...path.map((p) => p[0]));
  const w = Math.max(0, width - pad.l - pad.r);
  const h = height - pad.t - pad.b;
  const x = (i: number) => pad.l + (n <= 1 ? w / 2 : (i / (n - 1)) * w);
  const y = (v: number) => pad.t + ((hi - v) / (hi - lo || 1)) * h;
  const line = path.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[2]).toFixed(1)}`).join("");
  const band =
    path.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[0]).toFixed(1)}`).join("") +
    path
      .map((_, k) => n - 1 - k)
      .map((i) => `L${x(i).toFixed(1)},${y(path[i][1]).toFixed(1)}`)
      .join("") +
    "Z";
  const refs: { v: number; label: string; color: string; dash?: string }[] = [
    { v: 0, label: "Entry 0R", color: "var(--axis)", dash: "4 3" },
    { v: -1, label: "Stop −1R", color: "var(--status-critical)" },
  ];
  if (targetR) refs.push({ v: targetR, label: `Target +${targetR.toFixed(1)}R`, color: "var(--status-good)" });
  const ticks = [lo, 0, hi].map((v) => Math.round(v * 10) / 10);
  const hp = hover !== null ? path[hover] : null;
  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && n > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label="The trade minute by minute in R"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const i = n <= 1 ? 0 : Math.round(((e.clientX - r.left - pad.l) / (w || 1)) * (n - 1));
            setHover(Math.max(0, Math.min(n - 1, i)));
          }}
        >
          {ticks.map((v) => (
            <text key={v} x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="fill-[var(--ink-3)] text-[11px]">
              {signed(v, 1)}
            </text>
          ))}
          {refs.map((r) => (
            <g key={r.label}>
              <line x1={pad.l} x2={pad.l + w} y1={y(r.v)} y2={y(r.v)} stroke={r.color} strokeWidth={1} strokeDasharray={r.dash} />
              <text x={pad.l + w + 6} y={y(r.v) + 4} className="fill-[var(--ink-2)] text-[11px]">
                {r.label}
              </text>
            </g>
          ))}
          <path d={band} fill="var(--series-1)" opacity={0.14} />
          <path d={line} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <text x={pad.l} y={height - 6} className="fill-[var(--ink-3)] text-[11px]">
            entry
          </text>
          <text x={pad.l + w} y={height - 6} textAnchor="end" className="fill-[var(--ink-3)] text-[11px]">
            {n} min
          </text>
          {hp && hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + h} stroke="var(--axis)" strokeWidth={1} />
              <circle cx={x(hover)} cy={y(hp[2])} r={4} fill="var(--series-1)" stroke="var(--surface)" strokeWidth={2} />
            </g>
          )}
        </svg>
      )}
      {hp && hover !== null && (
        <div
          className="pointer-events-none absolute top-1 rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink shadow"
          style={{ left: Math.min(Math.max(x(hover) + 8, 0), Math.max(0, width - 170)) }}
        >
          <div className="font-medium">Minute {hover + 1}</div>
          <div className="num text-ink-2">
            close {rText(hp[2])} · high {rText(hp[0])} · low {rText(hp[1])}
          </div>
        </div>
      )}
    </div>
  );
}

export function targetROf(t: Pick<TradingTrade, "watch_entry" | "stop" | "target">): number | null {
  const risk = Math.abs(t.watch_entry - t.stop);
  return risk > 0 ? Math.abs(t.target - t.watch_entry) / risk : null;
}

function List({ title, items, tone }: { title: string; items?: string[]; tone: "up" | "down" | "neutral" }) {
  if (!items?.length) return null;
  return (
    <div>
      <div className="mb-1.5 text-[13px] font-medium text-ink">{title}</div>
      <ul className="space-y-1 text-sm text-ink-2">
        {items.map((s, i) => (
          <li key={i} className="flex gap-2">
            <span className={cx("mt-1.5 size-1.5 shrink-0 rounded-full", tone === "up" ? "bg-[var(--status-good)]" : tone === "down" ? "bg-[var(--status-critical)]" : "bg-[var(--axis)]")} />
            <span>{s}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Checks({ checks }: { checks?: RiskCheck[] }) {
  if (!checks?.length) return <div className="text-sm text-ink-3">No risk checks were run (it was stopped earlier).</div>;
  return (
    <ul className="divide-y divide-line text-sm">
      {checks.map((c, i) => (
        <li key={i} className="flex items-start gap-2 py-1.5">
          {c.ok ? <Check className="mt-0.5 size-4 shrink-0 text-up" aria-label="passed" /> : <X className="mt-0.5 size-4 shrink-0 text-down" aria-label="failed" />}
          <span className="w-40 shrink-0 text-ink">{c.check}</span>
          <span className="min-w-0 text-ink-2">{c.detail}</span>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line px-5 py-4">
      <h3 className="mb-3 text-sm font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

type Explain = { rule: string; held: boolean; values?: Record<string, number | string | null> }[];

/** One trade's full report, refreshed while the trade is open. */
export function useTradeReport(tradeId: string) {
  const r = useApi(() => api.tradingTrade(tradeId), [tradeId]);
  useEvery(r.refresh, 15000, r.data?.id === tradeId && r.data?.status === "open");
  return { ...r, trade: r.data && r.data.id === tradeId ? r.data : null };
}

/** The trade's name line: symbol, side, instrument, result, decision quality; strategy, time and trader below. */
export function TradeHeading({ t, big }: { t: TradingTrade; big?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className={cx("font-semibold text-ink", big ? "text-xl" : "text-base")}>{t.symbol}</h2>
        <SideBadge side={t.side} />
        <Badge>{instrumentLabel(t.instrument)}</Badge>
        {t.status === "open" ? <Badge tone="accent">Open</Badge> : <OutcomeBadge outcome={t.outcome} />}
        <QualityBadge quality={t.quality} />
        <GapBadge t={t} />
        {t.mode !== "live" && <Badge tone="accent">Replay</Badge>}
      </div>
      <div className="mt-1 text-sm text-ink-2">
        {t.strategy} · {t.timeframe} · {istDateTime(t.entry_time)}
        {t.underlying && t.underlying !== t.symbol ? ` · signal on ${t.underlying}` : ""}
        {t.agent ? ` · ${t.agent}` : ""}
      </div>
    </div>
  );
}

/** A trade's report in a side panel, with a link to its full page. */
export function TradeDrawer({ tradeId, onClose }: { tradeId: string; onClose: () => void }) {
  const r = useTradeReport(tradeId);
  const t = r.trade;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Trade review" className="h-full w-full max-w-2xl overflow-y-auto border-l border-line bg-surface shadow-xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface px-5 py-4">
          {t ? <TradeHeading t={t} /> : <h2 className="text-base font-semibold text-ink">Trade</h2>}
          <div className="flex shrink-0 items-center gap-1">
            <Link to={`/trades/${tradeId}`} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-accent hover:bg-surface-2">
              <Maximize2 className="size-4" /> Full report
            </Link>
            <button onClick={onClose} className="rounded-md p-1 text-ink-2 hover:bg-surface-2" aria-label="Close">
              <X className="size-5" />
            </button>
          </div>
        </div>
        {r.error && (
          <div className="p-5">
            <ErrorNote message={r.error} onRetry={r.reload} />
          </div>
        )}
        {!t && !r.error && <Loading className="py-16" />}
        {t && <TradeReport t={t} />}
      </div>
    </div>
  );
}

const MOMENT: Record<string, { label: string; tone: "up" | "down" | "neutral" | "warn" | "accent" }> = {
  signal: { label: "Signal", tone: "accent" },
  order: { label: "Order", tone: "neutral" },
  entry: { label: "Entry", tone: "accent" },
  exit: { label: "Exit", tone: "neutral" },
  manage: { label: "Plan", tone: "warn" },
  system: { label: "System", tone: "neutral" },
  risk: { label: "Risk", tone: "down" },
  learn: { label: "Learning", tone: "up" },
  llm: { label: "AI", tone: "accent" },
  error: { label: "Error", tone: "down" },
};

const RULES: [string, string][] = [
  ["buy_when", "Buy when"],
  ["sell_short_when", "Sell short when"],
  ["exit_long_when", "Close a long when"],
  ["exit_short_when", "Close a short when"],
  ["stop", "Stop"],
  ["target", "Target"],
  ["trailing", "Trailing stop"],
];

const INDICATORS: Record<string, string> = {
  rsi: "RSI (14)",
  adx: "ADX (trend strength)",
  di_spread: "DI+ minus DI−",
  rvol: "Volume vs average",
  rvol_tod: "Volume vs this time of day",
  volume_z: "Volume z-score",
  vwap_dist_atr: "From VWAP (in ATRs)",
  ema20_dist_atr: "From EMA 20 (in ATRs)",
  ema50_dist_atr: "From EMA 50 (in ATRs)",
  bb_percent_b: "Bollinger %B",
  bb_width: "Bollinger width",
  natr: "ATR as % of price",
  supertrend_dir: "Supertrend (1 up, −1 down)",
  macd_hist: "MACD histogram",
  stoch_k: "Stochastic %K",
  cci: "CCI",
  mfi: "Money flow index",
  cmf: "Chaikin money flow",
  chop: "Choppiness",
  minutes_since_open: "Minutes since the open",
  day_change_pct: "Change on the day %",
  range_position: "Place in the day's range (0 low, 1 high)",
  gap_pct: "Opening gap %",
  roc10: "Rate of change (10 candles) %",
  structure_trend: "Structure (1 higher highs, −1 lower lows)",
  ribbon_aligned: "EMA ribbon lined up (1 yes, 0 no)",
  ribbon_width_atr: "EMA ribbon width (in ATRs)",
  hv_rank: "Volatility rank (0–100)",
  ema20_slope_atr: "EMA 20 slope (in ATRs)",
};

const MARKET: Record<string, string> = {
  close: "Nifty 50",
  vwap: "Nifty VWAP",
  ema20: "EMA 20",
  ema50: "EMA 50",
  adx: "ADX",
  natr: "ATR %",
  chop: "Choppiness",
  breadth: "Breadth (share of stocks up)",
  vix_change_pct: "VIX change %",
};

const numText = (v: unknown) => (typeof v === "number" ? (Math.abs(v) >= 100 ? v.toLocaleString("en-IN", { maximumFractionDigits: 1 }) : v.toFixed(2)) : String(v ?? "—"));

type Evidence = { factor: string; label: string; value: string; trades: number; win_rate: number; avg_r: number; effect_r?: number };

/** The plan set at entry (its own target and time, and why) and what was changed while the trade was open. */
function PlanSection({ plan }: { plan: TradePlanStory }) {
  const f = plan.final || {};
  const why = [...(plan.reasons || []), ...(plan.notes || [])];
  return (
    <Section title="The plan">
      <div className="grid gap-x-8 sm:grid-cols-2">
        <div>
          <Row label="Target set" hint={plan.base_r !== null && plan.base_r !== plan.target_r ? `strategy: 1:${plan.base_r}` : undefined}>
            {plan.target_r === null ? "—" : `1:${plan.target_r}`}
          </Row>
          <Row label="Time set" hint={plan.base_hold !== null && plan.base_hold !== plan.hold ? `strategy: ${plan.base_hold} min` : undefined}>
            {plan.hold === null ? "—" : `${plan.hold} min`}
          </Row>
          <Row label="Setup grade">{plan.grade ? `${plan.grade}${plan.score !== null ? ` (${plan.score > 0 ? "+" : ""}${plan.score})` : ""}` : "—"}</Row>
        </div>
        <div>
          <Row label="Win chance at the target" hint={plan.p_source || undefined}>
            {plan.p_win === null ? "not known" : `${Math.round(plan.p_win * 100)}%`}
          </Row>
          <Row label="Expected after charges">{plan.ev_r === null ? "—" : rText(plan.ev_r)}</Row>
          <Row label="In the end" hint={[f.extended ? `target moved ${f.extended}×` : "", f.hold_extended ? `time extended ${f.hold_extended}×` : "", f.cut ? "time cut" : ""].filter(Boolean).join(", ") || undefined}>
            {f.target_r ? `1:${Math.round(f.target_r * 100) / 100}` : "—"}
            {f.hold ? `, ${f.hold} min` : ""}
          </Row>
        </div>
      </div>
      {!!why.length && (
        <div className="mt-3 text-sm">
          <div className="mb-1.5 text-[13px] font-medium text-ink">Why this target and time</div>
          <ul className="space-y-1 text-ink-2">
            {why.map((x, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[var(--series-2)]" />
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3 text-sm">
        <div className="mb-1.5 text-[13px] font-medium text-ink">Checked against the plan while open</div>
        {plan.changes.length ? (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {plan.changes.map((c, i) => (
              <li key={i} className="flex items-start gap-3 px-3 py-2">
                <span className="num w-16 shrink-0 text-ink-3">{c.at ? istTime(String(c.at), true) : "—"}</span>
                <Badge tone={c.do === "exit" ? "down" : c.do === "extend" ? "up" : "neutral"} className="shrink-0">
                  {planChangeLabel(c)}
                </Badge>
                <span className="min-w-0 text-ink-2">{c.why}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-2">Nothing needed changing: the trade went as planned until it closed.</p>
        )}
      </div>
    </Section>
  );
}

/** Everything known about one trade: the numbers, the story in words, the money, how it moved, its timeline and
 *  orders, the review, why it was taken in detail, the strategy's rules and all the data saved with it. */
export function TradeReport({ t }: { t: TradingTrade }) {
  const d = t.decision;
  const explain = (d?.explain as { long?: Explain | null; short?: Explain | null } | undefined)?.[t.side === "short" ? "short" : "long"] || null;
  const held = t.held_minutes ?? minutesBetween(t.entry_time, t.exit_time);
  const rv = t.review;
  const st = t.story;
  const m = t.money;
  const scanner = d?.scanner as { score?: number; parts?: Record<string, number>; change_pct?: number; rvol_day?: number; spread_bps?: number } | undefined;
  const snapshot = d?.snapshot as Record<string, number | string | null> | undefined;
  const regime = d?.regime_detail as { regime?: string; why?: string; tags?: string[]; metrics?: Record<string, number>; vix?: { value?: number; change_pct?: number }; event?: string } | undefined;
  const evidence = ((d?.learner as { evidence?: Evidence[] } | undefined)?.evidence || []).filter((e) => e && e.label);
  const rules = (d?.rules || {}) as Record<string, string | null>;
  const raw = { decision: d, review: rv, track: { mfe_r: t.mfe_r, mae_r: t.mae_r, partials: t.partials } };
  return (
    <>
      <div className="grid grid-cols-2 gap-4 px-5 py-4 sm:grid-cols-4">
        <div>
          <div className="text-[13px] text-ink-2">Net P&amp;L</div>
          <div className={cx("num text-xl font-semibold", pnlTone(t.net))}>{t.net === null ? "open" : rs(t.net)}</div>
        </div>
        <div>
          <div className="text-[13px] text-ink-2">Result in R</div>
          <div className={cx("num text-xl font-semibold", pnlTone(t.r))}>{rText(t.r)}</div>
        </div>
        <div>
          <div className="text-[13px] text-ink-2">Exit</div>
          <div className="text-sm font-medium text-ink">{t.exit_reason || "still open"}</div>
        </div>
        <div>
          <div className="text-[13px] text-ink-2">Held</div>
          <div className="text-sm font-medium text-ink">{held === null || held === undefined ? "—" : `${held} min`}</div>
        </div>
      </div>
      {st && (
        <Section title="In short">
          <div className="space-y-4 text-sm">
            <div>
              <div className="mb-1.5 text-[13px] font-medium text-ink">Why it was taken</div>
              <ul className="space-y-1.5 text-ink-2">
                {st.taken.map((x, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[var(--series-1)]" />
                    <span>{x}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="mb-1 text-[13px] font-medium text-ink">{t.status === "open" ? "Now" : "Why it was closed"}</div>
              <p className="text-ink-2">{st.exit}</p>
              {st.data_gap && (
                <Notice tone="warn" className="mt-2">
                  {st.data_gap}
                </Notice>
              )}
            </div>
            {st.result && (
              <div>
                <div className="mb-1 text-[13px] font-medium text-ink">Result</div>
                <p className="text-ink-2">{st.result}</p>
              </div>
            )}
          </div>
        </Section>
      )}
      {st?.plan && <PlanSection plan={st.plan} />}
      <Section title="The numbers">
        <div className="grid gap-x-8 sm:grid-cols-2">
          <div>
            <Row label="Entry">
              {rs(t.entry_price)} <span className="text-ink-3">at {istTime(t.entry_time, true)}</span>
            </Row>
            <Row label="Exit">
              {t.exit_price === null ? "—" : rs(t.exit_price)} <span className="text-ink-3">{t.exit_time ? `at ${istTime(t.exit_time, true)}` : ""}</span>
            </Row>
            <Row label="Quantity">
              {t.qty}
              {t.lot > 1 ? ` (${Math.round(t.qty / t.lot)} lot${t.qty / t.lot > 1 ? "s" : ""} of ${t.lot})` : ""}
            </Row>
            <Row label="Planned risk">{rs(t.risk_rupees, 0)}</Row>
          </div>
          <div>
            <Row label={t.instrument === "option" ? `Stop (on ${t.underlying})` : "Stop"} hint={t.cur_stop !== t.stop ? `moved to ${rs(t.cur_stop)}` : undefined}>
              {rs(t.stop)}
            </Row>
            <Row label={t.instrument === "option" ? `Target (on ${t.underlying})` : "Target"}>{rs(t.target)}</Row>
            <Row label={t.instrument === "option" ? `${t.underlying} at entry` : "Price at the signal"}>{rs(t.watch_entry)}</Row>
            <Row label="Best / worst while open">
              {rText(t.mfe_r)} / {rText(t.mae_r)}
            </Row>
          </div>
        </div>
        {!!t.partials?.length && (
          <div className="mt-3 text-sm text-ink-2">
            <div className="mb-1 text-[13px] font-medium text-ink">Part closed earlier</div>
            {t.partials.map((x, i) => (
              <div key={i} className="num">
                {x.qty} at {rs(x.price)} ({x.why})
              </div>
            ))}
          </div>
        )}
      </Section>
      {m && (
        <Section title="Money">
          <div className="grid gap-x-8 sm:grid-cols-2">
            <div>
              <Row label="Gross (before charges)">
                <span className={pnlTone(m.gross)}>{m.gross === null ? "—" : rs(m.gross)}</span>
              </Row>
              <Row label="Charges at entry">{rs(m.entry_charges)}</Row>
              <Row label="Charges at exit">{rs(m.exit_charges)}</Row>
              <Row label="Net (after charges)">
                <span className={pnlTone(m.net)}>{m.net === null ? "—" : rs(m.net)}</span>
              </Row>
            </div>
            <div>
              <Row label="Money it used" hint={t.instrument === "equity" ? "intraday margin" : "margin or premium"}>
                {rs(m.capital_used, 0)}
              </Row>
              <Row label="Return on that money">
                <span className={pnlTone(m.return_pct)}>{m.return_pct === null ? "—" : `${signed(m.return_pct, 2)}%`}</span>
              </Row>
              <Row label="Planned risk">{rs(m.risk_rupees, 0)}</Row>
              <Row label="Result in R" hint="net ÷ planned risk">
                <span className={pnlTone(m.r)}>{rText(m.r)}</span>
              </Row>
            </div>
          </div>
        </Section>
      )}
      {t.path && t.path.length > 1 && (
        <Section title="How it moved">
          <TradePath path={t.path} targetR={targetROf(t)} />
        </Section>
      )}
      {!!t.timeline?.length && (
        <Section title="Timeline (IST)">
          <ol className="space-y-2 text-sm">
            {t.timeline.map((x, i) => {
              const k = MOMENT[x.kind] || { label: x.kind, tone: "neutral" as const };
              return (
                <li key={i} className="grid grid-cols-[4.5rem_5.5rem_1fr] items-start gap-2">
                  <span className="num text-ink-3">{istTime(x.at, true)}</span>
                  <span>
                    <Badge tone={k.tone}>{k.label}</Badge>
                  </span>
                  <span className="min-w-0 text-ink">{x.text}</span>
                </li>
              );
            })}
          </ol>
        </Section>
      )}
      {!!t.orders?.length && (
        <Section title="Orders">
          <div className="table-wrap">
            <table className="w-full text-left text-sm" style={{ minWidth: 640 }}>
              <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
                <tr>
                  <th className="px-2 py-1.5 font-medium">Time</th>
                  <th className="px-2 py-1.5 font-medium">For</th>
                  <th className="px-2 py-1.5 font-medium">Order</th>
                  <th className="px-2 py-1.5 text-right font-medium">Qty</th>
                  <th className="px-2 py-1.5 text-right font-medium">Filled at</th>
                  <th className="px-2 py-1.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {t.orders.map((o) => (
                  <tr key={o.id}>
                    <td className="num px-2 py-1.5 text-ink-2">{istTime(o.created_at, true)}</td>
                    <td className="px-2 py-1.5 text-ink">{o.purpose}</td>
                    <td className="px-2 py-1.5 text-ink-2">
                      {o.side} · {o.order_type}
                      {o.limit_price ? ` @ ${rs(o.limit_price)}` : ""} · {o.broker}
                    </td>
                    <td className="num px-2 py-1.5 text-right">
                      {o.filled_qty}/{o.qty}
                    </td>
                    <td className="num px-2 py-1.5 text-right">{o.avg_price === null ? "—" : rs(o.avg_price)}</td>
                    <td className="px-2 py-1.5 text-ink-2">
                      {o.status}
                      {o.reason ? <span className="text-ink-3"> · {o.reason}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      {rv && (
        <Section title="Review">
          {rv.verdict && (
            <p className="mb-3 text-sm text-ink">
              <span className="font-medium">Verdict:</span> {rv.verdict}.{" "}
              <span className="text-ink-2">The decision is judged apart from the result: a good decision can lose, a poor one can win.</span>
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <List title="What was right" items={rv.right} tone="up" />
            <List title="What went wrong" items={rv.wrong} tone="down" />
          </div>
          {!!rv.lessons?.length && (
            <div className="mt-4">
              <List title="Lessons for next time" items={rv.lessons} tone="neutral" />
            </div>
          )}
          {!!rv.quality_points?.length && (
            <div className="mt-4">
              <div className="mb-1.5 text-[13px] font-medium text-ink">Decision checks</div>
              <ul className="flex flex-wrap gap-1.5">
                {rv.quality_points.map((p, i) => (
                  <li key={i}>
                    <Badge tone={p.ok ? "up" : "down"}>
                      {p.ok ? <Check className="size-3" /> : <X className="size-3" />}
                      {p.text}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {rv.llm_note && (
            <div className="mt-4 rounded-lg bg-surface-2 p-3 text-sm text-ink-2">
              <span className="font-medium text-ink">AI note: </span>
              {rv.llm_note}
            </div>
          )}
        </Section>
      )}
      {d && (
        <Section title="Why it was taken, in detail">
          {explain && (
            <ul className="mb-4 space-y-1 text-sm">
              {explain.map((e, i) => (
                <li key={i} className="flex items-start gap-2">
                  {e.held ? <Check className="mt-0.5 size-4 shrink-0 text-up" /> : <X className="mt-0.5 size-4 shrink-0 text-down" />}
                  <span className="text-ink">{e.rule}</span>
                  {e.values && (
                    <span className="num text-ink-3">
                      ({Object.values(e.values)
                        .filter((v) => v !== null && v !== undefined)
                        .map((v) => (typeof v === "number" ? (Math.abs(v) >= 100 ? v.toFixed(1) : v.toFixed(3)) : v))
                        .join(" vs ")})
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-x-8 sm:grid-cols-2">
            <div>
              <Row label="Market regime">{String(d.regime ?? "—")}</Row>
              <Row label="Planned reward to risk">{typeof d.rr === "number" ? `1:${d.rr.toFixed(2)}` : "—"}</Row>
              <Row label="Size">{typeof d.size_factor === "number" ? `× ${d.size_factor.toFixed(2)}` : "full"}</Row>
              {scanner?.score !== undefined && <Row label="Scan score">{`${scanner.score} / 100`}</Row>}
            </div>
            <div>
              <Row label="Decided in">{typeof d.latency_ms === "number" ? `${d.latency_ms.toFixed(0)} ms` : "—"}</Row>
              <Row label="AI models">
                {d.models?.prob_up !== undefined && d.models?.prob_up !== null ? `${Math.round(d.models.prob_up * 100)}% chance up` : d.models?.error ? "not ready" : "not asked"}
              </Row>
              <Row label="Learning">{d.learner ? `${d.learner.verdict}, ${rText(d.learner.estimate_r)} expected` : "—"}</Row>
              {typeof d.strategy_version === "number" && <Row label="Strategy version">{`v${d.strategy_version}`}</Row>}
            </div>
          </div>
          {d.learner?.why && <p className="mt-2 text-sm text-ink-2">{d.learner.why}</p>}
          {!!d.notes?.length && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-2">
              {d.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
          {scanner?.parts && (
            <div className="mt-4">
              <div className="mb-1.5 text-[13px] font-medium text-ink">Scan score, part by part</div>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(scanner.parts).map(([k, v]) => (
                  <Badge key={k}>
                    {k} <span className="num">{numText(v)}</span>
                  </Badge>
                ))}
              </div>
            </div>
          )}
          <div className="mt-4">
            <div className="mb-1 text-[13px] font-medium text-ink">Risk checks</div>
            <Checks checks={d.checks} />
          </div>
        </Section>
      )}
      {snapshot && Object.keys(snapshot).length > 0 && (
        <Section title={`The chart at entry (${t.timeframe} candles on ${t.underlying || t.symbol})`}>
          <div className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(snapshot).map(([k, v]) => (
              <Row key={k} label={INDICATORS[k] || k}>
                {numText(v)}
              </Row>
            ))}
          </div>
        </Section>
      )}
      {regime && (regime.metrics || regime.why) && (
        <Section title="The market at entry">
          {regime.why && <p className="mb-2 text-sm text-ink-2">{regime.why}</p>}
          {!!regime.tags?.length && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {regime.tags.map((x) => (
                <Badge key={x}>{x}</Badge>
              ))}
            </div>
          )}
          <div className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            {regime.vix?.value !== undefined && <Row label="India VIX">{numText(regime.vix.value)}</Row>}
            {Object.entries(regime.metrics || {}).map(([k, v]) => (
              <Row key={k} label={MARKET[k] || k}>
                {numText(v)}
              </Row>
            ))}
          </div>
          {regime.event && <p className="mt-2 text-sm text-ink-2">Event nearby: {regime.event}</p>}
        </Section>
      )}
      {evidence.length > 0 && (
        <Section title="What past trades like it said">
          <div className="table-wrap">
            <table className="w-full text-left text-sm" style={{ minWidth: 560 }}>
              <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
                <tr>
                  <th className="px-2 py-1.5 font-medium">Condition at entry</th>
                  <th className="px-2 py-1.5 text-right font-medium">Past trades</th>
                  <th className="px-2 py-1.5 text-right font-medium">Won</th>
                  <th className="px-2 py-1.5 text-right font-medium">Average</th>
                  <th className="px-2 py-1.5 text-right font-medium">Effect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {evidence.map((e, i) => (
                  <tr key={i}>
                    <td className="px-2 py-1.5 text-ink">
                      {e.label}: <span className="text-ink-2">{e.value}</span>
                    </td>
                    <td className="num px-2 py-1.5 text-right">{e.trades}</td>
                    <td className="num px-2 py-1.5 text-right">{typeof e.win_rate === "number" ? `${Math.round(e.win_rate * 100)}%` : "—"}</td>
                    <td className={cx("num px-2 py-1.5 text-right", pnlTone(e.avg_r))}>{rText(e.avg_r)}</td>
                    <td className={cx("num px-2 py-1.5 text-right", pnlTone(e.effect_r))}>{rText(e.effect_r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      {RULES.some(([k]) => rules[k]) && (
        <Section title="The strategy's rules">
          {RULES.filter(([k]) => rules[k]).map(([k, label]) => (
            <Row key={k} label={label}>
              <span className="font-normal">{rules[k]}</span>
            </Row>
          ))}
        </Section>
      )}
      <Section title="All saved data">
        <details>
          <summary className="cursor-pointer text-sm text-ink-2 hover:text-ink">Show everything the trader saved with this trade</summary>
          <pre className="mt-3 max-h-[480px] overflow-auto rounded-lg bg-surface-2 p-3 text-xs text-ink-2">{JSON.stringify(raw, null, 2)}</pre>
        </details>
      </Section>
    </>
  );
}
