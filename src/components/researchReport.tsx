// One strategy research report (Strategy research page): the verdict and its gates, the data and its split, ATPS v1.0's
// baseline, each indicator's contribution, the parameter search and validation, walk-forward, the chosen candidate's
// checks, market regimes, the AI models and a comparison with random entries. Older reports and NO VALID STRATEGY runs
// lack parts: every section says what is missing instead of failing.
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { modelName, num, pct, day } from "../lib/format";
import { useApi } from "../lib/hooks";
import { BREAKDOWN_DIMS, PARAM_LABELS, researchApi } from "../lib/research";
import type { Acceptance, AiConsensus, Breakdown, BreakdownDim, BreakdownRow, Gate, Params, RandomBaseline, ResearchMetrics, ResearchReport, SearchTrial } from "../lib/research";
import {
  EffectCell,
  METRIC_ROWS,
  MetricsTable,
  PassFail,
  RWithRange,
  Table,
  VerdictBadge,
  int,
  isNum,
  kindLabel,
  n2,
  pp,
  r3,
  td,
  tdR,
  th,
  thR,
} from "./research";
import { istDateTime, pnlTone } from "./trading";
import { Badge, Card, CardHeader, ErrorNote, Loading, Notice, Stat, Tabs, cx } from "./ui";

export type ReportTab = "verdict" | "data" | "baseline" | "indicators" | "search" | "walk" | "candidate" | "regimes" | "ai" | "compare";

export const REPORT_TABS: { value: ReportTab; label: string }[] = [
  { value: "verdict", label: "Verdict" },
  { value: "data", label: "Data" },
  { value: "baseline", label: "ATPS v1.0" },
  { value: "indicators", label: "Indicators" },
  { value: "search", label: "Parameter search" },
  { value: "walk", label: "Walk-forward" },
  { value: "candidate", label: "Candidate" },
  { value: "regimes", label: "Market regimes" },
  { value: "ai", label: "AI models" },
  { value: "compare", label: "Comparison" },
];

const range = (s?: { from?: string | null; to?: string | null } | null) => (s?.from ? `${day(s.from)} – ${day(s.to)}` : undefined);

