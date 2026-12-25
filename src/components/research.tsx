// Strategy research (Strategy research page): the two ATPS strategies and their candidates' way to trading (research →
// shadow paper → the owner's approval → active, or rejected / failed shadow paper / rolled back), the research runs, a
// control to start one, and the audit history. The report of one run is in researchReport.tsx.
import { Circle, CircleCheck, CircleDot, CircleX, FileText, Play, ThumbsUp, Undo2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ApiError, friendlyError } from "../lib/api";
import { num, pct, signed, signedPct, titleCase } from "../lib/format";
import { researchApi, TRIALS } from "../lib/research";
import type { Acceptance, AuditRow, Effect, Pipeline, ResearchKind, ResearchMetrics, ResearchStatus, ResearchStrategy, RunSummary, Stage, Verdict } from "../lib/research";
import { useFeedback } from "./feedback";
import { istDateTime, pnlTone, rs } from "./trading";
import { Badge, Button, Card, CardHeader, Field, Meter, Notice, Segmented, cx, inputClass } from "./ui";

type Tone = "neutral" | "accent" | "up" | "down" | "warn";

// --- formats and small pieces (shared with the report) ---------------------------------------------------------------

export const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
/** An average in R with three decimals: research averages are small ("+0.031R"). */
export const r3 = (x: number | null | undefined) => (isNum(x) ? `${signed(x, 3)}R` : "—");
export const int = (x: number | null | undefined) => (isNum(x) ? Math.round(x).toLocaleString("en-IN") : "—");
/** A percentage the backend already gives in percent (drawdown, return): "−3.21%". */
export const pp = (x: number | null | undefined, d = 2) => (isNum(x) ? signedPct(x, d) : "—");
export const n2 = (x: number | null | undefined, d = 2) => (isNum(x) ? num(x, d) : "—");
/** ₹ with its sign. */
export const srs = (x: number | null | undefined) => (isNum(x) ? `${x > 0 ? "+" : ""}${rs(x, 0)}` : "—");

export const KIND_LABEL: Record<string, string> = { stocks: "Stocks", index: "Index (NIFTY / BANKNIFTY)" };
export const kindLabel = (k?: string | null) => (k ? KIND_LABEL[k] || titleCase(k) : "—");

export const th = "px-3 py-2 font-medium";
export const thR = "px-3 py-2 text-right font-medium";
export const td = "px-3 py-2 align-top";
export const tdR = "num whitespace-nowrap px-3 py-2 text-right align-top";

