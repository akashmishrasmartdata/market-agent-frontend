// A trader's "Paper run" tab (Backend app/trading/paperrun.py): extended live paper trading with its length and pass
// marks fixed before any result, each session watched minute by minute, a replay check of every session, and the
// scorecard (clean trades apart from those a data gap touched). Paper only: nothing here places an order.

import { CircleCheck, CircleSlash, Flag, OctagonAlert, PlayCircle } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import { friendlyError } from "../lib/api";
import { pct } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import { paperRunApi } from "../lib/paperrun";
import type { HealthSpan, Outcome, PaperRun, RunSession, RunSettings, RunVerdict, Scorecard, SessionHealth } from "../lib/paperrun";
import { useFeedback } from "./feedback";
import { istDateTime, pnlTone, rText, rs } from "./trading";
import { Badge, Button, Empty, ErrorNote, Field, Loading, Notice, Stat, cx, inputClass } from "./ui";

const VERDICT: Record<RunVerdict, { label: string; tone: "neutral" | "up" | "down" | "warn" }> = {
  too_early: { label: "Too early to tell", tone: "neutral" },
  no_edge_yet: { label: "No edge shown yet", tone: "warn" },
  edge: { label: "Profitable so far", tone: "up" },
  losing: { label: "Losing", tone: "down" },
  pass: { label: "Passed", tone: "up" },
  fail: { label: "Did not pass", tone: "down" },
  inconclusive: { label: "Not enough trades", tone: "warn" },
};

const STATUS_LABEL: Record<PaperRun["status"], string> = { running: "Running", done: "Finished", ended: "Ended early" };

const KIND_LABEL: Record<HealthSpan["kind"], string> = { data: "no quotes", stuck: "trader stuck", down: "not watched" };

// One letter a minute -> colour and words. Status colours, each with its label in the legend and the tooltips.
const MINUTE: Record<string, { cls: string; label: string }> = {
  o: { cls: "bg-up", label: "watched, prices read" },
  d: { cls: "bg-warn", label: "no quotes (a data gap)" },
  s: { cls: "bg-down", label: "trader stuck or failing" },
  "-": { cls: "bg-surface-3", label: "not watched (backend or trader not running)" },
};

const range90 = (o: Outcome) => (o.ci90[0] === null || o.ci90[1] === null ? null : `90%: ${rText(o.ci90[0])} to ${rText(o.ci90[1])}`);

