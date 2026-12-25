// AI-enhanced against traditional (Learning page). Every intraday strategy is backtested on the same bars as plain rules
// (its own stop, target and time), then each AI layer is added in turn: the trade plan, the learner and bandit (walked
// day by day on earlier days only), the trade-outcome model (re-trained on earlier sessions). Each layer is judged
// against the arm before it, day by day, and a layer that only skips or sizes trades also against random skips of as
// many trades: one that only trades less saves charges and is said to. The live record answers what the past cannot.
import { Play, RefreshCw, Scale } from "lucide-react";
import { useState } from "react";
import { friendlyError } from "../lib/api";
import { pct } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import { versusApi } from "../lib/versus";
import type { ArmScore, LiveCheck, Paired, VersusArm, VersusLayer, VersusResult, VersusVerdict, VersusView } from "../lib/versus";
import { useFeedback } from "./feedback";
import { istDateTime, pnlTone, rText, rs } from "./trading";
import { Badge, Button, Card, CardHeader, ErrorNote, Loading, Notice, Segmented, cx } from "./ui";

type Tone = "neutral" | "accent" | "up" | "down" | "warn";

const VERDICT: Record<VersusVerdict, { label: string; tone: Tone }> = {
  helps: { label: "Helps", tone: "up" },
  hurts: { label: "Hurts", tone: "down" },
  unclear: { label: "No clear effect", tone: "neutral" },
  fewer_trades: { label: "Only trades less", tone: "warn" },
  too_early: { label: "Too early", tone: "neutral" },
};

const LIVE_VERDICT: Record<LiveCheck["verdict"], { label: string; tone: Tone; title: string }> = {
  saves: { label: "Saves money", tone: "up", title: "The signals it refused did worse than the trades taken" },
  costs: { label: "Costs money", tone: "down", title: "The signals it refused did better than the trades taken" },
  unclear: { label: "No clear effect", tone: "neutral", title: "The refused signals and the trades taken did about the same" },
  too_early: { label: "Too few yet", tone: "neutral", title: "Too few refused signals or trades to judge" },
};

const ARM_SHORT: Record<VersusArm, string> = {
  traditional: "Traditional",
  plan: "+ Trade plan",
  learning: "+ Learner and bandit",
  meta: "+ Trade-outcome model",
  models: "+ Direction models",
};

const DAYS = [60, 120, 250] as const;

const th = "px-3 py-2 font-medium";
const thR = "px-3 py-2 text-right font-medium";
const td = "px-3 py-2";
const tdR = "num whitespace-nowrap px-3 py-2 text-right";

/** ₹ with its sign: +₹1,200 / −₹300. */
const srs = (x: number | null | undefined) => (x === null || x === undefined ? "—" : `${x > 0 ? "+" : ""}${rs(x, 0)}`);

function Verdict({ v, title }: { v: VersusVerdict; title?: string }) {
  const s = VERDICT[v] || { label: v, tone: "neutral" as Tone };
  return (
    <Badge tone={s.tone} title={title}>
      {s.label}
    </Badge>
  );
}

function RRange({ avg, ci }: { avg: number | null; ci: [number | null, number | null] }) {
  return (
    <>
      <span className={pnlTone(avg)}>{rText(avg)}</span>
      {ci[0] !== null && ci[1] !== null && (
        <div className="text-xs text-ink-3">
          {rText(ci[0])} to {rText(ci[1])}
        </div>
      )}
    </>
  );
}

function DayChange({ p }: { p: Paired }) {
  if (p.mean_day === null) return <>—</>;
  return (
    <>
      <span className={pnlTone(p.mean_day)}>{srs(p.mean_day)}</span>
      <div className="text-xs text-ink-3">
        {srs(p.ci90[0])} to {srs(p.ci90[1])}
      </div>
    </>
  );
}