/** A table with the app's head and row lines; scrolls sideways inside its card. */
export function Table({ head, children, min = 640, className }: { head: ReactNode; children: ReactNode; min?: number; className?: string }) {
  return (
    <div className={cx("table-wrap", className)}>
      <table className="w-full text-left text-sm" style={{ minWidth: min }}>
        <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
          <tr>{head}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

/** CANDIDATE / NO VALID STRATEGY, with an icon: the words carry it, not the colour. */
export function VerdictBadge({ verdict }: { verdict?: Verdict | string | null }) {
  if (verdict === "candidate")
    return (
      <Badge tone="up">
        <CircleCheck className="size-3.5" aria-hidden /> CANDIDATE
      </Badge>
    );
  if (verdict === "no_valid_strategy")
    return (
      <Badge tone="down">
        <CircleX className="size-3.5" aria-hidden /> NO VALID STRATEGY
      </Badge>
    );
  return <span className="text-ink-3">{verdict ? String(verdict) : "—"}</span>;
}

/** Pass / fail with an icon and the word. */
export function PassFail({ ok, yes = "Passed", no = "Failed" }: { ok: boolean | null | undefined; yes?: string; no?: string }) {
  if (ok === null || ok === undefined) return <span className="text-ink-3">—</span>;
  return ok ? (
    <span className="inline-flex items-center gap-1 font-medium text-up">
      <CircleCheck className="size-4" aria-hidden /> {yes}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 font-medium text-down">
      <CircleX className="size-4" aria-hidden /> {no}
    </span>
  );
}

/** An average in R with its 90% range below it. */
export function RWithRange({ v, ci }: { v: number | null | undefined; ci?: [number | null, number | null] | null }) {
  return (
    <>
      <span className={pnlTone(v)}>{r3(v)}</span>
      {ci && isNum(ci[0]) && isNum(ci[1]) && (
        <div className="text-xs text-ink-3">
          {r3(ci[0])} to {r3(ci[1])}
        </div>
      )}
    </>
  );
}

const EFFECT: Record<string, { label: string; tone: Tone }> = {
  "adds value": { label: "Adds value", tone: "up" },
  hurts: { label: "Hurts", tone: "down" },
  "no measurable effect": { label: "No measurable effect", tone: "neutral" },
  "too few trades to tell": { label: "Too few trades to tell", tone: "neutral" },
};

/** An effect on the average trade: the difference, its 90% range, and the verdict in words. */
export function EffectCell({ e }: { e?: Effect | null }) {
  if (!e) return <span className="text-ink-3">—</span>;
  const v = e.verdict ? EFFECT[e.verdict] || { label: e.verdict, tone: "neutral" as Tone } : null;
  return (
    <div className="space-y-0.5">
      <div className="num">
        <span className={pnlTone(e.avg_r_diff)}>{r3(e.avg_r_diff)}</span>
        {e.diff_ci90 && isNum(e.diff_ci90[0]) && isNum(e.diff_ci90[1]) && (
          <span className="ml-1 text-xs text-ink-3">
            ({r3(e.diff_ci90[0])} to {r3(e.diff_ci90[1])})
          </span>
        )}
      </div>
      {v && <Badge tone={v.tone}>{v.label}</Badge>}
    </div>
  );
}

/** The friendly text of a research call that failed: the backend's 409s are already written for people. */
export function researchError(e: unknown): string {
  if (e instanceof ApiError) {
    if (/already going/i.test(e.message)) return "A research run is already going. Wait for it to finish; its progress shows on this page.";
    if (e.status === 404 && /research run does not exist/i.test(e.message)) return "That research run is no longer kept on the server. Pick another run from the list.";
    if (e.status === 409 && /no candidate/i.test(e.message)) return `${friendlyError(e)} The page is refreshed to show the current stage.`;
  }
  return friendlyError(e);
}

// --- metrics side by side ---------------------------------------------------------------------------------------------

type MetricRow = { label: string; hint?: string; has: (m: ResearchMetrics) => boolean; show: (m: ResearchMetrics) => ReactNode };

const has = (...keys: (keyof ResearchMetrics)[]) => (m: ResearchMetrics) => keys.some((k) => m[k] !== undefined);

const REFUSED_WORDS = (r?: Record<string, number>) => {
  const xs = Object.entries(r || {}).filter(([, n]) => n > 0);
  return xs.length ? xs.map(([why, n]) => `${why}: ${int(n)}`).join(" · ") : "none";
};

export const METRIC_ROWS: MetricRow[] = [
  { label: "Trades", hint: "taken through the risk limits", has: has("trades"), show: (m) => int(m.trades) },
  { label: "Signals", hint: "before the risk limits", has: has("signals"), show: (m) => int(m.signals) },
  { label: "Sessions", has: has("sessions"), show: (m) => int(m.sessions) },
  { label: "Won", has: has("win_rate"), show: (m) => (isNum(m.win_rate) ? pct(m.win_rate, 1) : "—") },
  { label: "Average a trade", hint: "after all charges; 90% range below", has: has("avg_r"), show: (m) => <RWithRange v={m.avg_r} ci={m.avg_r_ci90} /> },
  { label: "Median trade", has: has("median_r"), show: (m) => <span className={pnlTone(m.median_r)}>{r3(m.median_r)}</span> },
  { label: "Average before charges", has: has("avg_gross_r"), show: (m) => <span className={pnlTone(m.avg_gross_r)}>{r3(m.avg_gross_r)}</span> },
  { label: "Charges a trade", hint: "in R", has: has("cost_r"), show: (m) => (isNum(m.cost_r) ? `${num(m.cost_r, 3)}R` : "—") },
  { label: "Profit factor", has: has("profit_factor"), show: (m) => n2(m.profit_factor) },
  { label: "Sharpe", hint: "daily, every session, annualised", has: has("sharpe"), show: (m) => n2(m.sharpe) },
  { label: "Deepest drawdown", hint: "% of the capital, fixed 0.5% risk", has: has("max_dd_pct"), show: (m) => pp(m.max_dd_pct) },
  { label: "Deepest drawdown, compounding", has: has("compounding_dd_pct"), show: (m) => pp(m.compounding_dd_pct) },
  { label: "Return", hint: "on ₹10 lakh", has: has("return_pct"), show: (m) => <span className={pnlTone(m.return_pct)}>{pp(m.return_pct)}</span> },
  { label: "Net after charges", has: has("net_rupees"), show: (m) => <span className={pnlTone(m.net_rupees)}>{srs(m.net_rupees)}</span> },
  { label: "Refused by the risk limits", has: has("refused"), show: (m) => <span className="whitespace-normal text-xs">{REFUSED_WORDS(m.refused)}</span> },
  { label: "Drawdown limit would have stopped trading", has: has("suspended_on"), show: (m) => m.suspended_on || "never" },
];

/** Metrics dicts as columns, one metric a row; rows no column has are left out. */
export function MetricsTable({ cols, rows = METRIC_ROWS }: { cols: { label: ReactNode; sub?: ReactNode; m?: ResearchMetrics | null }[]; rows?: MetricRow[] }) {
  const present = cols.filter((c) => c.m);
  const shown = rows.filter((r) => present.some((c) => r.has(c.m!)));
  if (!present.length) return <p className="text-sm text-ink-3">No numbers in this report.</p>;
  return (
    <Table
      min={260 + 150 * cols.length}
      head={
        <>
          <th className={th}>
            <span className="sr-only">Measure</span>
          </th>
          {cols.map((c, i) => (
            <th key={i} className={thR}>
              <div>{c.label}</div>
              {c.sub && <div className="font-normal text-ink-3">{c.sub}</div>}
            </th>
          ))}
        </>
      }
    >
      {shown.map((r) => (
        <tr key={r.label}>
          <td className={cx(td, "text-ink-2")}>
            {r.label}
            {r.hint && <div className="text-xs text-ink-3">{r.hint}</div>}
          </td>
          {cols.map((c, i) => (
            <td key={i} className={tdR}>
              {c.m ? r.show(c.m) : "—"}
            </td>
          ))}
        </tr>
      ))}
    </Table>
  );
}

// --- the stage stepper ------------------------------------------------------------------------------------------------

type StepState = "done" | "current" | "stopped" | "todo";
const STEPS = ["Research", "Shadow paper", "Your approval", "Active"] as const;

const STAGE: Record<Stage, { label: string; tone: Tone }> = {
  shadow: { label: "In shadow paper", tone: "accent" },
  awaiting_approval: { label: "Waiting for your approval", tone: "warn" },
  approved: { label: "Approved", tone: "up" },
  rejected: { label: "Rejected", tone: "neutral" },
  failed_shadow: { label: "Failed shadow paper", tone: "down" },
  rolled_back: { label: "Rolled back", tone: "neutral" },
};
export const stageInfo = (s?: string | null) => (s && STAGE[s as Stage]) || { label: s || "—", tone: "neutral" as Tone };

function stepsOf(s: ResearchStrategy): StepState[] {
  const p = s.pipeline;
  switch (p?.stage) {
    case "shadow":
      return ["done", "current", "todo", "todo"];
    case "awaiting_approval":
      return ["done", "done", "current", "todo"];
    case "approved":
      return s.validated ? ["done", "done", "done", "done"] : ["done", "done", "done", "stopped"];
    case "failed_shadow":
      return ["done", "stopped", "todo", "todo"];
    case "rejected": {
      const before = (p.history || []).filter((h) => h.stage !== "rejected").pop()?.stage;
      return before === "awaiting_approval" ? ["done", "done", "stopped", "todo"] : ["done", "stopped", "todo", "todo"];
    }
    case "rolled_back":
      return ["done", "done", "done", "stopped"];
    default:
      return s.validated ? ["done", "done", "done", "done"] : ["todo", "todo", "todo", "todo"];
  }
}

const STEP_WORD: Record<StepState, string> = { done: "Done", current: "Now", stopped: "Stopped here", todo: "Not yet" };

function Stepper({ s }: { s: ResearchStrategy }) {
  const states = stepsOf(s);
  return (
    <ol className="flex flex-wrap items-start gap-y-2" aria-label="Stages">
      {STEPS.map((label, i) => {
        const st = states[i];
        const Icon = st === "done" ? CircleCheck : st === "current" ? CircleDot : st === "stopped" ? CircleX : Circle;
        return (
          <li key={label} className="flex items-start">
            {i > 0 && <span className={cx("mx-2 mt-2.5 h-px w-5 sm:w-8", st === "todo" ? "bg-line" : "bg-axis")} aria-hidden />}
            <span className="flex items-start gap-1.5">
              <Icon
                className={cx("mt-0.5 size-4 shrink-0", st === "done" ? "text-up" : st === "current" ? "text-accent" : st === "stopped" ? "text-down" : "text-ink-3")}
                aria-hidden
              />
              <span className="leading-tight">
                <span className={cx("block text-[13px]", st === "todo" ? "text-ink-3" : "font-medium text-ink")}>{label}</span>
                <span className="block text-[11px] text-ink-3">{STEP_WORD[st]}</span>
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// --- one strategy -----------------------------------------------------------------------------------------------------

/** A text box inside the confirm dialog (its body is drawn once: the box writes its text to `into`). */
function NoteBox({ into, label }: { into: { text: string }; label: string }) {
  return (
    <label className="mt-3 block">
      <span className="mb-1 block text-xs font-medium text-ink-2">{label}</span>
      <textarea
        className={cx(inputClass, "h-20 resize-y py-2")}
        maxLength={500}
        placeholder="Optional: kept in the audit history"
        onChange={(e) => {
          into.text = e.target.value;
        }}
      />
    </label>
  );
}

function ShadowProgress({ p, acceptance }: { p: Pipeline; acceptance: Acceptance }) {
  const sh = p.shadow;
  if (!sh) return null;
  const v = sh.verdict;
  const sessions = sh.days?.length ?? 0;
  const trades = v?.trades ?? (sh.candidate || []).filter((t) => isNum(t.r)).length;
  const needS = acceptance.shadow_sessions ?? 15;
  const needT = acceptance.shadow_trades ?? 30;
  const vTone: Tone = v?.state === "passed" ? "up" : v?.state === "failed" ? "down" : "neutral";
  return (
    <div className="space-y-2 rounded-lg bg-surface-2 px-3 py-2.5 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-ink">Shadow paper</span>
        {v && (
          <Badge tone={vTone}>
            {v.state === "passed" ? <CircleCheck className="size-3.5" aria-hidden /> : v.state === "failed" ? <CircleX className="size-3.5" aria-hidden /> : null}
            {v.state === "passed" ? "Passed" : v.state === "failed" ? "Failed" : "Waiting"}
          </Badge>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1 flex justify-between text-xs text-ink-2">
            <span>Sessions</span>
            <span className="num">
              {sessions} of {needS}
            </span>
          </div>
          <Meter value={sessions / needS} label="Shadow sessions" />
        </div>
        <div>
          <div className="mb-1 flex justify-between text-xs text-ink-2">
            <span>Candidate's trades</span>
            <span className="num">
              {trades} of {needT}
            </span>
          </div>
          <Meter value={trades / needT} label="Shadow trades" />
        </div>
      </div>
      {v && (isNum(v.avg_r) || isNum(v.active_avg_r)) && (
        <div className="text-xs text-ink-2">
          Candidate <span className={cx("num", pnlTone(v.avg_r))}>{r3(v.avg_r)}</span> a trade · current rules{" "}
          <span className={cx("num", pnlTone(v.active_avg_r))}>{r3(v.active_avg_r)}</span> ({int(v.active_trades)} {v.active_trades === 1 ? "trade" : "trades"})
          {isNum(v.profit_factor) && <> · profit factor {n2(v.profit_factor)}</>}
        </div>
      )}
      {v?.why && <div className="text-xs text-ink-3">{v.why}</div>}
      {!v && sessions === 0 && <div className="text-xs text-ink-3">Each session after the close is replayed with the current rules and the candidate's (no orders).</div>}
    </div>
  );
}

export function StrategyCard({ s, acceptance, onOpenRun, onChanged }: { s: ResearchStrategy; acceptance: Acceptance; onOpenRun: (rid: string) => void; onChanged: () => void }) {
  const { toast, confirm } = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  const p = s.pipeline;
  const stage = p?.stage;
  const label = p?.label || "1.1";
  const kind = kindLabel(s.kind);
  const canApprove = stage === "awaiting_approval";
  const canReject = stage === "shadow" || stage === "awaiting_approval" || stage === "failed_shadow";
  const canRollback = s.validated;
  const st = stage ? stageInfo(stage) : null;

  const act = async (key: string, fn: () => Promise<unknown>, ok: (r: unknown) => string) => {
    setBusy(key);
    try {
      const r = await fn();
      toast(ok(r), "ok");
    } catch (e) {
      toast(researchError(e), "error");
    } finally {
      setBusy(null);
      onChanged();
    }
  };

  const approve = async () => {
    const yes = await confirm({
      title: `Approve ATPS v${label} for ${kind.toLowerCase()}?`,
      body: (
        <>
          ATPS v{label} becomes the strategy's next version; it trades while the strategy is switched on (Strategies page). The rules it replaces (version{" "}
          {s.version ?? "—"}) stay in the strategy's versions, and you can roll back at any time.
        </>
      ),
      confirmLabel: "Approve",
    });
    if (yes) await act("approve", () => researchApi.approve(s.strategy), () => `ATPS v${label} is now the ${kind.toLowerCase()} strategy; it trades while switched on on the Strategies page.`);
  };
  const reject = async () => {
    const note = { text: "" };
    const yes = await confirm({
      title: `Reject the ${kind.toLowerCase()} candidate?`,
      body: (
        <>
          The candidate ATPS v{label} is dropped and the strategy keeps its current rules (version {s.version ?? "—"}). Nothing changes in trading. A new research run can
          propose another candidate.
          <NoteBox into={note} label="Why (optional)" />
        </>
      ),
      confirmLabel: "Reject",
      danger: true,
    });
    if (yes) await act("reject", () => researchApi.reject(s.strategy, { note: note.text.trim() }), () => "Candidate rejected. The strategy keeps its current rules.");
  };
  const rollback = async () => {
    const note = { text: "" };
    const yes = await confirm({
      title: `Roll back ATPS v${s.label || label} (${kind.toLowerCase()})?`,
      body: (
        <>
          The rules before v{s.label || label} come back as the strategy's next version (not validated by the research unless they were approved before). It still
          trades only while switched on on the Strategies page.
          <NoteBox into={note} label="Why (optional)" />
        </>
      ),
      confirmLabel: "Roll back",
      danger: true,
    });
    if (yes)
      await act(
        "rollback",
        () => researchApi.rollback(s.strategy, { note: note.text.trim() }),
        (r) => {
          const x = r as { version?: number; validated?: boolean } | undefined;
          return x?.validated
            ? `Rolled back: the earlier approved rules are back as version ${x.version ?? "—"} and keep trading.`
            : `Rolled back: the earlier rules are back${x?.version ? ` as version ${x.version}` : ""}. Autonomous trading is off for this strategy until a version is approved again.`;
        },
      );
  };

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {kind}
            {s.label ? <Badge tone="accent">ATPS v{s.label}</Badge> : <Badge>Changed rules (not v1.0)</Badge>}
            {s.validated ? (
              <Badge tone="up">
                <CircleCheck className="size-3.5" aria-hidden /> Validated
              </Badge>
            ) : (
              <Badge tone="warn">
                <CircleX className="size-3.5" aria-hidden /> Not validated
              </Badge>
            )}
          </span>
        }
        subtitle={
          <>
            {s.name} · <span className="num">{s.version ? `version ${s.version}` : "no version"}</span> · <span className="text-ink-3">{s.strategy}</span>
          </>
        }
        right={st && <Badge tone={st.tone}>{st.label}</Badge>}
      />
      <Stepper s={s} />
      <div className="mt-4 space-y-3 text-sm">
        {!p && (
          <p className="text-ink-2">
            {s.validated
              ? "This version is validated and trades."
              : "No candidate yet. Run the research: a version that passes every gate comes here for the shadow paper test, then for your approval."}
          </p>
        )}
        {p && stage === "approved" && !s.validated && (
          <Notice tone="warn">The strategy's rules changed after the approval, so the version in use is not the one the research validated.</Notice>
        )}
        {p && (stage === "shadow" || stage === "awaiting_approval" || stage === "failed_shadow" || (p.shadow?.days?.length ?? 0) > 0) && (
          <ShadowProgress p={p} acceptance={acceptance} />
        )}
        {p && !!p.changes?.length && (
          <div>
            <div className="text-[13px] font-medium text-ink">ATPS v{label}: what it changes from v1.0</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px] text-ink-2">
              {p.changes.map((c) => (
                <li key={c}>{c.replace(" -> ", " → ")}</li>
              ))}
            </ul>
          </div>
        )}
        {p?.oos && (
          <div className="text-xs text-ink-2">
            Its backtest on the untouched sessions: <span className={cx("num", pnlTone(p.oos.avg_r))}>{r3(p.oos.avg_r)}</span> a trade
            {p.oos.avg_r_ci90 && isNum(p.oos.avg_r_ci90[0]) && (
              <span className="text-ink-3">
                {" "}
                (90% range {r3(p.oos.avg_r_ci90[0])} to {r3(p.oos.avg_r_ci90[1])})
              </span>
            )}{" "}
            · {int(p.oos.trades)} trades · profit factor {n2(p.oos.profit_factor)} · Sharpe {n2(p.oos.sharpe)}
          </div>
        )}
        {p?.approved && (
          <div className="text-xs text-ink-2">
            Approved by {p.approved.by || "the owner"} {p.approved.at ? `on ${istDateTime(p.approved.at)}` : ""}: version {p.approved.version ?? "—"} (was {p.approved.from ?? "—"}).
          </div>
        )}
        {!!p?.superseded?.length && <div className="text-xs text-ink-3">It replaced {p.superseded.length === 1 ? "an earlier candidate" : `${p.superseded.length} earlier candidates`} still in shadow paper or waiting.</div>}
        {!!p?.history?.length && (
          <details className="group text-[13px]">
            <summary className="cursor-pointer select-none text-ink-2 hover:text-ink">History ({p.history.length})</summary>
            <ol className="mt-2 space-y-1.5 border-l border-line pl-3">
              {[...p.history].reverse().map((h, i) => (
                <li key={i}>
                  <span className="num text-xs text-ink-3">{istDateTime(h.at)}</span> <span className="font-medium text-ink">{stageInfo(h.stage).label}</span>
                  {h.why && <div className="text-xs text-ink-2">{h.why}</div>}
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
        {canApprove && (
          <Button variant="primary" size="sm" icon={<ThumbsUp className="size-3.5" />} busy={busy === "approve"} onClick={approve}>
            Approve
          </Button>
        )}
        {canReject && (
          <Button variant="danger" size="sm" icon={<X className="size-3.5" />} busy={busy === "reject"} onClick={reject}>
            Reject
          </Button>
        )}
        {canRollback && (
          <Button variant="danger" size="sm" icon={<Undo2 className="size-3.5" />} busy={busy === "rollback"} onClick={rollback}>
            Roll back
          </Button>
        )}
        {p?.run && (
          <Button size="sm" variant="ghost" icon={<FileText className="size-3.5" />} onClick={() => onOpenRun(p.run!)}>
            Its research report
          </Button>
        )}
        {!canApprove && !canReject && !canRollback && !p?.run && <span className="text-xs text-ink-3">Nothing to decide here yet.</span>}
      </div>
    </Card>
  );
}

// --- starting a run ---------------------------------------------------------------------------------------------------

export function RunControl({ status, acceptance, onStarted, onOpenRun }: { status: ResearchStatus; acceptance: Acceptance; onStarted: () => void; onOpenRun: (rid: string) => void }) {
  const { toast, confirm } = useFeedback();
  const [kind, setKind] = useState<ResearchKind>("stocks");
  const [trials, setTrials] = useState<string>(String(TRIALS.default));
  const [busy, setBusy] = useState(false);
  const running = status.state === "running";
  const n = Number(trials);
  const bad = !Number.isInteger(n) || n < TRIALS.min || n > TRIALS.max;

  const start = async () => {
    const yes = await confirm({
      title: `Start a research run for ${kindLabel(kind).toLowerCase()}?`,
      body: (
        <>
          The server loads {kind === "stocks" ? "about 240" : "about 50"} days of bars from Upstox and backtests ATPS many times: the indicator tests, {n} trials of the
          parameter search, the walk-forward folds and the checks. It takes a while; the progress shows here. Nothing trades and no rule changes: a candidate that passes
          every gate only enters the shadow paper test. Runs start only after 15:45 or before 08:45 IST, or at the weekend.
        </>
      ),
      confirmLabel: "Start research",
    });
    if (!yes) return;
    setBusy(true);
    try {
      await researchApi.run({ kind, trials: n });
      toast(`Research started for ${kindLabel(kind).toLowerCase()}. Its progress shows on this page; the report opens from the runs list when it finishes.`, "ok");
    } catch (e) {
      toast(researchError(e), "error");
    } finally {
      setBusy(false);
      onStarted();
    }
  };

  return (
    <Card>
      <CardHeader
        title="Run the research"
        icon={<Play className="size-4" />}
        subtitle="Searches ATPS's parameters on the training sessions, picks one on the validation sessions and tests it once on the untouched out-of-sample sessions, against v1.0 and random entries. More trials find more, and are judged harder for it (the deflated Sharpe)."
      />
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <span className="mb-1 block text-xs font-medium text-ink-2">Strategy</span>
          <Segmented
            label="Strategy to research"
            value={kind}
            onChange={setKind}
            options={[
              { value: "stocks", label: "Stocks" },
              { value: "index", label: "Index" },
            ]}
          />
        </div>
        <Field label="Trials" hint={`${TRIALS.min} to ${TRIALS.max}`} error={bad ? `${TRIALS.min} to ${TRIALS.max}, a whole number` : undefined} className="w-40">
          <input className={inputClass} inputMode="numeric" value={trials} onChange={(e) => setTrials(e.target.value.replace(/[^\d]/g, ""))} aria-label="Trials" />
        </Field>
        <Button variant="primary" icon={<Play className="size-4" />} busy={busy} disabled={running || bad} onClick={start} className="mb-5">
          Run research
        </Button>
      </div>
      {running && (
        <Notice tone="accent" className="mt-1">
          <div className="flex flex-wrap justify-between gap-2">
            <span>
              Researching {kindLabel(status.kind).toLowerCase()}: {status.step || "working"}
            </span>
            <span className="num text-ink-2">
              {pct(status.progress ?? 0, 0)}
              {status.started_at ? ` · started ${istDateTime(status.started_at)}` : ""}
            </span>
          </div>
          <div className="mt-2">
            <Meter value={status.progress ?? 0} label="Research progress" />
          </div>
        </Notice>
      )}
      {status.state === "done" && (
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-2">
          The last run ({kindLabel(status.kind).toLowerCase()}) finished {status.finished_at ? istDateTime(status.finished_at) : ""}: <VerdictBadge verdict={status.verdict} />
          {status.run && (
            <Button size="sm" variant="ghost" icon={<FileText className="size-3.5" />} onClick={() => onOpenRun(status.run!)}>
              Open its report
            </Button>
          )}
        </div>
      )}
      {status.state === "failed" && (
        <Notice tone="down" className="mt-1">
          The last run ({kindLabel(status.kind).toLowerCase()}) stopped: {status.error || "no reason given"}. Start it again after the close; if it stops again, the backend's
          log says why.
        </Notice>
      )}
      {status.state === "cancelled" && <Notice className="mt-1">The last run was cancelled (the server stopped or restarted). Start it again after the close.</Notice>}
      <p className="mt-3 text-xs text-ink-3">
        A candidate must pass every gate: at least {acceptance.min_oos_trades ?? 30} out-of-sample trades, a positive average after all costs with its 90% range above
        zero, profit factor over {acceptance.pf ?? 1.5}, Sharpe over {acceptance.sharpe ?? 1}, drawdown under {acceptance.max_dd_pct ?? 10}%, most walk-forward folds
        positive, above random entries, {pct(acceptance.stable_share ?? 0.7, 0)} of its neighbours holding up, positive at double slippage, a deflated Sharpe of{" "}
        {acceptance.dsr ?? 0.95}, no look-ahead and no risk-limit breach. Then {acceptance.shadow_sessions ?? 15} sessions and {acceptance.shadow_trades ?? 30} trades
        of shadow paper, then your approval.
      </p>
    </Card>
  );
}

// --- the runs ---------------------------------------------------------------------------------------------------------

export function RunsTable({ runs, selected, onOpen }: { runs: RunSummary[]; selected: string | null; onOpen: (rid: string) => void }) {
  return (
    <Card>
      <CardHeader title="Research runs" subtitle="Newest first. Open a run to read its report." icon={<FileText className="size-4" />} />
      {!runs.length ? (
        <p className="text-sm text-ink-2">No research run yet. Start one above after the close.</p>
      ) : (
        <Table
          min={900}
          head={
            <>
              <th className={th}>When</th>
              <th className={th}>Strategy</th>
              <th className={th}>Verdict</th>
              <th className={thR}>Gates passed</th>
              <th className={thR} title="Average a trade after charges on the untouched out-of-sample sessions">
                v1.0 out of sample
              </th>
              <th className={thR} title="Average a trade after charges on the untouched out-of-sample sessions">
                Candidate out of sample
              </th>
              <th className={thR}>Trials</th>
              <th className={thR}>Sessions</th>
              <th className={th}>Source</th>
            </>
          }
        >
          {runs.map((r) => (
            <tr key={r.id} className={cx("cursor-pointer hover:bg-surface-2/60", r.id === selected && "bg-accent-soft/40")} onClick={() => onOpen(r.id)}>
              <td className={td}>
                <button
                  type="button"
                  className="num text-left font-medium text-ink hover:underline"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(r.id);
                  }}
                  aria-current={r.id === selected ? "true" : undefined}
                >
                  {r.made_at ? istDateTime(r.made_at) : r.id}
                </button>
              </td>
              <td className={cx(td, "text-ink-2")}>{kindLabel(r.kind)}</td>
              <td className={td}>
                <VerdictBadge verdict={r.verdict} />
              </td>
              <td className={tdR}>{r.gates ? `${int(r.gates_passed)} of ${int(r.gates)}` : "—"}</td>
              <td className={cx(tdR, pnlTone(r.baseline_oos_avg_r))}>{r3(r.baseline_oos_avg_r)}</td>
              <td className={cx(tdR, pnlTone(r.candidate_oos_avg_r))}>{r3(r.candidate_oos_avg_r)}</td>
              <td className={tdR}>{int(r.trials)}</td>
              <td className={tdR}>{int(r.sessions)}</td>
              <td className={cx(td, "text-ink-2")}>{r.source ? titleCase(r.source) : "—"}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

// --- the audit history ------------------------------------------------------------------------------------------------

export function AuditTable({ rows, strategies }: { rows: AuditRow[]; strategies: ResearchStrategy[] }) {
  const kindOf = new Map(strategies.map((s) => [s.strategy, kindLabel(s.kind)]));
  return (
    <Card>
      <CardHeader title="Audit history" subtitle="Every research run, stage change and decision, newest first." />
      {!rows.length ? (
        <p className="text-sm text-ink-2">Nothing yet.</p>
      ) : (
        <Table
          min={720}
          head={
            <>
              <th className={th}>When</th>
              <th className={th}>What</th>
              <th className={th}>Strategy</th>
              <th className={th}>By</th>
            </>
          }
        >
          {rows.map((a, i) => (
            <tr key={i}>
              <td className={cx(td, "num whitespace-nowrap text-ink-2")}>{istDateTime(a.at)}</td>
              <td className={cx(td, "text-ink")}>{a.what}</td>
              <td className={cx(td, "whitespace-nowrap text-ink-2")}>{a.strategy ? kindOf.get(a.strategy) || a.strategy : "—"}</td>
              <td className={cx(td, "text-ink-2")}>{a.by || "—"}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
