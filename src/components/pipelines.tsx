// Model retraining pipelines (Learning page): one per model. Each run trains or refits its model on fresh market data,
// checks it on data the fit never saw next to the model in use (the champion), and only then lets the trader use it.
// Which models to trust (the learner's weights) is separate: that is model selection, this changes the models.
import { ChevronDown, RefreshCw, Workflow } from "lucide-react";
import { Fragment, useState } from "react";
import { friendlyError } from "../lib/api";
import { modelName, pct } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import { pipelinesApi } from "../lib/pipelines";
import type { Pipeline, PipelineDecision, PipelineRun, PipelinesView, SentimentLabel } from "../lib/pipelines";
import { useFeedback } from "./feedback";
import { istDateTime } from "./trading";
import { Badge, Button, Card, CardHeader, ErrorNote, Loading, Notice, Segmented, Switch, cx, inputClass } from "./ui";

type Tone = "neutral" | "accent" | "up" | "down" | "warn";

const STATE: Record<Pipeline["state"], { label: string; tone: Tone }> = {
  "never run": { label: "Not run yet", tone: "neutral" },
  running: { label: "Running", tone: "accent" },
  ok: { label: "OK", tone: "up" },
  retired: { label: "Retired", tone: "warn" },
  "no model": { label: "Nothing passed", tone: "neutral" },
  waiting: { label: "Waiting for the ML server update", tone: "warn" },
  error: { label: "Failed", tone: "down" },
};

const DECISION: Record<PipelineDecision, { label: string; tone: Tone }> = {
  promoted: { label: "New model in use", tone: "up" },
  "kept champion": { label: "Kept the one in use", tone: "neutral" },
  retired: { label: "Retired", tone: "warn" },
  "no model": { label: "Nothing passed", tone: "neutral" },
  evaluated: { label: "Evaluated", tone: "accent" },
  waiting: { label: "Waiting", tone: "warn" },
  error: { label: "Failed", tone: "down" },
};

const TRIGGER: Record<PipelineRun["trigger"], string> = { schedule: "scheduled", manual: "by hand", drift: "live drift" };

const th = "px-3 py-2 font-medium";
const n3 = (x: unknown) => (typeof x === "number" ? x.toFixed(3) : "—");
const n4 = (x: unknown) => (typeof x === "number" ? x.toFixed(4) : "—");
const pc = (x: unknown) => (typeof x === "number" ? pct(x, 1) : "—");
const obj = (x: unknown) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});

/** What the champion in use is, in a few words. */
function championText(p: Pipeline): string {
  const ch = p.champion || {};
  if (p.key === "finbert") return p.trusted === true ? "Trusted on labelled headlines" : p.trusted === false ? "Not better than a plain guess" : "Too few labels to judge";
  if (p.key === "strategy_selection")
    return p.verdict === "helps" ? "Its sizes helped" : p.verdict === "hurts" ? "Its sizes hurt" : p.verdict === "unclear" ? "No clear effect yet" : "Too few trades to judge";
  const frames = Object.keys(ch);
  if (!frames.length) return p.used_by_trader ? "None: the trader fits on each call, as before" : "None";
  if (p.key === "direction")
    return frames
      .map((tf) => {
        const m = obj(obj(ch[tf].metrics).pooled);
        return `${tf}: right ${pc(m.accuracy)} (base ${pc(m.baseline_accuracy)})`;
      })
      .join(" · ");
  if (p.key === "kronos") return `Fine-tuned (5m), forecast skill ${n3(ch["5m"]?.skill)}`;
  if (p.key === "trade_outcome") return `AUC ${n3(obj(ch.all).auc)}`;
  const since = ch.nifty?.since;
  return `Fitted ${istDateTime(typeof since === "number" ? since : null)} on the ${String(ch.nifty?.instrument || "Nifty")}`;
}

