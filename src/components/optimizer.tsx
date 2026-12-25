// The optimizer (Learning page): continuous optimisation from measured performance. Each evening the next strategy in use
// is tried with a small menu of changes on fresh bars; the older two thirds of the sessions choose one, the newest third
// checks it. A change that passes becomes the strategy's next version (or is proposed); its live and replayed trades are
// followed and the change is undone when they do reliably worse than the rules before.
import { ChevronDown, Play, RefreshCw, SlidersHorizontal, Undo2 } from "lucide-react";
import { Fragment, useState } from "react";
import { friendlyError } from "../lib/api";
import { pct } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import { optimizerApi } from "../lib/optimizer";
import type { Applied, Assessment, OptDecision, OptRun, OptimizerView } from "../lib/optimizer";
import { useFeedback } from "./feedback";
import { istDateTime, pnlTone, rText, rs } from "./trading";
import { Badge, Button, Card, CardHeader, ErrorNote, Loading, Notice, Segmented, Switch, cx } from "./ui";

type Tone = "neutral" | "accent" | "up" | "down" | "warn";

const DECISION: Record<OptDecision, { label: string; tone: Tone }> = {
  passed: { label: "Passed", tone: "up" },
  nothing_better: { label: "Nothing better", tone: "neutral" },
  failed_check: { label: "Did not hold up", tone: "warn" },
  too_few_sessions: { label: "Too few sessions", tone: "neutral" },
  error: { label: "Failed", tone: "down" },
};

const FOLLOW: Record<Applied["state"], { label: string; tone: Tone }> = {
  waiting: { label: "Being followed", tone: "accent" },
  kept: { label: "Kept", tone: "up" },
  "rolled back": { label: "Rolled back", tone: "down" },
  undone: { label: "Undone", tone: "neutral" },
};

const th = "px-3 py-2 font-medium";
const thR = "px-3 py-2 text-right font-medium";
const td = "px-3 py-2 align-top";
const tdR = "num whitespace-nowrap px-3 py-2 text-right align-top";

const srs = (x: number | null | undefined) => (x === null || x === undefined ? "—" : `${x > 0 ? "+" : ""}${rs(x, 0)}`);