function Section({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div>
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        {sub && <p className="text-[13px] text-ink-2">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

function Missing({ children }: { children: ReactNode }) {
  return <Notice className="text-[13px]">{children}</Notice>;
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-0.5 pl-5 text-[13px] text-ink-2">
      {items.map((x, i) => (
        <li key={i}>{x.replace(/ -> /g, " → ")}</li>
      ))}
    </ul>
  );
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The rules of a parameter set in a few words (walk-forward folds, validation rows). */
export function paramsSummary(p?: Params | null): string {
  if (!p) return "—";
  const on = (k: string) => p[k] === true;
  const out: string[] = [];
  if (p.tf) out.push(`${p.tf} entry${p.confirm ? ` · ${p.confirm} confirm` : ""}${p.trend ? ` · ${p.trend} trend` : ""}`);
  if (p.fast !== undefined) out.push(`EMA ${p.fast}/${p.slow}${p.mid !== undefined ? `/${p.mid}` : ""}${p.long_ema !== undefined ? `, trend EMA ${p.long_ema}` : ""}`);
  if (p.window) out.push(`entries ${p.window}`);
  if ("rvol" in p) out.push(p.rvol === null ? "volume off" : `volume ${p.rvol}×`);
  if ("adx" in p) out.push(p.adx === null ? "ADX off" : `ADX ${p.adx}`);
  const flags = [on("vwap") && "VWAP", on("rsi") && "RSI", on("structure") && "structure", on("falling_volume") && "falling volume"].filter(Boolean);
  if (flags.length) out.push(flags.join(", "));
  if (p.near_atr !== undefined) out.push(`pullback ${p.near_atr} ATR`);
  if ("stop_atr" in p) out.push(p.stop_atr === null ? "swing stop" : `${p.stop_atr} ATR stop`);
  if (p.rr !== undefined) out.push(`${p.rr}R ${on("trail") ? "trailing" : "fixed"}`);
  if (p.quality !== undefined && p.quality !== null) out.push(`quality ${p.quality}+`);
  return out.join(" · ");
}

// --- the gates ----------------------------------------------------------------------------------------------------------

function plainValue(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (isNum(v)) return num(v, 3);
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (Array.isArray(v)) return v.map(plainValue).join(" / ");
  return String(v);
}

function gateValue(g: Gate): string {
  const v = g.value;
  const pair = Array.isArray(v) ? (v as unknown[]) : null;
  switch (g.key) {
    case "oos_trades":
    case "risk":
      return isNum(v) ? int(v) : plainValue(v);
    case "expectancy":
    case "slippage":
      return isNum(v) ? r3(v) : plainValue(v);
    case "credible":
      return pair ? `${r3(pair[0] as number)} to ${r3(pair[1] as number)}` : plainValue(v);
    case "random":
      return pair ? `${r3(pair[0] as number)} vs ${r3(pair[1] as number)}` : plainValue(v);
    case "profit_factor":
    case "sharpe":
      return isNum(v) ? n2(v) : plainValue(v);
    case "drawdown":
      return isNum(v) ? pp(v) : plainValue(v);
    case "stability":
      return isNum(v) ? pct(v, 0) : plainValue(v);
    case "overfitting":
      return isNum(v) ? n2(v, 3) : plainValue(v);
    case "leakage":
      return v === true ? "none found" : v === false ? "look-ahead found" : "not checked (no signal)";
  }
  return g.value_text ?? plainValue(v);
}

const targetText = (t?: string) => (t || "—").replace(/>=/g, "≥").replace(/<=/g, "≤");

function VerdictTab({ r }: { r: ResearchReport }) {
  const gates = r.gates || [];
  const passed = gates.filter((g) => g.passed).length;
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <VerdictBadge verdict={r.verdict} />
          {gates.length > 0 && (
            <span className="text-sm text-ink-2">
              {passed} of {gates.length} gates passed
            </span>
          )}
        </div>
        {(r.summary || []).map((s, i) => (
          <p key={i} className="text-sm text-ink">
            {targetText(s.replace(/ -> /g, " → "))}
          </p>
        ))}
        <p className="text-[13px] text-ink-2">
          {r.verdict === "candidate"
            ? "Next: the shadow paper test (each session replayed with the current rules and the candidate's, no orders), then your approval on this page."
            : "Nothing changed: ATPS keeps its rules. A version that passes every gate, the shadow paper test and your approval would become its next version."}
        </p>
      </div>
      {gates.length ? (
        <Table
          min={680}
          head={
            <>
              <th className={th}>Gate</th>
              <th className={thR}>Value</th>
              <th className={thR}>Needs</th>
              <th className={th}>Result</th>
            </>
          }
        >
          {gates.map((g) => (
            <tr key={g.key} className={cx(!g.passed && "bg-down-soft/40")}>
              <td className={cx(td, "text-ink")}>{g.label}</td>
              <td className={tdR}>{gateValue(g)}</td>
              <td className={cx(tdR, "text-ink-2")}>{targetText(g.target)}</td>
              <td className={td}>
                <PassFail ok={g.passed} />
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Missing>
          {r.candidate === null || r.candidate === undefined
            ? "No gates were run: no candidate was chosen (none of the best training results held up on the validation sessions, or there were too few sessions)."
            : "This report has no gates."}
        </Missing>
      )}
    </div>
  );
}

// --- the data -----------------------------------------------------------------------------------------------------------

const RISK_LABEL: Record<string, [string, (v: number | boolean | null) => string]> = {
  risk_pct: ["Risk a trade", (v) => `${v}% of the capital`],
  daily_loss_pct: ["Daily loss limit", (v) => `${v}%`],
  max_trades: ["Trades a day", (v) => `${v}`],
  max_open: ["Open positions at once", (v) => `${v}`],
  max_streak: ["Losses in a row, then no new trade that day", (v) => `${v}`],
  position_pct: ["Largest position", (v) => `${v}% of the capital`],
  sector_pct: ["In one sector", (v) => `${v}% of the capital`],
  cooldown_min: ["Wait before a stock that lost is traded again", (v) => `${v} minutes`],
  leverage: ["Leverage", (v) => (v ? "on" : "off (paid in full)")],
  futures_margin_pct: ["Futures margin (with leverage)", (v) => `${v}%`],
  suspend_dd_pct: ["Drawdown that suspends trading", (v) => `${v}%`],
};

function DataTab({ r }: { r: ResearchReport }) {
  const d = r.data;
  if (!d) return <Missing>This report has no data section.</Missing>;
  const split = d.split || {};
  const PARTS: { key: "train" | "valid" | "oos"; label: string; use: string }[] = [
    { key: "train", label: "Training", use: "the parameter search (its bars end before validation)" },
    { key: "valid", label: "Validation", use: "choosing one among the best by training" },
    { key: "oos", label: "Out of sample", use: "one test of the chosen candidate, v1.0 and random entries" },
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Sessions" value={int(d.sessions)} />
        <Stat label="From" value={day(d.from)} sub={`to ${day(d.to)}`} />
        <Stat label="Instruments" value={int(d.instruments?.length)} />
        <Stat label="Entry charts" value={d.entry_charts?.length ? d.entry_charts.join(", ") : "—"} />
      </div>
      <Section title="The split, in time order" sub="The search never holds a bar of the sessions after its own; the out-of-sample sessions are read once, after one candidate is chosen.">
        <Table
          min={620}
          head={
            <>
              <th className={th}>Part</th>
              <th className={th}>From</th>
              <th className={th}>To</th>
              <th className={thR}>Sessions</th>
              <th className={th}>Used for</th>
            </>
          }
        >
          {PARTS.map((p) => (
            <tr key={p.key}>
              <td className={cx(td, "font-medium text-ink")}>{p.label}</td>
              <td className={cx(td, "num text-ink-2")}>{day(split[p.key]?.from)}</td>
              <td className={cx(td, "num text-ink-2")}>{day(split[p.key]?.to)}</td>
              <td className={tdR}>{int(split[p.key]?.count)}</td>
              <td className={cx(td, "text-xs text-ink-2")}>{p.use}</td>
            </tr>
          ))}
        </Table>
      </Section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Costs">
          <p className="text-[13px] text-ink-2">{d.costs || "—"}</p>
        </Section>
        {d.risk && (
          <Section title="Risk rules every result goes through">
            <dl className="divide-y divide-line text-[13px]">
              {Object.entries(d.risk).map(([k, v]) => {
                const lab = RISK_LABEL[k];
                return (
                  <div key={k} className="flex justify-between gap-4 py-1.5">
                    <dt className="text-ink-2">{lab ? lab[0] : k}</dt>
                    <dd className="num text-right text-ink">{lab ? lab[1](v) : plainValue(v)}</dd>
                  </div>
                );
              })}
            </dl>
          </Section>
        )}
      </div>
      {!!d.limits?.length && (
        <Section title="What this research cannot fix">
          <Bullets items={d.limits} />
        </Section>
      )}
      {!!d.problems?.length && (
        <Section title="Data problems while loading the bars">
          <Bullets items={d.problems} />
        </Section>
      )}
      {!!d.instruments?.length && (
        <details className="text-[13px]">
          <summary className="cursor-pointer select-none text-ink-2 hover:text-ink">The {d.instruments.length} instruments</summary>
          <p className="mt-2 text-xs leading-relaxed text-ink-2">{d.instruments.map((s) => s.replace(/\.NS$/, "")).join(", ")}</p>
        </details>
      )}
    </div>
  );
}

// --- ATPS v1.0 ---------------------------------------------------------------------------------------------------------

function RandomStats({ rb, title, compare, compareLabel }: { rb?: RandomBaseline | null; title: string; compare?: number | null; compareLabel: string }) {
  if (!rb) return <Missing>No random-entry baseline in this report.</Missing>;
  const beats = isNum(compare) && isNum(rb.avg_r_p95) ? compare > rb.avg_r_p95 : null;
  return (
    <Section title={title} sub={`${int(rb.runs)} runs of entries at random bars of the same window, as many as the rules make, through the same risk limits and costs.`}>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Median average a trade" value={<span className={pnlTone(rb.avg_r_median)}>{r3(rb.avg_r_median)}</span>} />
        <Stat label="95th percentile" value={<span className={pnlTone(rb.avg_r_p95)}>{r3(rb.avg_r_p95)}</span>} sub="what luck alone reaches" />
        <Stat label="95th percentile Sharpe" value={n2(rb.sharpe_p95)} />
        <Stat label={compareLabel} value={<span className={pnlTone(compare)}>{r3(compare)}</span>} sub={beats === null ? undefined : <PassFail ok={beats} yes="Above luck" no="Not above luck" />} />
      </div>
    </Section>
  );
}

function Violations({ items }: { items?: string[] }) {
  if (!items) return null;
  return items.length ? (
    <Section title={`Risk-limit breaches found (${items.length})`}>
      <Bullets items={items.slice(0, 20)} />
    </Section>
  ) : (
    <p className="text-[13px] text-ink-2">
      <PassFail ok yes="No risk-limit breach" /> in the trades taken, checked again apart from the simulation.
    </p>
  );
}

function BaselineTab({ r }: { r: ResearchReport }) {
  const b = r.baseline;
  if (!b) return <Missing>This report has no baseline (too few sessions to run one).</Missing>;
  const sp = r.data?.split;
  const preRange = sp?.train?.from ? `${day(sp.train.from)} – ${day(sp.valid?.to || sp.train.to)}` : undefined;
  return (
    <div className="space-y-6">
      <Section title="ATPS v1.0, unchanged" sub="The built-in rules, through the trader's portfolio and risk limits, with all charges. The out-of-sample sessions choose nothing for it, so reading them leaks nothing.">
        <MetricsTable
          cols={[
            { label: "Before out of sample", sub: preRange, m: b.pre_oos },
            { label: "Out of sample", sub: range(sp?.oos), m: b.oos },
          ]}
        />
      </Section>
      <RandomStats rb={b.random_pre_oos} title="Random entries (before out of sample)" compare={b.pre_oos?.avg_r} compareLabel="v1.0 before out of sample" />
      {b.random_oos && <RandomStats rb={b.random_oos} title="Random entries (out of sample)" compare={b.oos?.avg_r} compareLabel="v1.0 out of sample" />}
      <Violations items={b.violations} />
    </div>
  );
}

// --- indicator contribution --------------------------------------------------------------------------------------------

function IndicatorsTab({ r }: { r: ResearchReport }) {
  const a = r.ablation;
  if (!a) return <Missing>This report has no indicator tests.</Missing>;
  const removal = new Set(a.removal_candidates || []);
  return (
    <div className="space-y-6">
      <Section title="Each filter added to the EMA core" sub="On the sessions before the out-of-sample ones. An effect counts only when its 90% range is clear of zero.">
        <Table
          min={1040}
          head={
            <>
              <th className={th}>Test</th>
              <th className={thR}>Trades</th>
              <th className={thR}>Won</th>
              <th className={thR}>Average a trade</th>
              <th className={thR}>Before charges</th>
              <th className={thR}>Profit factor</th>
              <th className={thR}>Sharpe</th>
              <th className={thR}>Drawdown</th>
              <th className={thR}>Return</th>
              <th className={th}>Effect of adding it</th>
            </>
          }
        >
          {(a.tests || []).map((t) => {
            const e = t.vs_ema_volume || t.vs_ema;
            return (
              <tr key={t.key}>
                <td className={cx(td, "max-w-[260px] text-ink")}>{t.label}</td>
                <td className={tdR}>{int(t.trades)}</td>
                <td className={tdR}>{isNum(t.win_rate) ? pct(t.win_rate, 1) : "—"}</td>
                <td className={tdR}>
                  <RWithRange v={t.avg_r} ci={t.avg_r_ci90} />
                </td>
                <td className={cx(tdR, pnlTone(t.avg_gross_r))}>{r3(t.avg_gross_r)}</td>
                <td className={tdR}>{n2(t.profit_factor)}</td>
                <td className={tdR}>{n2(t.sharpe)}</td>
                <td className={tdR}>{pp(t.max_dd_pct)}</td>
                <td className={cx(tdR, pnlTone(t.return_pct))}>{pp(t.return_pct)}</td>
                <td className={td}>
                  {e ? (
                    <>
                      <EffectCell e={e} />
                      <div className="mt-0.5 text-[11px] text-ink-3">{t.vs_ema_volume ? "against EMA + volume" : "against EMA only"}</div>
                    </>
                  ) : (
                    <span className="text-ink-3">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      </Section>
      <Section
        title="Each part taken out of the complete v1.0 rules"
        sub="The effect is the complete rules against the rules without it: positive means the part earns its place. Filters are taken out with the quality score off, because a score of 80 checks the same conditions again; the quality score itself is taken out of v1.0."
      >
        <Table
          min={940}
          head={
            <>
              <th className={th}>Without</th>
              <th className={thR}>Trades</th>
              <th className={thR}>Won</th>
              <th className={thR}>Average a trade</th>
              <th className={thR}>Profit factor</th>
              <th className={thR}>Sharpe</th>
              <th className={th}>Complete rules vs without it</th>
              <th className={th}>Keep it?</th>
            </>
          }
        >
          {(a.leave_one_out || []).map((t) => (
            <tr key={t.without}>
              <td className={cx(td, "text-ink")}>
                without {t.without}
                {t.against && <div className="text-[12px] text-ink-3">{t.against === "v1_0" ? "against v1.0" : "against the rules without the score"}</div>}
              </td>
              <td className={tdR}>{int(t.trades)}</td>
              <td className={tdR}>{isNum(t.win_rate) ? pct(t.win_rate, 1) : "—"}</td>
              <td className={tdR}>
                <RWithRange v={t.avg_r} ci={t.avg_r_ci90} />
              </td>
              <td className={tdR}>{n2(t.profit_factor)}</td>
              <td className={tdR}>{n2(t.sharpe)}</td>
              <td className={td}>
                <EffectCell e={t.full_vs_without} />
              </td>
              <td className={td}>
                {t.keep ? <PassFail ok yes="Keep: adds value" /> : removal.has(t.without) ? <PassFail ok={false} no="Could be removed" /> : <span className="text-ink-2">Unclear</span>}
              </td>
            </tr>
          ))}
        </Table>
        {a.removal_candidates && (
          <p className="text-[13px] text-ink-2">
            {a.removal_candidates.length
              ? `Parts with no measurable value, or that hurt: ${a.removal_candidates.join(", ")}. The search may switch them off; it does not have to.`
              : "Every part either adds value or there are too few trades to tell."}
          </p>
        )}
      </Section>
      {!!a.reported_only?.length && (
        <Section title="Reported only, never a candidate">
          <Table
            min={720}
            head={
              <>
                <th className={th}>Rules</th>
                <th className={thR}>Trades</th>
                <th className={thR}>Won</th>
                <th className={thR}>Average a trade</th>
                <th className={thR}>Profit factor</th>
                <th className={thR}>Sharpe</th>
              </>
            }
          >
            {a.reported_only.map((t) => (
              <tr key={t.label}>
                <td className={cx(td, "max-w-[340px] text-ink")}>{t.label}</td>
                <td className={tdR}>{int(t.trades)}</td>
                <td className={tdR}>{isNum(t.win_rate) ? pct(t.win_rate, 1) : "—"}</td>
                <td className={tdR}>
                  <RWithRange v={t.avg_r} ci={t.avg_r_ci90} />
                </td>
                <td className={tdR}>{n2(t.profit_factor)}</td>
                <td className={tdR}>{n2(t.sharpe)}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}
    </div>
  );
}

// --- the search and validation ----------------------------------------------------------------------------------------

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

/** Each trial's training Sharpe by trial number: one series of dots, a zero line, and the trials with too few trades
 *  (not scored) as hollow marks in a strip under the axis. It fills its card (fixedWidth: a set width instead). */
export function TrialsChart({ trials, minTrades, fixedWidth }: { trials: SearchTrial[]; minTrades: number; fixedWidth?: number }) {
  const [ref, measured] = useWidth<HTMLDivElement>();
  const width = fixedWidth ?? measured;
  const [hover, setHover] = useState<number | null>(null);
  const height = 220;
  const pad = { l: 44, r: 12, t: 10, b: 46 };
  const scored = (t: SearchTrial) => (t.trades ?? 0) >= minTrades && isNum(t.sharpe);
  const vals = trials.filter(scored).map((t) => t.sharpe as number);
  const lo0 = Math.min(0, ...vals);
  const hi0 = Math.max(0, ...vals);
  const span = hi0 - lo0 || 1;
  const lo = lo0 - span * 0.06;
  const hi = hi0 + span * 0.06;
  const n = trials.length;
  const maxTrial = Math.max(1, ...trials.map((t) => t.trial));
  const w = Math.max(0, width - pad.l - pad.r);
  const h = height - pad.t - pad.b;
  const x = (k: number) => pad.l + (maxTrial <= 1 ? w / 2 : ((k - 1) / (maxTrial - 1)) * w);
  const y = (v: number) => pad.t + ((hi - v) / (hi - lo)) * h;
  const stripY = pad.t + h + 16;
  const ticks = [lo0, 0, hi0].filter((v, i, a) => a.indexOf(v) === i);
  const hp = hover !== null ? trials[hover] : null;
  return (
    <div>
      <div ref={ref} className="relative w-full" style={{ height }}>
        {width > 0 && n > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`Training Sharpe of each of ${n} trials; ${trials.length - vals.length} had too few trades to be scored`}
            onMouseLeave={() => setHover(null)}
            onMouseMove={(e) => {
              const rc = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
              const k = 1 + ((e.clientX - rc.left - pad.l) / (w || 1)) * (maxTrial - 1);
              let best = 0;
              for (let i = 1; i < n; i++) if (Math.abs(trials[i].trial - k) < Math.abs(trials[best].trial - k)) best = i;
              setHover(best);
            }}
          >
            {ticks.map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={pad.l + w} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--axis)" : "var(--line)"} strokeWidth={1} strokeDasharray={v === 0 ? undefined : "3 3"} />
                <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="fill-[var(--ink-3)] text-[11px]">
                  {v.toFixed(1)}
                </text>
              </g>
            ))}
            {trials.map((t, i) =>
              scored(t) ? (
                <circle key={i} cx={x(t.trial)} cy={y(t.sharpe as number)} r={3} fill="var(--series-1)" stroke="var(--surface)" strokeWidth={1} />
              ) : (
                <circle key={i} cx={x(t.trial)} cy={stripY} r={2.5} fill="none" stroke="var(--ink-3)" strokeWidth={1} />
              ),
            )}
            <text x={pad.l} y={height - 4} className="fill-[var(--ink-3)] text-[11px]">
              trial 1
            </text>
            <text x={pad.l + w} y={height - 4} textAnchor="end" className="fill-[var(--ink-3)] text-[11px]">
              trial {maxTrial}
            </text>
            {hp && hover !== null && (
              <g>
                <line x1={x(hp.trial)} x2={x(hp.trial)} y1={pad.t} y2={stripY + 4} stroke="var(--axis)" strokeWidth={1} />
                <circle cx={x(hp.trial)} cy={scored(hp) ? y(hp.sharpe as number) : stripY} r={4.5} fill={scored(hp) ? "var(--series-1)" : "var(--surface)"} stroke={scored(hp) ? "var(--surface)" : "var(--ink-2)"} strokeWidth={2} />
              </g>
            )}
          </svg>
        )}
        {hp && hover !== null && (
          <div className="pointer-events-none absolute top-1 rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink shadow" style={{ left: Math.min(Math.max(x(hp.trial) + 10, 0), Math.max(0, width - 230)) }}>
            <div className="font-medium">Trial {hp.trial}</div>
            <div className="num text-ink-2">
              {scored(hp) ? `Sharpe ${n2(hp.sharpe)}` : "too few trades: not scored"} · {int(hp.trades)} trades · {r3(hp.avg_r)} a trade
            </div>
          </div>
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-4 text-xs text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" aria-hidden>
            <circle cx="5" cy="5" r="4" fill="var(--series-1)" />
          </svg>
          Training Sharpe (annualised)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" aria-hidden>
            <circle cx="5" cy="5" r="3.5" fill="none" stroke="var(--ink-3)" />
          </svg>
          Fewer than {minTrades} trades: not scored (strip under the axis)
        </span>
      </div>
    </div>
  );
}

const sameParams = (a?: Params | null, b?: Params | null) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

function SearchTab({ r }: { r: ResearchReport }) {
  const s = r.search;
  const minTrades = s?.minimum_trades?.train ?? Number(/at least (\d+) trades/.exec(s?.objective || "")?.[1] || 40);
  const vrows = r.validation || [];
  return (
    <div className="space-y-6">
      {!s ? (
        <Missing>This report has no parameter search.</Missing>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Sampler" value={<span className="text-base">{s.sampler || "—"}</span>} />
            <Stat label="Trials" value={int(s.trials)} sub={`${int(s.distinct)} distinct rule sets`} />
            <Stat label="Trials with a positive average" value={isNum(s.positive_share) ? pct(s.positive_share, 0) : "—"} sub="on the training sessions" />
            <Stat label="What it maximises" value={<span className="text-base">Training Sharpe</span>} sub={s.objective} />
          </div>
          {!!s.all?.length && (
            <Section title="Each trial on the training sessions" sub="A cloud with no clear top is what a search without an edge looks like; the best of many trials is expected to look good by luck (see the deflated Sharpe).">
              <TrialsChart trials={s.all} minTrades={minTrades} />
            </Section>
          )}
          {s.space && (
            <details className="text-[13px]">
              <summary className="cursor-pointer select-none text-ink-2 hover:text-ink">The search space</summary>
              <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                {Object.entries(s.space).map(([k, choices]) => (
                  <div key={k} className="flex justify-between gap-3 border-b border-line py-1">
                    <dt className="text-ink-2">{PARAM_LABELS[k] || k}</dt>
                    <dd className="num text-right text-ink">{choices.map((c) => (c === null ? "off" : c === true ? "on" : c === false ? "off" : String(c))).join(", ")}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </>
      )}
      <Section title="The best by training, on the validation sessions" sub="Each must make money on the validation sessions with enough trades; the one with the best validation Sharpe is the candidate.">
        {!vrows.length ? (
          <Missing>No rule set had enough training trades to be tried on the validation sessions.</Missing>
        ) : (
          <Table
            min={1080}
            head={
              <>
                <th className={th}>Changes from v1.0</th>
                <th className={thR}>Training trades</th>
                <th className={thR}>Training average</th>
                <th className={thR}>Training Sharpe</th>
                <th className={thR}>Validation trades</th>
                <th className={thR}>Validation average</th>
                <th className={thR}>Validation Sharpe</th>
                <th className={th}>Result</th>
              </>
            }
          >
            {vrows.map((v, i) => (
              <tr key={i} className={cx(sameParams(v.params, r.candidate?.params) && "bg-accent-soft/40")}>
                <td className={cx(td, "max-w-[340px]")}>
                  {sameParams(v.params, r.candidate?.params) && (
                    <Badge tone="accent" className="mb-1">
                      Chosen
                    </Badge>
                  )}
                  {v.changes?.length ? <Bullets items={v.changes} /> : <span className="text-ink-2">v1.0's rules</span>}
                </td>
                <td className={tdR}>{int(v.train?.trades)}</td>
                <td className={tdR}>
                  <RWithRange v={v.train?.avg_r} />
                </td>
                <td className={tdR}>{n2(v.train?.sharpe)}</td>
                <td className={tdR}>{int(v.valid?.trades)}</td>
                <td className={tdR}>
                  <RWithRange v={v.valid?.avg_r} ci={v.valid?.avg_r_ci90} />
                </td>
                <td className={tdR}>{n2(v.valid?.sharpe)}</td>
                <td className={cx(td, "max-w-[240px]")}>
                  <PassFail ok={v.passed} />
                  {v.why && <div className="text-xs text-ink-2">{v.why}</div>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </div>
  );
}

// --- walk-forward -----------------------------------------------------------------------------------------------------

function WalkTab({ r }: { r: ResearchReport }) {
  const w = r.walk_forward;
  if (!w) return <Missing>This report has no walk-forward test.</Missing>;
  return (
    <div className="space-y-5">
      <p className="text-[13px] text-ink-2">
        The search is run again on each earlier stretch ({int(w.trials_per_fold)} trials a fold) and its best rules are tested on the stretch after it, before the
        out-of-sample sessions. An edge that is real holds up on most stretches it was not chosen on.
      </p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Stat label="Folds that made money" value={w.of ? `${int(w.positive)} of ${int(w.of)}` : "—"} />
        <Stat label="Efficiency" value={n2(w.efficiency)} sub="test Sharpe ÷ training Sharpe (1 = held up fully)" />
        <Stat label="Trials a fold" value={int(w.trials_per_fold)} />
      </div>
      <Table
        min={1000}
        head={
          <>
            <th className={th}>Fold</th>
            <th className={th}>Searched up to</th>
            <th className={th}>Tested on</th>
            <th className={th}>Its best rules</th>
            <th className={thR}>Training Sharpe</th>
            <th className={thR}>Test trades</th>
            <th className={thR}>Test average</th>
            <th className={thR}>Test Sharpe</th>
          </>
        }
      >
        {(w.folds || []).map((f) => (
          <tr key={f.fold}>
            <td className={cx(td, "font-medium text-ink")}>{f.fold}</td>
            <td className={cx(td, "num whitespace-nowrap text-ink-2")}>{day(f.train_to)}</td>
            <td className={cx(td, "num whitespace-nowrap text-ink-2")}>{f.test ? `${day(f.test[0])} – ${day(f.test[1])}` : "—"}</td>
            <td className={cx(td, "max-w-[360px] text-xs text-ink-2")}>{f.params ? paramsSummary(f.params) : f.note || "—"}</td>
            <td className={tdR}>{n2(f.train_sharpe)}</td>
            <td className={tdR}>{int(f.test_metrics?.trades)}</td>
            <td className={tdR}>
              <RWithRange v={f.test_metrics?.avg_r} ci={f.test_metrics?.avg_r_ci90} />
            </td>
            <td className={tdR}>{n2(f.test_metrics?.sharpe)}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

// --- the candidate ----------------------------------------------------------------------------------------------------

const STRESS_ROWS = METRIC_ROWS.filter((m) => ["Trades", "Won", "Average a trade", "Profit factor", "Sharpe", "Deepest drawdown"].includes(m.label));

function CandidateTab({ r, acceptance }: { r: ResearchReport; acceptance: Acceptance }) {
  const c = r.candidate;
  if (!c)
    return (
      <Missing>
        No candidate was chosen: none of the best training results held up on the validation sessions (or there were too few sessions), so the untouched
        out-of-sample sessions were used only for v1.0's baseline.
      </Missing>
    );
  const sp = r.data?.split;
  const failed = (r.gates || []).filter((g) => !g.passed);
  const dsr = c.deflated_sharpe;
  const stab = c.stability;
  const leak = c.leakage;
  const cons = c.consistency;
  return (
    <div className="space-y-6">
      {r.verdict !== "candidate" && failed.length > 0 && (
        <Notice tone="down">
          The chosen candidate failed {failed.length} of {r.gates?.length} gates ({failed.map((g) => g.label.toLowerCase()).join("; ")}): it is not a valid strategy and
          does not go to shadow paper.
        </Notice>
      )}
      <Section title="What it changes from v1.0">
        {c.changes?.length ? <Bullets items={c.changes} /> : <p className="text-[13px] text-ink-2">{c.changes ? "Nothing: v1.0's rules." : "Not in this report."}</p>}
      </Section>
      <Section title="Its numbers on every stretch">
        <MetricsTable
          cols={[
            { label: "Training", sub: range(sp?.train), m: c.train },
            { label: "Validation", sub: range(sp?.valid), m: c.valid },
            { label: "Before out of sample", m: c.pre_oos },
            { label: "Out of sample", sub: range(sp?.oos), m: c.oos },
            { label: "Whole test", m: c.whole },
          ]}
        />
      </Section>
      <RandomStats rb={c.random_oos} title="Random entries (out of sample)" compare={c.oos?.avg_r} compareLabel="Candidate out of sample" />
      <Section title="Stress (out of sample)" sub="The same rules with worse fills and higher charges: an edge that vanishes here is too thin to trade.">
        <MetricsTable
          rows={STRESS_ROWS}
          cols={[
            { label: "As tested", m: c.oos },
            { label: "Slippage ×2", m: c.stress?.slippage_x2 },
            { label: "Slippage ×3", m: c.stress?.slippage_x3 },
            { label: "Charges ×1.5", m: c.stress?.charges_x1_5 },
          ]}
        />
      </Section>
      <Section
        title="Parameter stability"
        sub={
          <>
            Each parameter one step either way, before the out-of-sample sessions. {isNum(stab?.share) ? `${pct(stab.share, 0)} hold up` : "—"} (needs{" "}
            {pct(acceptance.stable_share ?? 0.7, 0)}).
          </>
        }
      >
        {stab?.rows?.length ? (
          <Table
            min={640}
            head={
              <>
                <th className={th}>Change</th>
                <th className={thR}>Trades</th>
                <th className={thR}>Average a trade</th>
                <th className={thR}>Sharpe</th>
                <th className={th}>Holds up?</th>
              </>
            }
          >
            {stab.rows.map((s, i) => (
              <tr key={i}>
                <td className={cx(td, "text-ink")}>{s.change.replace(/ -> /g, " → ")}</td>
                <td className={tdR}>{int(s.trades)}</td>
                <td className={cx(tdR, pnlTone(s.avg_r))}>{r3(s.avg_r)}</td>
                <td className={tdR}>{n2(s.sharpe)}</td>
                <td className={td}>
                  <PassFail ok={s.holds} yes="Holds" no="Does not" />
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Missing>No neighbours in this report.</Missing>
        )}
      </Section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Deflated Sharpe" sub="The chance that the chosen Sharpe beats the best that this many trials would show by luck (daily Sharpe, not annualised).">
          {dsr ? (
            <dl className="divide-y divide-line text-[13px]">
              {(
                [
                  ["Probability", isNum(dsr.probability) ? <span>{n2(dsr.probability, 3)} <span className="text-ink-3">(needs {acceptance.dsr ?? 0.95})</span></span> : "—"],
                  ["Trials counted", int(dsr.trials)],
                  ["Expected best by luck", n2(dsr.expected_best_by_luck, 4)],
                  ["Chosen daily Sharpe", n2(dsr.daily_sharpe, 4)],
                  ["Skew · kurtosis", `${n2(dsr.skew)} · ${n2(dsr.kurtosis)}`],
                  ["Sessions", int(dsr.sessions)],
                ] as [string, ReactNode][]
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-1.5">
                  <dt className="text-ink-2">{k}</dt>
                  <dd className="num text-right text-ink">{v}</dd>
                </div>
              ))}
              {dsr.note && <div className="py-1.5 text-xs text-ink-3">{dsr.note}</div>}
            </dl>
          ) : (
            <Missing>Not in this report.</Missing>
          )}
        </Section>
        <Section title="Look-ahead and risk limits">
          <div className="space-y-2 text-[13px] text-ink-2">
            <div>
              {leak ? (
                <>
                  <PassFail ok={leak.ok === null || leak.ok === undefined ? null : leak.ok !== false} yes="No look-ahead found" no="Look-ahead found" />{" "}
                  {leak.ok === null || leak.ok === undefined ? "No signal to check." : `${int(leak.checked)} signals rebuilt from the bars up to them${leak.leaks?.length ? `; ${leak.leaks.length} differed` : ""}.`}
                </>
              ) : (
                "Not checked in this report."
              )}
            </div>
            <Violations items={c.violations} />
          </div>
        </Section>
      </div>
      <Section title="Consistency over the whole test" sub={cons?.note}>
        {cons?.folds?.length ? (
          <Table
            min={480}
            head={
              <>
                <th className={th}>Period</th>
                <th className={thR}>Trades</th>
                <th className={thR}>Average a trade</th>
                <th className={thR}>Won</th>
              </>
            }
          >
            {cons.folds.map((f) => (
              <tr key={f.fold}>
                <td className={cx(td, "text-ink")}>{f.fold}</td>
                <td className={tdR}>{int(f.trades)}</td>
                <td className={cx(tdR, pnlTone(f.avg_r))}>{r3(f.avg_r)}</td>
                <td className={tdR}>{pct(f.win_rate, 1)}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Missing>{cons?.note || "Not in this report."}</Missing>
        )}
      </Section>
    </div>
  );
}

// --- market regimes ---------------------------------------------------------------------------------------------------

const DIM_LABEL: Record<BreakdownDim, string> = {
  regime: "Market regime",
  side: "Side",
  time: "Time of entry",
  month: "Month",
  weekday: "Weekday",
  volatility: "Volatility (stop distance)",
};

const groupLabel = (dim: BreakdownDim, g: string) => {
  const s = dim === "weekday" || dim === "volatility" ? g.replace(/^\d+ /, "") : g;
  return dim === "side" || dim === "regime" ? s.charAt(0).toUpperCase() + s.slice(1) : s;
};

function DimTable({ dim, base, cand }: { dim: BreakdownDim; base?: Breakdown; cand?: Breakdown }) {
  const b = base?.[dim] || [];
  const c = cand?.[dim] || [];
  const groups = [...new Set([...b.map((x) => x.group), ...c.map((x) => x.group)])].sort();
  if (!groups.length) return null;
  const bm = new Map(b.map((x) => [x.group, x]));
  const cm = new Map(c.map((x) => [x.group, x]));
  const withCand = !!cand;
  const cells = (x?: BreakdownRow) => (
    <>
      <td className={tdR}>{int(x?.trades)}</td>
      <td className={tdR}>{isNum(x?.win_rate) ? pct(x!.win_rate, 0) : "—"}</td>
      <td className={cx(tdR, pnlTone(x?.avg_r))}>{r3(x?.avg_r)}</td>
      <td className={tdR}>{n2(x?.profit_factor)}</td>
    </>
  );
  const cuts = dim === "volatility" ? base?.stop_pct_cuts || cand?.stop_pct_cuts : undefined;
  return (
    <Section title={DIM_LABEL[dim]} sub={cuts && cuts.length === 2 ? `Stop distance (v1.0's trades): tight up to ${num(cuts[0], 2)}% of the price, middle up to ${num(cuts[1], 2)}%.` : undefined}>
      <Table
        min={withCand ? 720 : 420}
        head={
          <>
            <th className={th}>Group</th>
            <th className={thR}>v1.0 trades</th>
            <th className={thR}>Won</th>
            <th className={thR}>Average</th>
            <th className={thR}>PF</th>
            {withCand && (
              <>
                <th className={thR}>Candidate trades</th>
                <th className={thR}>Won</th>
                <th className={thR}>Average</th>
                <th className={thR}>PF</th>
              </>
            )}
          </>
        }
      >
        {groups.map((g) => (
          <tr key={g}>
            <td className={cx(td, "whitespace-nowrap text-ink")}>{groupLabel(dim, g)}</td>
            {cells(bm.get(g))}
            {withCand && cells(cm.get(g))}
          </tr>
        ))}
      </Table>
    </Section>
  );
}

function RegimesTab({ r }: { r: ResearchReport }) {
  const base = r.baseline?.regimes;
  const cand = r.candidate?.regimes;
  if (!base && !cand) return <Missing>This report has no breakdown by market conditions.</Missing>;
  return (
    <div className="space-y-6">
      <p className="text-[13px] text-ink-2">
        Every trade of the whole test (before and after the split), grouped. An edge confined to one group, or one month, is luck until it shows up elsewhere.
        {!cand && " No candidate in this report: v1.0 only."}
      </p>
      <div className="grid gap-6 xl:grid-cols-2">
        {BREAKDOWN_DIMS.map((dim) => (
          <DimTable key={dim} dim={dim} base={base} cand={cand} />
        ))}
      </div>
    </div>
  );
}

// --- AI models --------------------------------------------------------------------------------------------------------

const AI_TONE = (v?: string) => (!v ? "neutral" : /^helps/.test(v) ? "up" : /^hurts/.test(v) ? "down" : "neutral");

// How an offline run made each model's past answers (the server keeps none): one line a model, and the notes on where it
// differs from the live trader.
function HowMade({ h }: { h: Record<string, unknown> }) {
  const lines = Object.entries(h)
    .filter(([, v]) => v && typeof v === "object" && !Array.isArray(v) && typeof (v as { how?: unknown }).how === "string")
    .map(([k, v]) => [k, (v as { how: string }).how] as const);
  const notes = Array.isArray(h.faithfulness_notes) ? (h.faithfulness_notes as unknown[]).filter((x): x is string => typeof x === "string") : [];
  if (!lines.length && !notes.length) return null;
  return (
    <details className="rounded-lg border border-line p-3 text-[13px]">
      <summary className="cursor-pointer font-medium text-ink">How the models' past answers were made</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-2">
        {lines.map(([k, how]) => (
          <li key={k}>
            <span className="text-ink">{modelName(k)}:</span> {how}
          </li>
        ))}
      </ul>
      {notes.length > 0 && (
        <>
          <div className="mt-3 font-medium text-ink">Where this differs from the live trader</div>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-ink-2">
            {notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}

function ConsensusBlock({ c }: { c: AiConsensus }) {
  const rates = Object.entries(c.train_hit_rates || {});
  return (
    <div className="space-y-2 text-[13px]">
      {c.kept == null ? (
        <p className="text-ink-2">
          {c.verdict || "—"} ({int(c.trades)} trades after the training sessions)
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <Stat label="Trades judged" value={int(c.trades)} sub={`${int(c.kept)} kept`} />
            <Stat label="Average: all" value={<span className={pnlTone(c.avg_r_all)}>{r3(c.avg_r_all)}</span>} />
            <Stat label="Kept" value={<span className={pnlTone(c.avg_r_kept)}>{r3(c.avg_r_kept)}</span>} />
            <Stat label="Dropped" value={<span className={pnlTone(c.avg_r_dropped)}>{r3(c.avg_r_dropped)}</span>} />
            <Stat label="Verdict" value={<Badge tone={AI_TONE(c.verdict)}>{c.verdict || "—"}</Badge>} />
          </div>
          <EffectCell e={c.kept_vs_dropped} />
        </>
      )}
      {c.weights && c.kept != null && (
        <div className="text-xs text-ink-2">
          Weights: {Object.entries(c.weights).map(([k, v]) => `${modelName(k)} ${num(v, 3)}`).join(" · ")}
        </div>
      )}
      {rates.length > 0 && (
        <div className="text-xs text-ink-2">
          Direction right on the training sessions: {rates.map(([k, v]) => `${modelName(k)} ${isNum(v) ? pct(v, 1) : "—"}`).join(" · ")}
        </div>
      )}
    </div>
  );
}

function AiTab({ r }: { r: ResearchReport }) {
  const ai = r.ai;
  if (!ai || !ai.ran)
    return (
      <Missing>
        The AI models were not checked in this run{ai?.note ? `: ${ai.note}` : " (only offline runs, with the models' past answers made by the ML server's code, check them)"}.
      </Missing>
    );
  const cons = ai.consensus;
  return (
    <div className="space-y-6">
      <p className="text-[13px] text-ink-2">
        Each model on its own against v1.0's {int(ai.base_trades)} trades (rules and quality score, the AI left out): how often its direction {ai.ahead_bars ? `${ai.ahead_bars} bars ahead ` : ""}
        was right, and the trades it would keep (it agrees) against the ones it would turn down. A model that only cuts trades, without better ones, is no reason for
        a mandatory filter.
      </p>
      <Table
        min={1120}
        head={
          <>
            <th className={th}>Model</th>
            <th className={thR}>Answers</th>
            <th className={thR}>Coverage</th>
            <th className={thR} title="Its direction right, the bars ahead">
              Direction right
            </th>
            <th className={thR} title="Ranking winners above losers: 0.5 = a coin">
              AUC
            </th>
            <th className={thR}>Kept · dropped</th>
            <th className={thR}>Average: all</th>
            <th className={thR}>Kept</th>
            <th className={thR}>Dropped</th>
            <th className={th}>Kept vs dropped</th>
            <th className={th}>Verdict</th>
          </>
        }
      >
        {(ai.models || []).map((m) => (
          <tr key={m.model}>
            <td className={cx(td, "font-medium text-ink")}>{modelName(m.model)}</td>
            <td className={tdR}>{int(m.answers)}</td>
            <td className={tdR}>{isNum(m.coverage) ? pct(m.coverage, 0) : "—"}</td>
            <td className={tdR}>{isNum(m.direction_hit_rate) ? pct(m.direction_hit_rate, 1) : "—"}</td>
            <td className={tdR}>{n2(m.auc_win, 3)}</td>
            <td className={tdR}>
              {int(m.kept)} · {int(m.dropped)}
            </td>
            <td className={cx(tdR, pnlTone(m.avg_r_all))}>{r3(m.avg_r_all)}</td>
            <td className={cx(tdR, pnlTone(m.avg_r_kept))}>{r3(m.avg_r_kept)}</td>
            <td className={cx(tdR, pnlTone(m.avg_r_dropped))}>{r3(m.avg_r_dropped)}</td>
            <td className={td}>
              <EffectCell e={m.kept_vs_dropped} />
            </td>
            <td className={cx(td, "max-w-[220px]")}>{m.verdict ? <Badge tone={AI_TONE(m.verdict)} className="whitespace-normal">{m.verdict}</Badge> : "—"}</td>
          </tr>
        ))}
      </Table>
      <Section title="Weighted consensus" sub={ai.consensus_note}>
        {cons ? (
          <ConsensusBlock c={cons} />
        ) : (
          <Missing>No consensus: no model was right more than half the time on the training sessions, or no trade came after them.</Missing>
        )}
      </Section>
      {ai.equal_weights && (
        <Section title="Every model with the same weight" sub="The average of all the models' answers, judged on the same validation sessions.">
          <ConsensusBlock c={ai.equal_weights} />
        </Section>
      )}
      {ai.how_made && <HowMade h={ai.how_made} />}
      {ai.news && (
        <Section title="News (FinBERT)">
          <p className="text-[13px] text-ink-2">{ai.news}</p>
        </Section>
      )}
    </div>
  );
}

// --- the comparison ---------------------------------------------------------------------------------------------------

type CompareRow = { key: string; label: ReactNode; sub?: string; m: Pick<ResearchMetrics, "avg_r" | "avg_r_ci90" | "profit_factor" | "sharpe" | "max_dd_pct" | "trades"> | null; muted?: boolean };

function randomRows(rb: RandomBaseline | undefined, where: string): CompareRow[] {
  if (!rb) return [];
  const rows = rb.rows || [];
  const nums = (k: "profit_factor" | "sharpe" | "trades") => rows.map((x) => x[k]).filter(isNum);
  return [
    { key: "rnd-med", label: "Random entries: median", sub: where, muted: true, m: { avg_r: rb.avg_r_median ?? null, profit_factor: median(nums("profit_factor")), sharpe: median(nums("sharpe")), trades: median(nums("trades")) ?? undefined } },
    { key: "rnd-p95", label: "Random entries: 95th percentile", sub: `${where}; what luck alone reaches`, muted: true, m: { avg_r: rb.avg_r_p95 ?? null, profit_factor: null, sharpe: rb.sharpe_p95 ?? null } },
  ];
}

function CompareTab({ r }: { r: ResearchReport }) {
  const rows = useMemo<CompareRow[]>(() => {
    const out: CompareRow[] = [];
    const b = r.baseline;
    const c = r.candidate;
    if (b?.oos) out.push({ key: "v10", label: "ATPS v1.0", sub: "out of sample", m: b.oos });
    if (c?.oos) out.push({ key: "cand", label: r.verdict === "candidate" ? "Candidate (ATPS v1.1)" : "Chosen candidate (failed gates)", sub: "out of sample", m: c.oos });
    if (c?.random_oos) out.push(...randomRows(c.random_oos, "out of sample, the candidate's window"));
    else if (b?.random_oos) out.push(...randomRows(b.random_oos, "out of sample, v1.0's window"));
    else if (b?.random_pre_oos) {
      if (b.pre_oos) out.push({ key: "v10pre", label: "ATPS v1.0", sub: "before out of sample", m: b.pre_oos });
      out.push(...randomRows(b.random_pre_oos, "before out of sample, v1.0's window"));
    }
    return out;
  }, [r]);
  if (!rows.length) return <Missing>Nothing to compare in this report.</Missing>;
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-ink-2">
        The same sessions, the same risk limits and charges. A strategy worth trading is above the random entries' 95th percentile, not only their median.
      </p>
      <Table
        min={820}
        head={
          <>
            <th className={th}>Strategy</th>
            <th className={thR}>Average a trade</th>
            <th className={thR}>Profit factor</th>
            <th className={thR}>Sharpe</th>
            <th className={thR}>Deepest drawdown</th>
            <th className={thR}>Trades</th>
          </>
        }
      >
        {rows.map((x) => (
          <tr key={x.key}>
            <td className={td}>
              <div className={x.muted ? "text-ink-2" : "font-medium text-ink"}>{x.label}</div>
              {x.sub && <div className="text-xs text-ink-3">{x.sub}</div>}
            </td>
            <td className={tdR}>
              <RWithRange v={x.m?.avg_r} ci={x.m?.avg_r_ci90} />
            </td>
            <td className={tdR}>{n2(x.m?.profit_factor)}</td>
            <td className={tdR}>{n2(x.m?.sharpe)}</td>
            <td className={tdR}>{pp(x.m?.max_dd_pct)}</td>
            <td className={tdR}>{int(x.m?.trades)}</td>
          </tr>
        ))}
      </Table>
      <p className="text-xs text-ink-3">The report keeps the random entries' average, Sharpe, profit factor and trades per run, not their drawdown; their 95th percentile is kept for the average and the Sharpe only.</p>
    </div>
  );
}

// --- the report ---------------------------------------------------------------------------------------------------------

/** One section of a report. */
export function ReportBody({ r, tab, acceptance }: { r: ResearchReport; tab: ReportTab; acceptance: Acceptance }) {
  switch (tab) {
    case "verdict":
      return <VerdictTab r={r} />;
    case "data":
      return <DataTab r={r} />;
    case "baseline":
      return <BaselineTab r={r} />;
    case "indicators":
      return <IndicatorsTab r={r} />;
    case "search":
      return <SearchTab r={r} />;
    case "walk":
      return <WalkTab r={r} />;
    case "candidate":
      return <CandidateTab r={r} acceptance={acceptance} />;
    case "regimes":
      return <RegimesTab r={r} />;
    case "ai":
      return <AiTab r={r} />;
    case "compare":
      return <CompareTab r={r} />;
  }
}

export function ReportView({ rid, acceptance }: { rid: string; acceptance: Acceptance }) {
  const rep = useApi(() => researchApi.report(rid), [rid]);
  const [tab, setTab] = useState<ReportTab>("verdict");
  // useApi keeps the last answer while the next loads: show a report only for the run asked for.
  const r = rep.data && (rep.data.id === rid || !rep.data.id) ? rep.data : undefined;
  const err = rep.error;
  return (
    <Card>
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            Report: {kindLabel(r?.kind)}
            {r && <VerdictBadge verdict={r.verdict} />}
          </span>
        }
        subtitle={
          r ? (
            <>
              {r.made_at ? istDateTime(r.made_at) : ""} · run <span className="num">{r.id}</span>
              {r.source ? ` · ${r.source}` : ""}
              {isNum(r.search?.trials) ? ` · ${int(r.search?.trials)} trials` : ""}
              {isNum(r.seconds) ? ` · took ${Math.round(r.seconds / 60)} min` : ""}
            </>
          ) : (
            `run ${rid}`
          )
        }
      />
      {rep.loading && !r && <Loading label="Loading the report…" />}
      {err && <ErrorNote message={researchErrorText(err)} onRetry={rep.reload} />}
      {r && (
        <>
          <Tabs value={tab} onChange={setTab} tabs={REPORT_TABS} />
          <div className="mt-5">
            <ReportBody r={r} tab={tab} acceptance={acceptance} />
          </div>
        </>
      )}
    </Card>
  );
}

/** useApi has already made the error friendly; a run the server no longer keeps gets its own words. */
function researchErrorText(msg: string): string {
  return /research run does not exist/i.test(msg) ? "That research run is no longer kept on the server. Pick another run from the list." : msg;
}