/** The numbers a run was judged on: [label, value, hint]. */
function runFacts(p: Pipeline, r: PipelineRun): [string, string, string?][] {
  const m = obj(r.metrics);
  switch (p.key) {
    case "kronos": {
      const ce = obj(m.cross_entropy);
      const fc = obj(m.forecasts);
      const tuned = obj(fc.fine_tuned);
      const pre = obj(fc.pretrained);
      return [
        ["Token error (fine-tuned)", n4(ce.fine_tuned), "cross-entropy of the held-out bars; lower is better"],
        ["Token error (pre-trained)", n4(ce.pretrained)],
        ...(ce.champion != null ? ([["Token error (champion)", n4(ce.champion)]] as [string, string][]) : []),
        ["Direction right (fine-tuned / pre-trained)", `${pc(tuned.direction_hit_rate)} / ${pc(pre.direction_hit_rate)}`],
        ["Forecast skill vs no change", `${n3(tuned.skill)} / ${n3(pre.skill)}`, "1 − error / no-change error; above 0 beats a random walk"],
        ["Training steps", `${m.steps ?? "—"} in ${m.train_seconds ?? "—"} s`],
      ];
    }
    case "hmm":
      return [
        ["Fit on unseen bars (log-likelihood a bar)", n4(m.holdout_loglik), "higher is better"],
        ["One Gaussian (to beat)", n4(m.gaussian_loglik)],
        ["Champion", n4(m.champion_loglik)],
        ["Turbulent state vs later big moves (AUC)", n3(m.turbulent_auc)],
      ];
    case "garch":
      return [
        ["Volatility error on unseen bars (QLIKE)", n4(m.holdout_qlike), "lower is better"],
        ["EWMA (to beat)", n4(m.ewma_qlike)],
        ["Champion", n4(m.champion_qlike)],
      ];
    case "isolation_forest": {
      const h = obj(m.holdout);
      const c = obj(m.champion);
      return [
        ["Unseen bars called unusual", pc(h.flag_rate), `it is set to ${pc(m.contamination)}; within 3× passes`],
        ["Champion", pc(c.flag_rate)],
        ["Uses volume", Array.isArray(m.features) && (m.features as string[]).includes("volume_z") ? "yes (futures)" : "no"],
      ];
    }
    case "finbert": {
      const h = obj(m.human);
      const mk = obj(m.market);
      const d = obj(m.direction);
      return [
        ["Headlines labelled by people", `${h.n ?? 0}: right ${pc(h.accuracy)} (commonest label ${pc(h.majority_baseline)})`],
        ["Labelled by the next session's move", `${mk.n ?? 0}: right ${pc(mk.accuracy)}`],
        ["Positive / negative calls the stock then followed", `${pc(d.same_direction)} of ${d.calls ?? 0}`],
      ];
    }
    case "trade_outcome": {
      const h = obj(m.holdout);
      return [
        ["Newest trades it did not learn from", String(h.trades ?? "—")],
        ["Error (Brier): new model / plain guess", `${n4(h.challenger_brier)} / ${n4(h.base_brier)}`, "lower is better"],
        ["Champion on trades since it was trained", h.champion_brier != null ? `${n4(h.champion_brier)} (${h.champion_rows} trades)` : "—"],
      ];
    }
    case "strategy_selection": {
      const w = obj(m.walk_forward);
      return [
        ["Days checked walk-forward", `${w.days ?? 0} (${w.trades ?? 0} trades)`],
        ["Average R: flat / with its sizes", `${w.flat_mean_r ?? "—"} / ${w.bandit_mean_r ?? "—"}`],
        ["Difference (90% interval)", Array.isArray(w.interval_90) ? `${w.difference_r} (${(w.interval_90 as number[]).join(" to ")})` : String(w.note || "—")],
      ];
    }
    default:
      return [];
  }
}