function clockAfter(open: string, minutes: number): string {
  const [h, m] = open.split(":").map(Number);
  const t = h * 60 + m + minutes;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

export function PaperRunTab({ id, running }: { id: string; running: boolean }) {
  const v = useApi(() => paperRunApi.view(id), [id]);
  useEvery(v.reload, 60_000, running);
  if (v.loading && !v.data) return <Loading />;
  if (v.error) return <ErrorNote message={v.error} className="mx-5 mb-5" onRetry={v.reload} />;
  const d = v.data;
  if (!d) return null;
  return (
    <div className="space-y-5 px-5 pb-5">
      {d.storage_warning && <Notice tone="down">{d.storage_warning}</Notice>}
      {d.run ? <RunView id={id} sc={d} running={running} onChange={v.setData} /> : <StartRun id={id} running={running} onStarted={v.setData} />}
      {!!d.past.length && <PastRuns runs={d.past} />}
    </div>
  );
}

// --- starting a run ----------------------------------------------------------------------------------------------------

function StartRun({ id, running, onStarted }: { id: string; running: boolean; onStarted: (s: Scorecard) => void }) {
  const { toast } = useFeedback();
  const [s, setS] = useState<RunSettings>({ sessions: 20, min_trades: 100, min_uptime_pct: 95, note: "" });
  const [busy, setBusy] = useState(false);
  const num = (k: keyof RunSettings) => (e: ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: Number(e.target.value) });
  const bad = s.sessions < 5 || s.sessions > 250 || s.min_trades < 10 || s.min_trades > 5000 || s.min_uptime_pct < 50 || s.min_uptime_pct > 100;

  const start = async () => {
    setBusy(true);
    try {
      const sc = await paperRunApi.start(id, s);
      onStarted(sc);
      toast(`Paper run started: it counts the sessions from ${sc.run?.first_day ?? "the next open"}.`, "ok");
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-line">
      <div className="border-b border-line px-4 py-3">
        <div className="font-semibold text-ink">Run it for real: an extended paper run</div>
        <p className="mt-1 max-w-3xl text-sm text-ink-2">
          Unit tests and backtests do not show whether this trader earns after charges in the live market. A paper run fixes its length and its pass marks now, before
          any result, then watches every session minute by minute: whether prices could be read, whether the trader kept stepping, and what each trade made. Each session
          is also replayed the next day and matched with what live did. It counts the sessions that open after you start it.
        </p>
      </div>
      <div className="grid gap-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Sessions" hint="5 to 250. Four weeks is 20.">
          <input type="number" min={5} max={250} className={inputClass} value={s.sessions} onChange={num("sessions")} />
        </Field>
        <Field label="Trades needed for a verdict" hint="10 to 5000. About 270 tell a 0.1R edge from zero.">
          <input type="number" min={10} max={5000} className={inputClass} value={s.min_trades} onChange={num("min_trades")} />
        </Field>
        <Field label="A session counts as watched at" hint="% of its minutes with prices read">
          <input type="number" min={50} max={100} step={1} className={inputClass} value={s.min_uptime_pct} onChange={num("min_uptime_pct")} />
        </Field>
        <Field label="Note (optional)">
          <input className={inputClass} maxLength={500} value={s.note} onChange={(e) => setS({ ...s, note: e.target.value })} placeholder="What this run tests" />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3">
        <Button variant="primary" icon={<PlayCircle className="size-4" />} busy={busy} disabled={bad} onClick={start}>
          Start the paper run
        </Button>
        <span className="text-sm text-ink-2">
          Pass marks: every session watched, the drawdown within the trader's own limit, and the clean trades' 90% range of the average above zero.
        </span>
      </div>
      {!running && (
        <Notice tone="warn" className="mx-4 mb-4">
          This trader is not running. Start it too: a session it does not trade counts as not watched.
        </Notice>
      )}
    </div>
  );
}

// --- a run's scorecard ------------------------------------------------------------------------------------------------

function RunView({ id, sc, running, onChange }: { id: string; sc: Scorecard; running: boolean; onChange: (s: Scorecard) => void }) {
  const { toast, confirm } = useFeedback();
  const [busy, setBusy] = useState(false);
  const run = sc.run as PaperRun;
  const p = sc.progress;
  const r = sc.results;
  const v = sc.verdict ? VERDICT[sc.verdict] : null;

  const end = async () => {
    const ok = await confirm({
      title: "End this paper run?",
      body: "It stops counting sessions now and keeps its results as they are. The trader itself keeps running.",
      confirmLabel: "End the run",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      onChange(await paperRunApi.end(id));
      toast("The paper run ended. Its results stay below.", "ok");
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">Paper run {run.id}</span>
            <Badge tone={run.status === "running" ? "accent" : "neutral"}>{STATUS_LABEL[run.status]}</Badge>
            {v && <Badge tone={v.tone}>{v.label}</Badge>}
          </div>
          <div className="mt-1 text-sm text-ink-2">
            Started {istDateTime(run.started_at)} · counts sessions from {run.first_day} · {run.sessions} sessions, {run.min_trades} trades for a verdict
            {run.note ? ` · ${run.note}` : ""}
            {run.end_reason ? ` · ${run.end_reason}` : ""}
          </div>
        </div>
        {run.status === "running" && (
          <Button icon={<Flag className="size-4" />} busy={busy} onClick={end}>
            End the run
          </Button>
        )}
      </div>

      {sc.why && (
        <Notice tone={v?.tone ?? "neutral"} icon={v?.tone === "up" ? <CircleCheck className="size-4" /> : v?.tone === "down" ? <OctagonAlert className="size-4" /> : undefined}>
          {sc.why}
        </Notice>
      )}
      {run.status === "running" && !running && (
        <Notice tone="warn" icon={<CircleSlash className="size-4" />}>
          The trader is not running, so its sessions count as not watched. Start it from the top of this page.
        </Notice>
      )}

      {p && r && (
        <div className="grid grid-cols-2 gap-4 rounded-lg border border-line px-4 py-3 sm:grid-cols-4 lg:grid-cols-7">
          <Stat
            label="Sessions"
            value={`${p.sessions_done} of ${p.sessions}`}
            sub={p.sessions_done ? `${p.watched_sessions} fully watched · prices ${p.uptime_pct === null ? "—" : `${p.uptime_pct}%`} of minutes` : "the first one is to come"}
          />
          <Stat label="Trades" value={`${p.trades} of ${p.min_trades}`} sub={`${r.clean.trades} clean · ${r.with_gaps} data gap · ${r.price_pending} price pending`} />
          <Stat label="Net after charges" value={<span className={pnlTone(r.net)}>{rs(r.net, 0)}</span>} sub={`${r.return_pct >= 0 ? "+" : ""}${r.return_pct.toFixed(2)}% · charges ${rs(r.charges, 0)}`} />
          <Stat
            label="Average clean trade"
            value={<span className={pnlTone(r.clean.avg_r)}>{rText(r.clean.avg_r)}</span>}
            sub={range90(r.clean) ?? "in risk units (R)"}
            title="The average result of the trades no data gap touched, in units of the risk taken; the 90% range is what the average could really be."
          />
          <Stat label="Win rate" value={r.clean.win_rate === null ? "—" : pct(r.clean.win_rate, 0)} sub={r.profit_factor === null ? undefined : `profit factor ${r.profit_factor.toFixed(2)}`} />
          <Stat label="Deepest drawdown" value={rs(r.drawdown.rupees, 0)} sub={r.drawdown.pct === null ? undefined : `${r.drawdown.pct.toFixed(2)}% of capital (limit ${run.max_drawdown_pct ?? "—"}%)`} />
          <Stat
            label={`Trades for a ${r.edge_r}R edge`}
            value={r.trades_needed === null ? "—" : r.trades_needed.toLocaleString("en-IN")}
            sub="to tell it from zero (90%)"
            title="How many trades it takes before an average of this size can be told apart from luck, from the spread of the results so far."
          />
        </div>
      )}

      {run.status === "running" && <TodayHealth id={id} running={running} />}

      {!!sc.sessions?.length && <Sessions sessions={sc.sessions} minUptime={run.min_uptime_pct} />}

      <div className="grid gap-5 lg:grid-cols-2">
        {!!sc.by_strategy?.length && <OutcomeTable title="Clean trades by strategy" rows={sc.by_strategy.map((x) => ({ name: x.strategy, ...x }))} />}
        {!!sc.by_regime?.length && <OutcomeTable title="Clean trades by market" rows={sc.by_regime.map((x) => ({ name: x.regime, ...x }))} />}
      </div>

      {sc.replay_check && sc.replay_check.days > 0 && (
        <Notice>
          Replay check: {sc.replay_check.days} session{sc.replay_check.days === 1 ? "" : "s"} replayed and matched with live; {sc.replay_check.close} close,{" "}
          {sc.replay_check.differs} different
          {sc.replay_check.median_agreement !== null ? `; the median session's trades agree ${pct(sc.replay_check.median_agreement, 0)}` : ""}. The closer they are, the
          more this trader's backtests and replays can be trusted.
        </Notice>
      )}

      {!!sc.changes?.length && (
        <div className="rounded-lg border border-line px-4 py-3 text-sm">
          <div className="mb-1.5 font-medium text-ink">Changed during the run</div>
          <ul className="space-y-1 text-ink-2">
            {sc.changes.map((c, i) => (
              <li key={i}>
                <span className="num text-ink">{c.day}</span>: {c.what.join("; ")}. Results after this day come from changed rules or models.
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

// --- today's session, minute by minute ---------------------------------------------------------------------------------

function TodayHealth({ id, running }: { id: string; running: boolean }) {
  const h = useApi(() => paperRunApi.health(id), [id]);
  useEvery(h.reload, 30_000, running);
  const d = h.data?.health;
  if (!d) return null;
  return (
    <div className="rounded-lg border border-line px-4 py-3">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[13px] font-medium text-ink">Today's session, minute by minute</span>
        <span className="text-sm text-ink-2">
          {d.summary.uptime_pct === null ? "—" : `${d.summary.uptime_pct}%`} of {d.summary.minutes} minutes watched with prices
          {d.starts.length ? ` · backend started ${d.starts.join(", ")}` : ""}
        </span>
      </div>
      <HealthStrip h={d} />
      <Spans spans={d.summary.spans} />
    </div>
  );
}

function HealthStrip({ h }: { h: SessionHealth }) {
  const upto = h.upto ?? h.minutes.length;
  const cells = h.minutes.split("");
  const ticks = cells.map((_, i) => i).filter((i) => i % 60 === 0);
  return (
    <div>
      <div className="flex h-5 w-full overflow-hidden rounded" role="img" aria-label={`Session health: ${h.summary.ok} minutes watched with prices, ${h.summary.data_gap} with no quotes, ${h.summary.stuck} stuck, ${h.summary.not_watched} not watched`}>
        {cells.map((c, i) => (
          <div
            key={i}
            className={cx("h-full flex-1", i < upto ? MINUTE[c]?.cls : "bg-surface-2")}
            title={`${clockAfter(h.open, i)} · ${i < upto ? MINUTE[c]?.label : "to come"}`}
          />
        ))}
      </div>
      <div className="relative mt-1 h-4 text-[11px] text-ink-3">
        {ticks.map((i) => (
          <span key={i} className="num absolute -translate-x-1/2" style={{ left: `${(100 * i) / cells.length}%` }}>
            {i === 0 ? "" : clockAfter(h.open, i)}
          </span>
        ))}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
        {Object.entries(MINUTE).map(([k, m]) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className={cx("inline-block size-2.5 rounded-sm", m.cls)} />
            {m.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function Spans({ spans, max = 6 }: { spans: HealthSpan[]; max?: number }) {
  if (!spans.length) return null;
  return (
    <ul className="mt-2 space-y-1 text-sm text-ink-2">
      {spans.slice(0, max).map((s, i) => (
        <li key={i}>
          <span className="num text-ink">
            {s.from}–{s.to}
          </span>{" "}
          · {KIND_LABEL[s.kind]} ({s.minutes} min){s.why ? `: ${s.why}` : ""}
          {s.positions_without_price ? ` · ${s.positions_without_price} open position${s.positions_without_price === 1 ? "" : "s"} without a price` : ""}
        </li>
      ))}
      {spans.length > max && <li>… and {spans.length - max} more</li>}
    </ul>
  );
}

// --- the sessions ------------------------------------------------------------------------------------------------------

const th = "px-3 py-2 text-left text-xs font-medium text-ink-2";
const thR = `${th} text-right`;
const td = "px-3 py-2 align-top";
const tdR = `${td} num text-right`;

function Sessions({ sessions, minUptime }: { sessions: RunSession[]; minUptime: number }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="border-b border-line bg-surface-2">
          <tr>
            <th className={th}>Session</th>
            <th className={th}>Prices read</th>
            <th className={th}>Problems</th>
            <th className={thR}>Trades</th>
            <th className={thR}>Net</th>
            <th className={thR}>Average</th>
            <th className={th}>Replay check</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {[...sessions].reverse().map((s) => {
            const h = s.health;
            const spans = h?.spans || [];
            return (
              <tr key={s.day} className="cursor-pointer hover:bg-surface-2" onClick={() => setOpen(open === s.day ? null : s.day)}>
                <td className={td}>
                  <div className="num text-ink">{s.day}</div>
                  {s.state !== "done" && <Badge tone={s.state === "in session" ? "accent" : "neutral"}>{s.state}</Badge>}
                  {s.regime && <div className="text-xs text-ink-3">{s.regime} market</div>}
                </td>
                <td className={td}>
                  {h?.uptime_pct === null || h?.uptime_pct === undefined ? (
                    <span className="text-ink-3">{s.state === "to come" ? "—" : "not watched"}</span>
                  ) : (
                    <Badge tone={h.uptime_pct >= minUptime ? "up" : "warn"} title={`${h.ok} of ${h.minutes} minutes with prices read`}>
                      {h.uptime_pct}%
                    </Badge>
                  )}
                  {!!s.starts.length && <div className="text-xs text-ink-3">backend started {s.starts.join(", ")}</div>}
                </td>
                <td className={cx(td, "max-w-[22rem] text-ink-2")}>
                  {spans.length ? (open === s.day ? <Spans spans={spans} max={20} /> : `${spans.length} problem${spans.length === 1 ? "" : "s"}: ${spans.slice(0, 2).map((x) => `${KIND_LABEL[x.kind]} ${x.from}–${x.to}`).join(", ")}${spans.length > 2 ? "…" : ""}`) : s.state === "to come" ? "" : "none"}
                </td>
                <td className={tdR}>
                  {s.trades}
                  {(s.with_gaps > 0 || s.price_pending > 0) && (
                    <div className="text-xs text-warn">
                      {s.with_gaps ? `${s.with_gaps} data gap` : ""}
                      {s.with_gaps && s.price_pending ? " · " : ""}
                      {s.price_pending ? `${s.price_pending} pending` : ""}
                    </div>
                  )}
                </td>
                <td className={cx(tdR, pnlTone(s.net))}>{s.trades ? rs(s.net, 0) : "—"}</td>
                <td className={cx(tdR, pnlTone(s.avg_r))}>{rText(s.avg_r)}</td>
                <td className={cx(td, "text-ink-2")}>
                  {!s.check ? (
                    <span className="text-ink-3">{s.state === "done" ? "next day, outside market hours" : "—"}</span>
                  ) : s.check.status === "done" ? (
                    <span title={s.check.why ?? undefined}>
                      <Badge tone={s.check.verdict === "close" ? "up" : s.check.verdict === "differs" ? "warn" : "neutral"}>
                        {s.check.verdict === "close" ? "close" : s.check.verdict === "differs" ? "differs" : "no live trades"}
                      </Badge>
                      {s.check.summary?.agreement !== null && s.check.summary?.agreement !== undefined && <span className="num ml-1.5">{pct(s.check.summary.agreement, 0)} agree</span>}
                    </span>
                  ) : (
                    <span title={s.check.why ?? undefined}>{s.check.status === "running" ? "replaying…" : s.check.status === "skipped" ? "nothing to replay" : "could not run"}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function OutcomeTable({ title, rows }: { title: string; rows: (Outcome & { name: string })[] }) {
  return (
    <div className="rounded-lg border border-line px-4 py-3">
      <div className="mb-1.5 text-[13px] font-medium text-ink">{title}</div>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-line">
          {rows.map((x) => (
            <tr key={x.name}>
              <td className="py-1.5 text-ink">{x.name}</td>
              <td className="num py-1.5 text-right text-ink-2">
                {x.trades} trade{x.trades === 1 ? "" : "s"}
              </td>
              <td className="num py-1.5 text-right text-ink-2">{x.win_rate === null ? "—" : pct(x.win_rate, 0)}</td>
              <td className={cx("num py-1.5 text-right", pnlTone(x.avg_r))} title={range90(x) ?? undefined}>
                {rText(x.avg_r)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-1.5 text-xs text-ink-3">Win rate and the average in risk units; hover an average for its 90% range. Few trades say little.</div>
    </div>
  );
}

function PastRuns({ runs }: { runs: PaperRun[] }) {
  if (!runs.length) return <Empty title="No earlier runs" />;
  return (
    <div className="rounded-lg border border-line px-4 py-3 text-sm">
      <div className="mb-1.5 font-medium text-ink">Earlier runs</div>
      <ul className="space-y-1 text-ink-2">
        {runs.map((r) => (
          <li key={r.id}>
            <span className="text-ink">Run {r.id}</span> · from {r.first_day} · {r.sessions} sessions · {STATUS_LABEL[r.status].toLowerCase()}
            {r.end_reason ? ` (${r.end_reason})` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}
