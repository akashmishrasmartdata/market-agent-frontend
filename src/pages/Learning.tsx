// What the auto trader has learned from every trade: which conditions win and which lose, which models to trust and
// where, the trade-outcome model's honest check, and proposed rule changes that are tested on past bars before they
// apply. Learning never changes a weight after one trade: it reads the whole record, weighted by where it came from.
import { Brain, FlaskConical, Lightbulb, Shuffle } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CentredBar } from "../components/charts/ValidationCharts";
import { useFeedback } from "../components/feedback";
import { ModelPipelines } from "../components/pipelines";
import { Optimizer } from "../components/optimizer";
import { AiVsTraditional } from "../components/versus";
import { istDateTime, pnlTone, rText } from "../components/trading";
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Loading, Notice, PageHeader, Segmented, Stat, cx } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { modelName, pct } from "../lib/format";
import { useApi } from "../lib/hooks";
import type { AllocationRow } from "../lib/desk";
import type { LearnFactor, LearnSlice, LearningView, Proposal } from "../lib/types";

const SOURCES: Record<string, { label: string; weight: number; hint: string }> = {
  live: { label: "Live paper trades", weight: 1, hint: "real-time decisions" },
  replay: { label: "Replays", weight: 0.7, hint: "past days, traded minute by minute" },
  shadow: { label: "Signals not taken", weight: 0.5, hint: "followed afterwards, so skipping is judged too" },
  backtest: { label: "Backtests", weight: 0.3, hint: "rules on past bars" },
};
const META_STATE: Record<string, { label: string; tone: "up" | "down" | "neutral" | "warn" | "accent" }> = {
  useful: { label: "Useful: used to size trades", tone: "up" },
  "no edge": { label: "No edge: not used", tone: "neutral" },
  learning: { label: "Learning: too few trades", tone: "neutral" },
  waiting: { label: "Waiting for the ML server", tone: "warn" },
  error: { label: "Error", tone: "down" },
};

const th = "px-3 py-2 font-medium";
const thR = "px-3 py-2 text-right font-medium";

export default function Learning() {
  const v = useApi(() => api.learning(), []);
  const d = v.data;
  return (
    <div className="space-y-5">
      <PageHeader
        title="Learning"
        subtitle="What the trader learns from every trade, including the signals it skipped: what was right, what went wrong, and which models to trust. Rule changes are tested on past bars before they apply."
        right={
          <div className="flex gap-2">
            <Link to="/autotrader">
              <Button>Auto trader</Button>
            </Link>
            <Link to="/strategies">
              <Button>Strategies</Button>
            </Link>
          </div>
        }
      />
      {v.loading && !d && <Loading />}
      {v.error && <ErrorNote message={v.error} onRetry={v.reload} />}
      {d && d.summary.trades === 0 && (
        <Card>
          <Empty title="Nothing learned yet" icon={<Brain className="size-5" />}>
            Learning starts with the first closed trade. Replay a past day in the auto trader, or backtest a strategy, to give it a record now.
          </Empty>
        </Card>
      )}
      {d && d.summary.trades > 0 && <LearningBody d={d} onChanged={v.refresh} />}
      <ModelPipelines />
      <AiVsTraditional />
      <Optimizer />
    </div>
  );
}