function DirectionFrames({ r }: { r: PipelineRun }) {
  const frames = Object.entries(r.frames || {});
  if (!frames.length) return null;
  return (
    <div className="table-wrap">
      <table className="w-full min-w-[640px] text-left text-[13px]">
        <thead className="border-y border-line bg-surface text-xs text-ink-2">
          <tr>
            <th className={th}>Bars</th>
            <th className={th}>Sessions tested</th>
            <th className={th} title="Share of calls that went the right way; base = always calling the commoner way">
              Right (base)
            </th>
            <th className={th} title="Log loss: lower is better; it must beat the base rate, the per-stock models and the champion">
              Error: pooled / base / per-stock / champion
            </th>
            <th className={th}>Decision</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {frames.map(([tf, f]) => {
            const m = f.metrics;
            return (
              <tr key={tf}>
                <td className="px-3 py-2 text-ink">{tf}</td>
                <td className="num px-3 py-2">
                  {f.tested ?? "—"} of {f.sessions ?? "—"} · {f.rows?.toLocaleString("en-IN") ?? "—"} calls
                </td>
                <td className="num px-3 py-2">
                  {pc(m?.pooled.accuracy)} ({pc(m?.pooled.baseline_accuracy)})
                </td>
                <td className="num px-3 py-2">
                  {n4(m?.pooled.log_loss)} / {n4(m?.pooled.base_log_loss)} / {n4(m?.per_instrument.log_loss)} / {n4(m?.champion.log_loss)}
                </td>
                <td className="px-3 py-2">
                  <Badge tone={DECISION[f.decision]?.tone || "neutral"}>{DECISION[f.decision]?.label || f.decision}</Badge>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PipelineDetail({ p }: { p: Pipeline }) {
  const last = p.runs[0];
  const drift = p.drift;
  return (
    <div className="space-y-3 bg-surface-2 px-3 py-3">
      <p className="text-[13px] text-ink-2">
        <span className="font-medium text-ink">{p.requirement}.</span> Runs every {p.every_days === 1 ? "evening" : `${p.every_days} days`} after the close
        {p.heavy ? "; by hand only outside market hours" : ""}. Next: {istDateTime(p.next_due)}.
      </p>
      {drift && Object.keys(drift.frames || {}).length > 0 && (
        <Notice tone={drift.state === "drifting" ? "warn" : "neutral"}>
          Live check ({istDateTime(drift.at)}):{" "}
          {Object.entries(drift.frames)
            .map(([tf, f]) => `${tf} right ${pc(f.live_hit_rate)} on ${f.calls} live calls vs ${pc(f.tested_accuracy)} when tested`)
            .join("; ")}
          {drift.state === "drifting" ? (drift.handled ? ". Retrained after the drift." : ". Drifting: retrained at the next run after the close.") : "."}
        </Notice>
      )}
      {!last ? (
        <p className="text-[13px] text-ink-3">No run yet.</p>
      ) : (
        <>
          {last.why && <p className="text-[13px] text-ink-2">Last run: {last.why}</p>}
          {p.key === "direction" && <DirectionFrames r={last} />}
          {runFacts(p, last).length > 0 && (
            <dl className="grid gap-x-6 gap-y-1.5 text-[13px] sm:grid-cols-2">
              {runFacts(p, last).map(([k, v, hint]) => (
                <div key={k} className="flex items-baseline justify-between gap-3 border-b border-line pb-1" title={hint}>
                  <dt className="text-ink-2">{k}</dt>
                  <dd className="num text-right text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {last.data && (last.data.symbols?.length || last.data.instrument) && (
            <p className="text-xs text-ink-3">
              Data:{" "}
              {last.data.instrument
                ? `${last.data.instrument}, ${last.data.bars} five-minute bars (${last.data.from} to ${last.data.to})`
                : `${last.data.symbols?.length} instruments`}
              {last.data.skipped?.length ? `; skipped ${last.data.skipped.map((s) => s.symbol).join(", ")}` : ""}
            </p>
          )}
        </>
      )}
      {p.runs.length > 1 && (
        <details className="text-[13px]">
          <summary className="cursor-pointer text-ink-2">Earlier runs ({p.runs.length - 1})</summary>
          <ul className="mt-2 space-y-1">
            {p.runs.slice(1).map((r) => (
              <li key={r.at} className="flex flex-wrap items-baseline gap-2">
                <span className="num text-ink-3">{istDateTime(r.at)}</span>
                <Badge tone={DECISION[r.decision]?.tone || "neutral"}>{DECISION[r.decision]?.label || r.decision}</Badge>
                <span className="text-ink-2">{r.why}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function LiveTrack({ rows }: { rows: PipelinesView["live_track"] }) {
  if (!rows.length)
    return <p className="mt-3 text-[13px] text-ink-3">No live model calls scored yet: the live paper trader's calls are scored after each close, at their own horizon.</p>;
  return (
    <div className="table-wrap mt-3">
      <table className="w-full min-w-[520px] text-left text-sm">
        <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
          <tr>
            <th className={th}>Model</th>
            <th className={th}>Bars</th>
            <th className={th}>Made by</th>
            <th className={cx(th, "text-right")}>Calls</th>
            <th className={cx(th, "text-right")}>Right</th>
            <th className={cx(th, "text-right")} title="Lower is better; 0.25 = a coin">
              Error (Brier)
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={`${r.model}-${r.timeframe}-${r.how}`}>
              <td className="px-3 py-2 text-ink">{modelName(r.model)}</td>
              <td className="px-3 py-2 text-ink-2">{r.timeframe}</td>
              <td className="px-3 py-2 text-ink-2">{r.how === "own" ? "per-stock model" : r.how}</td>
              <td className="num px-3 py-2 text-right">{r.n.toLocaleString("en-IN")}</td>
              <td className={cx("num px-3 py-2 text-right", (r.hit_rate ?? 0.5) > 0.53 ? "text-up" : (r.hit_rate ?? 0.5) < 0.47 ? "text-down" : "")}>{pc(r.hit_rate)}</td>
              <td className="num px-3 py-2 text-right">{n4(r.brier)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FinbertLabels({ onAdded }: { onAdded: () => void }) {
  const { toast } = useFeedback();
  const counts = useApi(() => pipelinesApi.labels(), []);
  const [text, setText] = useState("");
  const [label, setLabel] = useState<SentimentLabel>("positive");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    const lines = text
      .split("\n")
      .map((t) => t.trim())
      .filter(Boolean);
    if (!lines.length) return;
    setBusy(true);
    try {
      const r = await pipelinesApi.addLabels(lines.map((t) => ({ text: t, label })));
      toast(`Added ${r.added} labelled headline${r.added === 1 ? "" : "s"} (${r.human_labels} in all). FinBERT is checked against them on its next run.`, "ok");
      setText("");
      counts.refresh();
      onAdded();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };
  const c = counts.data;
  return (
    <div className="mt-4 border-t border-line pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-ink">Label headlines for FinBERT</h3>
        {c && (
          <span className="text-xs text-ink-3">
            {c.human} by people · {c.market} by the market · {c.pending} waiting for the next session
          </span>
        )}
      </div>
      <p className="mt-1 text-[13px] text-ink-2">
        FinBERT is never retrained (its licence is non-commercial); it is checked against headlines with a known sentiment. One headline a line, all with the
        sentiment chosen.
      </p>
      <textarea
        className={cx(inputClass, "mt-2 h-20 resize-y py-2")}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Q3 profit rises 40%, beats estimates"
        maxLength={20000}
        aria-label="Headlines, one a line"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Segmented
          size="sm"
          value={label}
          onChange={setLabel}
          label="Sentiment"
          options={[
            { value: "positive", label: "Positive" },
            { value: "neutral", label: "Neutral" },
            { value: "negative", label: "Negative" },
          ]}
        />
        <Button size="sm" variant="primary" busy={busy} disabled={!text.trim()} onClick={add}>
          Add labels
        </Button>
      </div>
    </div>
  );
}

export function ModelPipelines() {
  const v = useApi(() => pipelinesApi.view(), []);
  const { toast } = useFeedback();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<"pipelines" | "live">("pipelines");
  const d = v.data;
  useEvery(v.refresh, d?.running ? 10_000 : 60_000);

  const runNow = async (p: Pipeline) => {
    setBusy(`run:${p.key}`);
    try {
      await pipelinesApi.run(p.key);
      toast(`${p.name}: started. ${p.heavy ? "It takes several minutes; " : ""}the result shows here when it finishes.`, "ok");
      v.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  const setUse = async (p: Pipeline, use: boolean) => {
    setBusy(`use:${p.key}`);
    try {
      await pipelinesApi.setUse(p.key, use);
      toast(use ? `The trader uses the ${p.name} pipeline's model again when it has one.` : `The trader stopped using the ${p.name} pipeline's model: it fits on each call, as before.`, "ok");
      v.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CardHeader
          title="Model pipelines"
          subtitle="Each model is retrained on fresh market data after the close and checked on data it never saw, next to the model in use; the trader only uses one that passes"
          icon={<Workflow className="size-4" />}
        />
        <div className="flex items-center gap-2">
          <Segmented
            size="sm"
            value={tab}
            onChange={setTab}
            options={[
              { value: "pipelines", label: "Pipelines" },
              { value: "live", label: "Live calls" },
            ]}
          />
          <Button size="sm" icon={<RefreshCw className="size-3.5" />} onClick={v.refresh} aria-label="Refresh">
            Refresh
          </Button>
        </div>
      </div>
      {v.loading && !d && <Loading />}
      {v.error && <ErrorNote message={v.error} onRetry={v.reload} className="mt-3" />}
      {d && tab === "live" && <LiveTrack rows={d.live_track} />}
      {d && tab === "pipelines" && (
        <>
          {d.running && <Notice className="mt-3">Running now: {d.pipelines.find((p) => p.key === d.running)?.name || d.running}.</Notice>}
          <div className="table-wrap mt-3">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
                <tr>
                  <th className={th}>Model</th>
                  <th className={th}>State</th>
                  <th className={th}>In use</th>
                  <th className={th}>Last run</th>
                  <th className={th} title="Off = the trader ignores this pipeline's model and fits on each call, as before">
                    Trader uses it
                  </th>
                  <th className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {d.pipelines.map((p) => {
                  const st = d.running === p.key ? STATE.running : STATE[p.state] || { label: p.state, tone: "neutral" as Tone };
                  const last = p.runs[0];
                  const isOpen = open === p.key;
                  return (
                    <Fragment key={p.key}>
                      <tr className="align-top">
                        <td className="px-3 py-2">
                          <button type="button" className="flex items-start gap-1.5 text-left" onClick={() => setOpen(isOpen ? null : p.key)} aria-expanded={isOpen}>
                            <ChevronDown className={cx("mt-0.5 size-4 shrink-0 text-ink-3 transition-transform", isOpen && "rotate-180")} aria-hidden />
                            <span>
                              <span className="block font-medium text-ink">{p.name}</span>
                              <span className="block text-xs text-ink-3">{p.task}</span>
                            </span>
                          </button>
                        </td>
                        <td className="px-3 py-2">
                          <Badge tone={st.tone}>{st.label}</Badge>
                          {p.drift?.state === "drifting" && !p.drift.handled && (
                            <Badge tone="warn" className="ml-1">
                              Drifting
                            </Badge>
                          )}
                        </td>
                        <td className="max-w-[260px] px-3 py-2 text-[13px] text-ink-2">
                          {p.used_by_trader && p.use === false ? <span className="text-ink-3">Switched off · </span> : null}
                          {championText(p)}
                        </td>
                        <td className="px-3 py-2 text-[13px]">
                          {last ? (
                            <>
                              <Badge tone={DECISION[last.decision]?.tone || "neutral"}>{DECISION[last.decision]?.label || last.decision}</Badge>
                              <div className="mt-0.5 text-xs text-ink-3">
                                {istDateTime(last.at)} · {TRIGGER[last.trigger] || last.trigger} · {Math.round(last.seconds)} s
                              </div>
                            </>
                          ) : (
                            <span className="text-ink-3">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {p.used_by_trader ? (
                            <Switch on={p.use !== false} onChange={(on) => setUse(p, on)} label={`The trader uses the ${p.name} pipeline's model`} disabled={busy === `use:${p.key}`} />
                          ) : (
                            <span className="text-xs text-ink-3">{p.key === "finbert" ? "checked only" : p.key === "trade_outcome" ? "via Learning" : "via allocation"}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button size="sm" busy={busy === `run:${p.key}`} disabled={!!d.running} onClick={() => runNow(p)}>
                            Run now
                          </Button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={6} className="p-0">
                            <PipelineDetail p={p} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-3">
            {d.schedule}. Intraday data: {d.data_symbols.join(", ")}. A model that stops passing on new data is retired and the trader goes back to what it did before.
          </p>
          <FinbertLabels onAdded={v.refresh} />
        </>
      )}
    </Card>
  );
}