function ArmsTable({ d }: { d: VersusResult }) {
  const arms = (Object.keys(ARM_SHORT) as VersusArm[]).filter((a) => d.arms[a]);
  return (
    <div className="table-wrap">
      <table className="w-full min-w-[900px] text-left text-sm">
        <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
          <tr>
            <th className={th}>Arm</th>
            <th className={thR}>Trades</th>
            <th className={thR}>Net after charges</th>
            <th className={thR} title="On ₹10 lakh for each strategy (every strategy is backtested on its own capital)">
              Return
            </th>
            <th className={thR} title="Per unit of risk taken; a half-size trade counts half. The 90% range in brackets">
              Average a trade
            </th>
            <th className={thR}>Won</th>
            <th className={thR}>Profit factor</th>
            <th className={thR}>Deepest drawdown</th>
            <th className={thR} title="Daily results, annualised (√250)">
              Sharpe
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {arms.map((a) => {
            const s = d.arms[a] as ArmScore & { label: string };
            return (
              <tr key={a}>
                <td className={td} title={s.label}>
                  <div className="font-medium text-ink">{ARM_SHORT[a]}</div>
                  <div className="text-xs text-ink-3">{s.label.replace(/^\+ /, "").replace(/^Traditional: /, "")}</div>
                </td>
                <td className={tdR}>
                  {s.trades.toLocaleString("en-IN")}
                  {s.skipped > 0 && <div className="text-xs text-ink-3">{s.skipped.toLocaleString("en-IN")} skipped</div>}
                </td>
                <td className={cx(tdR, pnlTone(s.net))}>{srs(s.net)}</td>
                <td className={cx(tdR, pnlTone(s.return_pct))}>{s.return_pct > 0 ? "+" : ""}{s.return_pct.toFixed(2)}%</td>
                <td className={tdR}>
                  <RRange avg={s.avg_r} ci={s.ci90} />
                </td>
                <td className={tdR}>{s.win_rate === null ? "—" : pct(s.win_rate, 0)}</td>
                <td className={tdR}>{s.profit_factor === null ? "—" : s.profit_factor.toFixed(2)}</td>
                <td className={tdR}>
                  {rs(s.max_drawdown, 0)}
                  {s.max_drawdown_pct !== undefined && <div className="text-xs text-ink-3">{s.max_drawdown_pct.toFixed(2)}%</div>}
                </td>
                <td className={tdR}>{s.sharpe === null ? "—" : s.sharpe.toFixed(2)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function LayersTable({ layers }: { layers: VersusLayer[] }) {
  return (
    <div className="table-wrap">
      <table className="w-full min-w-[960px] text-left text-sm">
        <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
          <tr>
            <th className={th}>Layer</th>
            <th className={th}>Against</th>
            <th className={thR} title="The average change in a day's result after charges, with its 90% range (days resampled)">
              Change a day
            </th>
            <th className={thR}>Days better / worse</th>
            <th className={thR} title="Random skips of as many trades each day (same sizes): the share of draws that did at least as well. Low is good">
              Random skips did as well
            </th>
            <th className={thR} title="Average R after charges of the trades the layer skipped, and of those it kept">
              Skipped / kept
            </th>
            <th className={th}>Verdict</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {layers.map((l) => (
            <tr key={`${l.layer}-${l.against}`}>
              <td className={td}>
                <div className="font-medium text-ink">{ARM_SHORT[l.layer]}</div>
                <div className="text-xs text-ink-3">
                  {rText(l.avg_r[0])} → {rText(l.avg_r[1])} a trade
                </div>
              </td>
              <td className={cx(td, "text-ink-2")}>{ARM_SHORT[l.against].replace(/^\+ /, "")}</td>
              <td className={tdR}>
                <DayChange p={l.paired} />
              </td>
              <td className={tdR}>
                {l.paired.days_better ?? "—"} / {l.paired.days_worse ?? "—"}
                <div className="text-xs text-ink-3">of {l.paired.days}</div>
              </td>
              <td className={tdR}>{l.placebo?.share_at_least_as_good == null ? "—" : pct(l.placebo.share_at_least_as_good, 0)}</td>
              <td className={tdR}>
                {l.filter ? (
                  <>
                    <span className={pnlTone(l.filter.skipped_avg_r)}>{rText(l.filter.skipped_avg_r)}</span>
                    {" / "}
                    <span className={pnlTone(l.filter.kept_avg_r)}>{rText(l.filter.kept_avg_r)}</span>
                    <div className="text-xs text-ink-3">
                      {l.filter.skipped.toLocaleString("en-IN")} skipped{l.filter.resized ? `, ${l.filter.resized.toLocaleString("en-IN")} smaller` : ""}
                    </div>
                  </>
                ) : (
                  "—"
                )}
              </td>
              <td className={cx(td, "max-w-[320px]")}>
                <Verdict v={l.verdict} />
                <div className="mt-1 text-xs text-ink-2">{l.why}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ByStrategy({ d }: { d: VersusResult }) {
  const top = d.overall.arm;
  return (
    <div className="table-wrap mt-2">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
          <tr>
            <th className={th}>Strategy</th>
            <th className={thR}>Traditional</th>
            <th className={thR}>+ Trade plan</th>
            <th className={thR}>{ARM_SHORT[top]}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {d.by_strategy.map((s) => (
            <tr key={s.strategy}>
              <td className={td}>
                <span className="font-medium text-ink">{s.name}</span> <span className="text-xs text-ink-3">{s.timeframe}</span>
              </td>
              {(["traditional", "plan", top] as VersusArm[]).map((a) => {
                const x = s[a];
                return (
                  <td key={a} className={tdR}>
                    {x ? (
                      <>
                        <span className={pnlTone(x.net)}>{srs(x.net)}</span>
                        <div className="text-xs text-ink-3">
                          {x.trades} trades · {rText(x.avg_r)}
                        </div>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Result({ d }: { d: VersusResult }) {
  const o = d.overall;
  const reasons = Object.entries(d.skip_reasons || {});
  const useful = d.meta_trainings.filter((m) => m.useful).length;
  return (
    <div className="mt-3 space-y-4">
      <Notice tone={o.still_loses ? "warn" : VERDICT[o.verdict]?.tone || "neutral"}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-ink">
            AI-enhanced ({ARM_SHORT[o.arm].replace(/^\+ /, "with ").toLowerCase()}) against traditional:
          </span>
          <Verdict v={o.verdict} />
          {o.still_loses && <Badge tone="down">Still loses money</Badge>}
        </div>
        <div className="mt-1 text-ink-2">{o.why}.</div>
        <div className="mt-1 text-xs text-ink-3">
          {d.strategies} strategies · {d.sessions} sessions{d.period ? ` (${d.period[0]} to ${d.period[1]})` : ""} · after charges · checked{" "}
          {istDateTime(d.at)} in {Math.round(d.seconds / 60)} min
        </div>
      </Notice>

      <div>
        <h3 className="mb-2 text-sm font-semibold text-ink">Each arm on the same bars</h3>
        <ArmsTable d={d} />
      </div>

      <div>
        <h3 className="mb-1 text-sm font-semibold text-ink">What each layer adds</h3>
        <p className="mb-2 text-xs text-ink-2">
          Each layer against the arm before it, day by day. A layer that only skips or shrinks trades must also beat random skips of as many trades:
          if it does not, it only saves charges by trading less.
        </p>
        <LayersTable layers={d.layers} />
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-ink-2">By strategy ({d.by_strategy.length})</summary>
        <ByStrategy d={d} />
      </details>

      {(reasons.length > 0 || d.meta_trainings.length > 0) && (
        <details className="text-sm">
          <summary className="cursor-pointer text-ink-2">Why trades were skipped, and the trade-outcome model's trainings</summary>
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            {reasons.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-medium text-ink-2">The learner skipped</div>
                <ul className="space-y-0.5 text-ink-2">
                  {reasons.map(([why, n]) => (
                    <li key={why}>
                      <span className="num text-ink">{n.toLocaleString("en-IN")}</span> {why}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {d.meta_trainings.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-medium text-ink-2">
                  Trade-outcome model: useful in {useful} of {d.meta_trainings.length} trainings (used only then)
                </div>
                <ul className="space-y-0.5 text-ink-2">
                  {d.meta_trainings.map((m) => (
                    <li key={m.from}>
                      from {m.from}: {m.trades.toLocaleString("en-IN")} earlier trades,{" "}
                      <span className={m.useful ? "text-up" : ""}>{m.useful ? "useful" : m.state || "not useful"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </details>
      )}

      <div className="text-xs text-ink-3">
        <span className="font-medium text-ink-2">Not in this test: </span>
        {d.left_out.join("; ")}.
      </div>
      {d.problems.length > 0 && (
        <details className="text-xs text-ink-3">
          <summary className="cursor-pointer">Data problems ({d.problems.length})</summary>
          <ul className="mt-1 list-disc pl-5">
            {d.problems.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function LiveRecord({ live }: { live: VersusView["live"] }) {
  if (!live.checks.length)
    return (
      <Notice className="mt-3">
        Nothing yet. Every signal a check refuses is followed to its outcome at its own stop, target and time; the record fills as the live and
        replayed traders run.
      </Notice>
    );
  return (
    <div className="mt-3">
      <p className="mb-2 text-sm text-ink-2">
        Every signal the live and replayed traders refused, followed to its outcome, by the check that refused it, against the{" "}
        <span className="num text-ink">{live.taken.toLocaleString("en-IN")}</span> trades they took (average <span className={pnlTone(live.taken_avg_r)}>{rText(live.taken_avg_r)}</span>
        {live.taken_ci90[0] !== null && live.taken_ci90[1] !== null ? `, 90% range ${rText(live.taken_ci90[0])} to ${rText(live.taken_ci90[1])}` : ""}). A check saves money when what it refused did worse than what was taken. Judged after {live.min} refusals.
      </p>
      <div className="table-wrap">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
            <tr>
              <th className={th}>Check</th>
              <th className={thR}>Signals refused</th>
              <th className={thR}>Their average</th>
              <th className={thR}>Would have lost</th>
              <th className={thR} title="Average R of the trades taken minus that of the refused signals, 90% range">
                Taken minus refused
              </th>
              <th className={th}>Verdict</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {live.checks.map((c) => {
              const v = LIVE_VERDICT[c.verdict];
              return (
                <tr key={c.stage}>
                  <td className={td}>
                    <span className="text-ink">{c.label.charAt(0).toUpperCase() + c.label.slice(1)}</span>
                    {c.ai && (
                      <Badge tone="accent" className="ml-2">
                        AI
                      </Badge>
                    )}
                  </td>
                  <td className={tdR}>{c.refused.toLocaleString("en-IN")}</td>
                  <td className={tdR}>
                    <RRange avg={c.avg_r} ci={c.ci90} />
                  </td>
                  <td className={tdR}>{pct(c.share_losing, 0)}</td>
                  <td className={tdR}>{c.taken_minus_refused ? `${rText(c.taken_minus_refused[0])} to ${rText(c.taken_minus_refused[1])}` : "—"}</td>
                  <td className={td}>
                    <Badge tone={v.tone} title={v.title}>
                      {v.label}
                    </Badge>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AiVsTraditional() {
  const v = useApi(() => versusApi.view(), []);
  const { toast, confirm } = useFeedback();
  const [tab, setTab] = useState<"past" | "live">("past");
  const [days, setDays] = useState<(typeof DAYS)[number]>(120);
  const [busy, setBusy] = useState(false);
  const d = v.data;
  const st = d?.status;
  const running = st?.state === "running";
  useEvery(v.refresh, running ? 5_000 : 120_000);

  const start = async () => {
    const ok = await confirm({
      title: "Compare AI-enhanced against traditional?",
      body: `Every intraday strategy is backtested twice on ${days} days of bars (plain rules, then with the trade plan), then the learner and the trade-outcome model are walked over them day by day. It takes several minutes and runs only outside market hours.`,
      confirmLabel: "Run the comparison",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await versusApi.start({ days });
      toast("The comparison started. The result shows here when it finishes.", "ok");
      v.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CardHeader
          title="AI-enhanced against traditional"
          subtitle="The same strategies on the same bars, as plain rules and with each AI layer added in turn, after charges. A layer counts only if it beats the arm before it and random skips of as many trades"
          icon={<Scale className="size-4" />}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            size="sm"
            value={tab}
            onChange={setTab}
            label="View"
            options={[
              { value: "past", label: "Past bars" },
              { value: "live", label: "Live record" },
            ]}
          />
          <Button size="sm" icon={<RefreshCw className="size-3.5" />} onClick={v.refresh} aria-label="Refresh">
            Refresh
          </Button>
        </div>
      </div>
      {v.loading && !d && <Loading />}
      {v.error && <ErrorNote message={v.error} onRetry={v.reload} className="mt-3" />}
      {d && tab === "live" && <LiveRecord live={d.live} />}
      {d && tab === "past" && (
        <>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-2">Bars</span>
            <Segmented
              size="sm"
              value={days}
              onChange={setDays}
              label="Days of bars"
              options={DAYS.map((x) => ({ value: x, label: `${x} days` }))}
            />
            <Button size="sm" variant="primary" icon={<Play className="size-3.5" />} busy={busy} disabled={running} onClick={start}>
              {d.last ? "Run again" : "Run the comparison"}
            </Button>
          </div>
          {st?.state === "running" && (
            <Notice tone="accent" className="mt-3">
              Running: {st.step} ({pct(st.progress, 0)}). {st.strategies} strategies on {st.days} days of bars.
              {st.skipped.length > 0 && <div className="mt-1 text-xs text-ink-2">Left out: {st.skipped.join("; ")}</div>}
            </Notice>
          )}
          {st?.state === "failed" && (
            <Notice tone="down" className="mt-3">
              The last comparison stopped: {st.error}. Try again outside market hours; if it stops again, run it with fewer days of bars.
            </Notice>
          )}
          {!d.last && !running && (
            <Notice className="mt-3">
              Not run yet. It backtests every intraday strategy as plain rules and with the trade plan, then walks the learner and the trade-outcome
              model over the trades day by day, each using only the days before. It runs outside market hours (after 15:45 or before 08:45 IST).
            </Notice>
          )}
          {d.last && <Result d={d.last} />}
          {d.runs.length > 1 && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-ink-2">Earlier runs ({d.runs.length - 1})</summary>
              <ul className="mt-2 space-y-1">
                {d.runs
                  .slice(0, -1)
                  .reverse()
                  .map((r) => (
                    <li key={r.at} className="flex flex-wrap items-center gap-2 text-ink-2">
                      <span className="num">{istDateTime(r.at)}</span>
                      <span>
                        {r.strategies} strategies, {r.sessions} sessions
                      </span>
                      <Verdict v={r.overall.verdict} title={r.overall.why} />
                      {r.layers.map((l) => (
                        <span key={l.layer} className="text-xs">
                          {ARM_SHORT[l.layer].replace(/^\+ /, "")}: {VERDICT[l.verdict]?.label || l.verdict}
                        </span>
                      ))}
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </>
      )}
    </Card>
  );
}