function LearningBody({ d, onChanged }: { d: LearningView; onChanged: () => void }) {
  const s = d.summary;
  return (
    <>
      <Card>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Trades on record" value={s.trades.toLocaleString("en-IN")} sub="every one, winners and losers" />
          <Stat label="Average a trade" value={<span className={pnlTone(s.avg_r)}>{rText(s.avg_r)}</span>} sub="weighted by source, after charges" />
          <Stat label="Won" value={s.win_rate === null ? "—" : pct(s.win_rate, 0)} />
          <Stat label="Rule changes proposed" value={d.proposals.length} sub={d.proposals_at ? `checked ${istDateTime(Number(d.proposals_at))}` : "after each session"} />
        </div>
        <div className="mt-5 grid gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(SOURCES).map(([k, src]) => (
            <div key={k} className="rounded-lg bg-surface-2 px-3 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] text-ink-2">{src.label}</span>
                <span className="num text-sm font-semibold text-ink">{(s.by_source[k] || 0).toLocaleString("en-IN")}</span>
              </div>
              <div className="text-xs text-ink-3">
                counts × {src.weight} · {src.hint}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <MetaCard meta={d.meta} />
        <Proposals items={d.proposals} onChanged={onChanged} />
      </div>

      <Allocation rows={d.allocation || []} />

      <Factors rows={d.factors} />

      <div className="grid gap-5 xl:grid-cols-2">
        <Breakdown d={d} />
        <ModelTrust d={d} />
      </div>

      <Card>
        <CardHeader title="How it learns" icon={<Lightbulb className="size-4" />} />
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
          <li>Every closed trade is reviewed: what was right, what went wrong, and whether the decision was good apart from the result (a good decision can lose).</li>
          <li>Signals that were not taken are followed to their outcome too, so the record is not only the trades it liked (no selection bias).</li>
          <li>A trade counts as a success when it reached its target before its stop; that is what the trade-outcome model learns.</li>
          <li>Conditions that reliably lose (90% confidence) block similar trades; weak ones cut the size. Nothing makes a trade bigger than the risk rules allow.</li>
          <li>The trade-outcome model is retrained in the background and only used when it beats a plain guess on trades it has not seen. Weights never change after a single trade.</li>
          <li>Which models to trust (above) only changes how much each model's call counts. The models themselves are retrained by their own pipelines (below), each checked on data it never saw before the trader uses it.</li>
          <li>Proposed rule changes are backtested first and applied only when they help; every change is kept as a strategy version you can restore.</li>
        </ul>
      </Card>
    </>
  );
}