function DayChange({ a }: { a: Assessment }) {
  const p = a.paired;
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

function PerTrade({ a }: { a: Assessment }) {
  return (
    <>
      <span className={pnlTone(a.avg_r[0])}>{rText(a.avg_r[0])}</span> → <span className={pnlTone(a.avg_r[1])}>{rText(a.avg_r[1])}</span>
      <div className="text-xs text-ink-3">
        {a.trades[0].toLocaleString("en-IN")} → {a.trades[1].toLocaleString("en-IN")} trades
      </div>
    </>
  );
}

function RunDetail({ r }: { r: OptRun }) {
  return (
    <div className="space-y-3 bg-surface-2/40 px-4 py-3 text-sm">
      <div className="text-ink-2">
        {r.why}
        {r.proposed && (
          <div className="mt-1">
            <span className="text-warn">{r.proposed}.</span>{" "}
            <span className="text-xs text-ink-3">
              A change is applied on its own only when auto-apply is on, real orders are off and no paper run of a trader using the strategy is going on (a
              run's result must come from one set of rules). Apply it by hand when you are ready.
            </span>
          </div>
        )}
      </div>
      {r.choose_period && r.check_period && (
        <div className="text-xs text-ink-3">
          Chose on {r.choose_period[0]} to {r.choose_period[1]} ({(r.sessions || 0) - (r.check_sessions || 0)} sessions), checked on {r.check_period[0]} to{" "}
          {r.check_period[1]} ({r.check_sessions} sessions) · {r.symbols} stocks · {r.days} days of bars{r.seconds ? ` · ${Math.round(r.seconds)} s` : ""}
          {r.base && (
            <>
              {" "}
              · the rules in use: {rText(r.base.choose.avg_r)} a trade while choosing, {rText(r.base.check.avg_r)} on the newest sessions
            </>
          )}
        </div>
      )}
      {r.candidates && r.candidates.length > 0 && (
        <div className="table-wrap">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
              <tr>
                <th className={th}>Change (on the older sessions)</th>
                <th className={thR}>Change a day</th>
                <th className={thR}>A trade, before → after</th>
                <th className={th}>Why</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {r.candidates.map((c) => (
                <tr key={c.key} className={cx(c.key === r.chosen && "bg-accent-soft/40")}>
                  <td className={td}>
                    <span className="text-ink">{c.label}</span>
                    {c.key === r.chosen && (
                      <Badge tone="accent" className="ml-2">
                        Chosen
                      </Badge>
                    )}
                  </td>
                  <td className={tdR}>
                    <DayChange a={c.choose} />
                  </td>
                  <td className={tdR}>
                    <PerTrade a={c.choose} />
                  </td>
                  <td className={cx(td, "max-w-[320px] text-xs text-ink-2")}>{c.choose.ok ? "better days and better trades" : c.choose.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {r.check && (
        <div className="text-sm">
          <span className="font-medium text-ink">On the newest sessions (which chose nothing): </span>
          <span className="text-ink-2">{r.check.why}</span>
        </div>
      )}
      {r.problems && r.problems.length > 0 && <div className="text-xs text-ink-3">Data problems: {r.problems.join("; ")}</div>}
    </div>
  );
}

export function Optimizer() {
  const v = useApi(() => optimizerApi.view(), []);
  const { toast, confirm } = useFeedback();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const d = v.data;
  const running = d?.status.state === "running";
  useEvery(v.refresh, running ? 5_000 : 120_000);

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      toast(ok, "ok");
      v.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  const save = (body: { auto_apply?: boolean; every_days?: number; days?: number }) => act("settings", () => optimizerApi.settings(body), "Optimizer settings saved.");
  const runNow = (sid: string, name: string) =>
    act(`run:${sid}`, () => optimizerApi.run(sid), `${name}: the optimizer started. It backtests the strategy about ten times; the result shows here when it finishes.`);
  const apply = async (sid: string, name: string, label: string) => {
    const yes = await confirm({ title: `Apply this change to ${name}?`, body: `${label}. It becomes the strategy's next version; its live trades are followed and it is undone if they do worse.`, confirmLabel: "Apply" });
    if (yes) await act(`apply:${sid}`, () => optimizerApi.apply(sid), `${name}: change applied as its next version.`);
  };
  const undo = async (sid: string, name: string, a: Applied) => {
    const yes = await confirm({ title: `Undo the optimizer's change to ${name}?`, body: `The rules of v${a.from} come back as the strategy's next version.`, confirmLabel: "Undo", danger: true });
    if (yes) await act(`undo:${sid}`, () => optimizerApi.undo(sid), `${name}: the rules of v${a.from} are back.`);
  };

  const rows = (dd: OptimizerView) => {
    const rec = new Map(dd.strategies.map((s) => [s.strategy, s]));
    const ids = [...new Set([...dd.in_use, ...dd.strategies.map((s) => s.strategy)])];
    return ids.map((sid) => ({ sid, name: dd.names[sid] || sid, version: dd.versions[sid], inUse: dd.in_use.includes(sid), rec: rec.get(sid) }));
  };

  return (
    <Card>
      <CardHeader
        title="Optimizer"
        subtitle="Each evening one strategy in use is tried with a small menu of changes on fresh bars: the older two thirds of the sessions choose one, the newest third checks it. A change that passes becomes the strategy's next version, and it is undone if its live trades do worse"
        icon={<SlidersHorizontal className="size-4" />}
        right={
          <Button size="sm" icon={<RefreshCw className="size-3.5" />} onClick={v.refresh} aria-label="Refresh">
            Refresh
          </Button>
        }
      />
      {v.loading && !d && <Loading />}
      {v.error && <ErrorNote message={v.error} onRetry={v.reload} className="mt-3" />}
      {d && (
        <>
          <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <label className="flex items-center gap-2 text-ink-2">
              <Switch
                on={d.settings.auto_apply && d.settings.paper_only && !d.settings.single_strategy}
                disabled={!d.settings.paper_only || !!d.settings.single_strategy || d.settings.auto_apply_allowed === false || busy === "settings"}
                onChange={(on) => save({ auto_apply: on })}
                label="Apply changes that pass automatically"
              />
              Apply changes that pass automatically
            </label>
            <span className="flex items-center gap-2 text-ink-2">
              Each strategy every
              <Segmented size="sm" label="Days between runs" value={d.settings.every_days} onChange={(x) => save({ every_days: x })} options={[7, 14].map((x) => ({ value: x, label: `${x} days` }))} />
            </span>
            <span className="flex items-center gap-2 text-ink-2">
              Bars
              <Segmented size="sm" label="Days of bars" value={d.settings.days} onChange={(x) => save({ days: x })} options={[120, 250].map((x) => ({ value: x, label: `${x} days` }))} />
            </span>
          </div>
          {d.settings.auto_apply_allowed === false && !d.settings.single_strategy && (
            <Notice tone="accent" className="mt-3">
              Automatic apply is off on this server (OPTIMIZER_AUTO_APPLY is not set): a change that passes is only proposed. Paper-test it, then apply it by hand.
            </Notice>
          )}
          {d.settings.single_strategy ? (
            <Notice tone="accent" className="mt-3">
              Single-strategy mode: the strategy is never changed by itself. A change that passes is only proposed; paper-test it, then apply it by hand.
            </Notice>
          ) : !d.settings.paper_only && (
            <Notice tone="warn" className="mt-3">
              Real orders are switched on for this server, so changes that pass are only proposed: apply them by hand.
            </Notice>
          )}
          {d.status.state === "running" && (
            <Notice tone="accent" className="mt-3">
              Optimizing {d.status.name}: {d.status.step} ({pct(d.status.progress, 0)}).
            </Notice>
          )}
          {d.status.state === "failed" && (
            <Notice tone="down" className="mt-3">
              The last run stopped: {d.status.error}. It tries again at the next scheduled run; you can also run it by hand after the close.
            </Notice>
          )}
          <div className="mt-2 text-xs text-ink-3">The menu: {d.menu.join("; ")}.</div>
          {rows(d).length === 0 ? (
            <Notice className="mt-3">No trader is running, so no strategy is in use. Start a trader, or run the optimizer on a strategy by hand from here once it has run.</Notice>
          ) : (
            <div className="table-wrap mt-3">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
                  <tr>
                    <th className={th}>Strategy</th>
                    <th className={th}>Last run</th>
                    <th className={th}>Result</th>
                    <th className={thR} title="On the newest sessions, which chose nothing: the change a day after charges, 90% range">
                      Checked: a day
                    </th>
                    <th className={thR}>Checked: a trade</th>
                    <th className={th}>Live after the change</th>
                    <th className={th}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows(d).map(({ sid, name, version, inUse, rec }) => {
                    const last = rec?.last || null;
                    const a = rec?.applied?.[0];
                    const dec = last ? DECISION[last.decision] || { label: last.decision, tone: "neutral" as Tone } : null;
                    const canApply = !!last && last.decision === "passed" && !last.applied;
                    const canUndo = !!a && (a.state === "waiting" || a.state === "kept") && version === a.to;
                    return (
                      <Fragment key={sid}>
                        <tr>
                          <td className={td}>
                            <button type="button" className="flex items-start gap-1.5 text-left" onClick={() => setOpen(open === sid ? null : sid)} disabled={!last} aria-expanded={open === sid}>
                              {last && <ChevronDown className={cx("mt-0.5 size-3.5 shrink-0 text-ink-3 transition-transform", open === sid && "rotate-180")} />}
                              <span>
                                <span className="font-medium text-ink">{name}</span>
                                <span className="ml-1 text-xs text-ink-3">{version ? `v${version}` : ""}</span>
                                {!inUse && <div className="text-xs text-ink-3">not used by a running trader</div>}
                              </span>
                            </button>
                          </td>
                          <td className={cx(td, "text-ink-2")}>
                            {last ? (
                              <>
                                <span className="num">{istDateTime(last.at)}</span>
                                <div className="text-xs text-ink-3">{last.trigger === "schedule" ? "scheduled" : "by hand"}</div>
                              </>
                            ) : (
                              "Not run yet"
                            )}
                          </td>
                          <td className={cx(td, "max-w-[260px]")}>
                            {dec && <Badge tone={dec.tone}>{dec.label}</Badge>}
                            {last?.chosen_label && <div className="mt-1 text-xs text-ink-2">{last.chosen_label}</div>}
                            {last?.applied && <div className="text-xs text-up">applied: v{last.applied.from} → v{last.applied.to}</div>}
                            {last?.proposed && <div className="text-xs text-warn">{last.proposed}</div>}
                          </td>
                          <td className={tdR}>{last?.check ? <DayChange a={last.check} /> : "—"}</td>
                          <td className={tdR}>{last?.check ? <PerTrade a={last.check} /> : "—"}</td>
                          <td className={cx(td, "max-w-[260px]")}>
                            {a ? (
                              <>
                                <Badge tone={FOLLOW[a.state].tone}>{FOLLOW[a.state].label}</Badge>
                                <div className="mt-1 text-xs text-ink-2">
                                  {a.label} (v{a.from} → v{a.to})
                                </div>
                                <div className="text-xs text-ink-3">
                                  {a.state === "waiting" ? `${a.live?.trades ?? 0} of ${d.rules.min_live} live trades` : a.why}
                                </div>
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className={cx(td, "whitespace-nowrap text-right")}>
                            <div className="flex justify-end gap-1.5">
                              {canApply && (
                                <Button size="sm" variant="primary" busy={busy === `apply:${sid}`} onClick={() => apply(sid, name, last?.chosen_label || "the change")}>
                                  Apply
                                </Button>
                              )}
                              {canUndo && a && (
                                <Button size="sm" variant="danger" icon={<Undo2 className="size-3.5" />} busy={busy === `undo:${sid}`} onClick={() => undo(sid, name, a)}>
                                  Undo
                                </Button>
                              )}
                              <Button size="sm" icon={<Play className="size-3.5" />} busy={busy === `run:${sid}`} disabled={running} onClick={() => runNow(sid, name)}>
                                Run now
                              </Button>
                            </div>
                          </td>
                        </tr>
                        {open === sid && last && (
                          <tr>
                            <td colSpan={7} className="p-0">
                              <RunDetail r={last} />
                              {(rec?.runs.length || 0) > 0 && (
                                <div className="px-4 pb-3 text-xs text-ink-2">
                                  Earlier runs:{" "}
                                  {rec!.runs.map((x, i) => (
                                    <span key={i} className="mr-3">
                                      {x.at ? istDateTime(x.at) : ""} {DECISION[x.decision as OptDecision]?.label || x.decision}
                                      {x.chosen_label ? ` (${x.chosen_label})` : ""}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