function MetaCard({ meta }: { meta: LearningView["meta"] }) {
  const st = META_STATE[meta.state] || { label: meta.state, tone: "neutral" as const };
  return (
    <Card>
      <CardHeader title="Trade-outcome model" subtitle="LightGBM / XGBoost on every trade's conditions: will it reach the target before the stop?" icon={<Brain className="size-4" />} right={<Badge tone={st.tone}>{st.label}</Badge>} />
      {meta.note && <p className="mt-3 text-sm text-ink-2">{meta.note}</p>}
      {(meta.champion || meta.decision || meta.live_check) && (
        <div className="mt-3 space-y-1 rounded-lg bg-surface-2 px-3 py-2 text-[13px]">
          {meta.champion && (
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-ink-2">Champion in use</span>
              <span className="num text-ink">
                AUC {meta.champion.auc === null ? "—" : meta.champion.auc.toFixed(3)} · {meta.champion.trades} trades · {istDateTime(meta.champion.at)}
              </span>
            </div>
          )}
          {meta.decision && <div className="text-ink-2">Last retrain: {meta.decision}</div>}
          {meta.live_check && (
            <div className="text-ink-2">
              On the last {meta.live_check.trades} live trades: error {meta.live_check.brier?.toFixed(3) ?? "—"} vs plain guess {meta.live_check.base_brier?.toFixed(3) ?? "—"}
              {meta.live_check.worse_than_base ? " (worse: rolled back)" : " (holding up)"}
            </div>
          )}
        </div>
      )}
      {meta.trades !== undefined && (
        <div className="mt-3 grid grid-cols-3 gap-4">
          <Stat label="Trained on" value={meta.trades} sub={meta.live_trades !== undefined ? `${meta.live_trades} live` : undefined} />
          <Stat label="Reached target" value={meta.win_rate !== undefined ? pct(meta.win_rate, 0) : "—"} sub="the base rate to beat" />
          <Stat label="Checked" value={meta.history?.length ? `${meta.history.length}×` : "—"} />
        </div>
      )}
      {!!meta.models?.length && (
        <div className="table-wrap mt-4">
          <table className="w-full min-w-[460px] text-left text-sm">
            <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
              <tr>
                <th className={th}>Model</th>
                <th className={thR}>Tested on</th>
                <th className={thR} title="0.5 = no better than a coin; above 0.55 = some skill">
                  AUC
                </th>
                <th className={thR} title="Lower is better; must beat the plain guess">
                  Error (Brier)
                </th>
                <th className={thR}>Plain guess</th>
                <th className={th}>Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {meta.models.map((m) => (
                <tr key={m.model}>
                  <td className="px-3 py-2 text-ink">{modelName(m.model)}</td>
                  <td className="num px-3 py-2 text-right text-ink-2">{m.tested}</td>
                  <td className="num px-3 py-2 text-right">{m.auc === null ? "—" : m.auc.toFixed(3)}</td>
                  <td className="num px-3 py-2 text-right">{m.brier === null ? "—" : m.brier.toFixed(4)}</td>
                  <td className="num px-3 py-2 text-right text-ink-2">{m.base_brier === null ? "—" : m.base_brier.toFixed(4)}</td>
                  <td className="px-3 py-2">
                    <Badge tone={m.useful ? "up" : "neutral"}>{m.useful ? "Beats the guess" : "No edge"}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Allocation({ rows }: { rows: AllocationRow[] }) {
  const regimes = useMemo(() => Array.from(new Set(rows.map((r) => r.regime))).sort((a, b) => (a === "any" ? -1 : b === "any" ? 1 : a.localeCompare(b))), [rows]);
  const [reg, setReg] = useState("any");
  const shown = rows.filter((r) => r.regime === (regimes.includes(reg) ? reg : regimes[0])).sort((a, b) => (b.p_best ?? 0) - (a.p_best ?? 0));
  return (
    <Card>
      <CardHeader
        title="Strategy allocation"
        subtitle="A bandit (Thompson sampling) reads each strategy's record per market regime: strategies likely to lose get smaller sizes, never bigger than the risk rules allow"
        icon={<Shuffle className="size-4" />}
        right={regimes.length > 1 ? <Segmented size="sm" value={regimes.includes(reg) ? reg : regimes[0]} onChange={setReg} options={regimes.map((r) => ({ value: r, label: r === "any" ? "All markets" : r }))} /> : undefined}
      />
      {shown.length === 0 ? (
        <p className="text-sm text-ink-3">No closed trades yet: every strategy trades at its normal size.</p>
      ) : (
        <div className="table-wrap">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
              <tr>
                <th className={th}>Strategy</th>
                <th className={thR}>Trades</th>
                <th className={thR}>Average</th>
                <th className={thR} title="The record pulled toward 0R while it is short">
                  Belief
                </th>
                <th className={thR}>Chance it makes money</th>
                <th className={thR}>Chance it is the best</th>
                <th className={thR}>Size</th>
                <th className={th}>Why</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => (
                <tr key={r.strategy}>
                  <td className="px-3 py-2 text-ink">{r.strategy_name}</td>
                  <td className="num px-3 py-2 text-right text-ink-2">{r.n}</td>
                  <td className={cx("num px-3 py-2 text-right", pnlTone(r.mean_r))}>{rText(r.mean_r)}</td>
                  <td className={cx("num px-3 py-2 text-right", pnlTone(r.belief_r))}>{rText(r.belief_r)}</td>
                  <td className="num px-3 py-2 text-right">{r.p_positive === null ? "—" : pct(r.p_positive, 0)}</td>
                  <td className="num px-3 py-2 text-right">{r.p_best === null ? "—" : pct(r.p_best, 0)}</td>
                  <td className="px-3 py-2 text-right">
                    <Badge tone={r.factor >= 1 ? "up" : r.factor >= 0.75 ? "warn" : "down"}>× {r.factor.toFixed(2)}</Badge>
                  </td>
                  <td className="max-w-[320px] px-3 py-2 text-xs text-ink-2">{r.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Proposals({ items, onChanged }: { items: Proposal[]; onChanged: () => void }) {
  const { toast, confirm } = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, string>>({});
  const key = (p: Proposal) => `${p.strategy}:${JSON.stringify(p.change)}`;
  const run = async (p: Proposal, apply: boolean) => {
    if (apply && p.kind === "pause") {
      const ok = await confirm({ title: `Pause “${p.strategy_name || p.strategy}”?`, body: p.text, confirmLabel: "Pause it" });
      if (!ok) return;
    }
    setBusy(key(p) + apply);
    try {
      const r = await api.testProposal({ strategy: p.strategy, change: p.change, apply });
      const line = r.applied
        ? `Applied: ${r.why}`
        : r.better === false
          ? `Not applied: ${r.why}`
          : `Tested: ${r.why}${r.current && r.changed ? ` (now ${rText(r.current.avg_r)}, changed ${rText(r.changed.avg_r)} a trade)` : ""}`;
      setResults((x) => ({ ...x, [key(p)]: line }));
      if (r.applied) {
        toast("Applied as a new strategy version.", "ok");
        onChanged();
      }
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card>
      <CardHeader title="Proposed changes" subtitle="From the stop and target hindsight of closed trades, after each session" icon={<FlaskConical className="size-4" />} />
      {!items.length && <p className="mt-3 text-sm text-ink-2">None now. A strategy needs at least 15 closed trades before a change is proposed.</p>}
      <ul className="mt-3 space-y-3">
        {items.map((p) => (
          <li key={key(p)} className="rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-ink">{p.strategy_name || p.strategy}</span>
              <Badge tone={p.kind === "pause" ? "warn" : "accent"}>{p.kind === "pause" ? "Pause" : "Stop / target"}</Badge>
              <span className="text-xs text-ink-3">from {p.trades} trades</span>
            </div>
            <p className="mt-1 text-sm text-ink-2">{p.text}</p>
            {results[key(p)] && <Notice className="mt-2">{results[key(p)]}</Notice>}
            <div className="mt-2 flex gap-2">
              {p.kind !== "pause" && (
                <Button size="sm" busy={busy === key(p) + "false"} onClick={() => run(p, false)}>
                  Test on past bars
                </Button>
              )}
              <Button size="sm" variant="primary" busy={busy === key(p) + "true"} onClick={() => run(p, true)}>
                {p.kind === "pause" ? "Pause it" : "Apply if it helps"}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Factors({ rows }: { rows: LearnFactor[] }) {
  const [show, setShow] = useState<"all" | "losing" | "winning">("all");
  const groups = useMemo(() => {
    const m = new Map<string, LearnFactor[]>();
    for (const r of rows) {
      if (show !== "all" && r.reliable !== show) continue;
      const k = r.label;
      m.set(k, [...(m.get(k) || []), r]);
    }
    return [...m.entries()];
  }, [rows, show]);
  const max = Math.max(0.2, ...rows.map((r) => Math.abs(r.effect_r)));
  return (
    <Card pad={false}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
        <CardHeader title="What wins and what loses" subtitle="Average result of trades by each condition at entry; 'learned' pulls small samples toward the overall average" />
        <Segmented
          size="sm"
          value={show}
          onChange={setShow}
          options={[
            { value: "all", label: "All" },
            { value: "losing", label: "Reliably losing" },
            { value: "winning", label: "Reliably winning" },
          ]}
        />
      </div>
      {!groups.length && <p className="px-5 py-4 text-sm text-ink-2">Nothing is reliable yet: more trades are needed for 90% confidence.</p>}
      {!!groups.length && (
        <div className="table-wrap mt-3">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
              <tr>
                <th className={cx(th, "pl-5")}>Condition</th>
                <th className={thR}>Trades</th>
                <th className={thR}>Won</th>
                <th className={thR}>Average</th>
                <th className={thR}>Learned</th>
                <th className={th}>Effect vs average</th>
                <th className={cx(th, "pr-5")} />
              </tr>
            </thead>
            {groups.map(([label, xs]) => (
              <tbody key={label} className="divide-y divide-line border-b border-line">
                <tr>
                  <td colSpan={7} className="bg-surface px-5 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-ink-3">
                    {label}
                  </td>
                </tr>
                {xs.map((r) => (
                  <tr key={r.factor + r.value}>
                    <td className="px-3 py-1.5 pl-5 text-ink">{r.value_label || r.value}</td>
                    <td className="num px-3 py-1.5 text-right text-ink-2" title={`weight ${r.weight}`}>
                      {r.trades}
                    </td>
                    <td className="num px-3 py-1.5 text-right text-ink-2">{r.win_rate === null ? "—" : pct(r.win_rate, 0)}</td>
                    <td className={cx("num px-3 py-1.5 text-right", pnlTone(r.avg_r))}>{rText(r.avg_r)}</td>
                    <td className={cx("num px-3 py-1.5 text-right font-medium", pnlTone(r.learned_r))}>{rText(r.learned_r)}</td>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-2">
                        <CentredBar value={r.effect_r} max={max} />
                        <span className={cx("num text-xs", pnlTone(r.effect_r))}>{rText(r.effect_r)}</span>
                      </div>
                    </td>
                    <td className="px-3 py-1.5 pr-5">
                      {r.reliable && <Badge tone={r.reliable === "losing" ? "down" : "up"}>{r.reliable === "losing" ? "Avoided" : "Reliable"}</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </Card>
  );
}

function SliceTable({ title, rows, label = (v: string) => v }: { title: string; rows: LearnSlice[]; label?: (v: string) => string }) {
  if (!rows.length) return null;
  return (
    <div>
      <div className="mb-1 text-[13px] font-medium text-ink">{title}</div>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.value}>
              <td className="py-1.5 text-ink">{(label(r.value) || "").replace(/^./, (c) => c.toUpperCase())}</td>
              <td className="num py-1.5 text-right text-ink-2">{r.trades} trades</td>
              <td className="num py-1.5 text-right text-ink-2">{r.win_rate === null ? "—" : `${pct(r.win_rate, 0)} won`}</td>
              <td className={cx("num py-1.5 text-right font-medium", pnlTone(r.avg_r))}>{rText(r.avg_r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Breakdown({ d }: { d: LearningView }) {
  const b = d.breakdown;
  return (
    <Card>
      <CardHeader title="Where it works" subtitle="Results by market regime, what was traded and where the trade came from" />
      <div className="mt-3 space-y-5">
        <SliceTable title="By market regime" rows={b?.regime || []} />
        <SliceTable title="By instrument" rows={b?.instrument || []} />
        <SliceTable title="By source" rows={b?.source || []} label={(v) => SOURCES[v]?.label || v} />
      </div>
    </Card>
  );
}

function ModelTrust({ d }: { d: LearningView }) {
  const [by, setBy] = useState<"timeframe" | "regime" | "instrument">("timeframe");
  const rows =
    by === "timeframe"
      ? d.models.map((m) => ({ model: m.model, value: m.timeframe, hits: m.hits, misses: m.misses, hit_rate: m.hit_rate, weight: m.weight as number | null, muted: m.muted }))
      : (d.breakdown?.models || []).filter((m) => m.by === by).map((m) => ({ ...m, weight: null as number | null, muted: false }));
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CardHeader title="Which models to trust" subtitle="Did the price go the way each model said, over the trade's time?" />
        <Segmented
          size="sm"
          value={by}
          onChange={setBy}
          options={[
            { value: "timeframe", label: "By bars" },
            { value: "regime", label: "By regime" },
            { value: "instrument", label: "By instrument" },
          ]}
        />
      </div>
      {!rows.length ? (
        <p className="mt-3 text-sm text-ink-2">No model calls on closed trades yet. Switch on "Use the price models" in the auto trader's settings, or replay a day with the AI models.</p>
      ) : (
        <div className="table-wrap mt-3">
          <table className="w-full min-w-[460px] text-left text-sm">
            <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
              <tr>
                <th className={th}>Model</th>
                <th className={th}>{by === "timeframe" ? "Bars" : by === "regime" ? "Regime" : "Instrument"}</th>
                <th className={thR}>Right</th>
                <th className={thR}>Wrong</th>
                <th className={thR}>Hit rate</th>
                {by === "timeframe" && <th className={thR}>Weight</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((m) => (
                <tr key={m.model + m.value}>
                  <td className="px-3 py-2 text-ink">{modelName(m.model)}</td>
                  <td className="px-3 py-2 capitalize text-ink-2">{m.value}</td>
                  <td className="num px-3 py-2 text-right">{m.hits}</td>
                  <td className="num px-3 py-2 text-right">{m.misses}</td>
                  <td className={cx("num px-3 py-2 text-right font-medium", m.hit_rate > 0.55 ? "text-up" : m.hit_rate < 0.45 ? "text-down" : "")}>{pct(m.hit_rate, 0)}</td>
                  {by === "timeframe" && <td className="num px-3 py-2 text-right">{m.muted ? <Badge tone="down">muted</Badge> : `× ${m.weight}`}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
