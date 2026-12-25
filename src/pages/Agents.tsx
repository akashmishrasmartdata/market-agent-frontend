import { ArrowLeft, Bot, CalendarClock, CheckCircle2, CircleHelp, CircleSlash, PauseCircle, Play, PlayCircle, Plus, Sparkles, Wand2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useFeedback } from "../components/feedback";
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Loading, Meter, Notice, PageHeader, Row, Tabs, cx } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { forget, getInrPerUsd } from "../lib/cache";
import { aiCost, dateTime, shortSymbol } from "../lib/format";
import { useApi, useElapsed } from "../lib/hooks";
import type { Agent, Design, Requirement, Schedule } from "../lib/types";

export function AgentsList() {
  const nav = useNavigate();
  const agents = useApi(() => api.agents().then((r) => r.agents), []);
  return (
    <div>
      <PageHeader
        title="Agents"
        subtitle="Each agent is a Supervisor (the AI) with specialist agents as its skills, its own instructions, guardrails, budget, rules, watchlist and schedules."
        right={
          <Link to="/agents/new">
            <Button variant="primary" icon={<Plus className="size-4" />}>
              Design a new agent
            </Button>
          </Link>
        }
      />
      {agents.error ? (
        <ErrorNote message={agents.error} onRetry={agents.reload} />
      ) : !agents.data ? (
        <Loading />
      ) : !agents.data.length ? (
        <Card>
          <Empty title="No agents yet" action={<Link to="/agents/new"><Button variant="primary">Design one</Button></Link>}>
            Describe what it should do and the builder designs it.
          </Empty>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {agents.data.map((a) => {
            const reqs = a.definition.requirements || [];
            const done = reqs.filter((r) => r.status === "done").length;
            return (
              <button key={a.id} onClick={() => nav(`/agents/${a.id}`)} className="rounded-xl border border-line bg-surface p-5 text-left shadow-[var(--shadow)] transition-colors hover:border-accent">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
                    <Bot className="size-5" />
                  </span>
                  <Badge tone={a.status === "active" ? "up" : "neutral"}>{a.status === "active" ? "● Active" : "Paused"}</Badge>
                </div>
                <div className="mt-3 font-semibold">{a.name}</div>
                <p className="mt-1 line-clamp-3 text-sm text-ink-2">{a.definition.goal}</p>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-lg bg-surface-2 py-2">
                    <div className="text-base font-semibold text-ink">{a.definition.role.skills.length}</div>
                    <div className="text-ink-2">skills</div>
                  </div>
                  <div className="rounded-lg bg-surface-2 py-2">
                    <div className="text-base font-semibold text-ink">{a.definition.watchlist.length}</div>
                    <div className="text-ink-2">watchlist</div>
                  </div>
                  <div className="rounded-lg bg-surface-2 py-2">
                    <div className="text-base font-semibold text-ink">
                      {done}/{reqs.length}
                    </div>
                    <div className="text-ink-2">requirements done</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const STATUS: Record<Requirement["status"], { label: string; tone: "up" | "accent" | "down" | "warn"; icon: ReactNode }> = {
  done: { label: "Done", tone: "up", icon: <CheckCircle2 className="size-3" /> },
  partial: { label: "Partly", tone: "warn", icon: <CircleHelp className="size-3" /> },
  cannot: { label: "Cannot yet", tone: "down", icon: <CircleSlash className="size-3" /> },
  needs_answer: { label: "Needs an answer", tone: "accent", icon: <CircleHelp className="size-3" /> },
};

export function Requirements({ reqs }: { reqs: Requirement[] }) {
  return (
    <div className="table-wrap rounded-lg border border-line">
      <table className="w-full text-left text-sm">
        <thead className="bg-surface-2 text-xs text-ink-2">
          <tr>
            <th className="px-3 py-2 font-medium">#</th>
            <th className="px-3 py-2 font-medium">Requirement</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">How</th>
          </tr>
        </thead>
        <tbody>
          {reqs.map((r) => (
            <tr key={r.id} className="border-t border-line align-top">
              <td className="px-3 py-2.5 font-mono text-xs text-ink-2">{r.id}</td>
              <td className="px-3 py-2.5">
                <div>{r.text}</div>
                {r.covered_by.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {r.covered_by.map((c) => (
                      <span key={c} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-2">
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </td>
              <td className="px-3 py-2.5">
                <Badge tone={STATUS[r.status].tone}>
                  {STATUS[r.status].icon} {STATUS[r.status].label}
                </Badge>
              </td>
              <td className="max-w-[360px] px-3 py-2.5 text-ink-2">{r.how || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AgentDetail() {
  const { id = "" } = useParams();
  const { confirm, toast } = useFeedback();
  const a = useApi(() => api.agent(id), [id]);
  const [tab, setTab] = useState<"requirements" | "skills" | "schedules" | "budget" | "rules">("requirements");
  const [busy, setBusy] = useState(false);

  if (a.error) return <ErrorNote message={a.error} onRetry={a.reload} />;
  if (!a.data) return <Loading />;
  const d = a.data.definition;

  const toggle = async () => {
    const next = a.data!.status === "active" ? "paused" : "active";
    if (
      next === "paused" &&
      !(await confirm({ title: `Pause ${a.data!.name}?`, body: "It stops answering and its schedules stop running until you switch it back on.", confirmLabel: "Pause" }))
    )
      return;
    setBusy(true);
    try {
      a.setData(await api.updateAgent(id, { status: next }));
      forget("agents");
      toast(next === "active" ? "Agent switched on." : "Agent paused.", "ok");
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <Link to="/agents" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> All agents
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {a.data.name}
            <Badge tone={a.data.status === "active" ? "up" : "neutral"}>{a.data.status === "active" ? "● Active" : "Paused"}</Badge>
          </span>
        }
        subtitle={d.goal}
        right={
          <>
            <Link to="/assistant">
              <Button icon={<Bot className="size-4" />}>Chat with it</Button>
            </Link>
            <Button variant={a.data.status === "active" ? "secondary" : "primary"} busy={busy} onClick={toggle} icon={a.data.status === "active" ? <PauseCircle className="size-4" /> : <PlayCircle className="size-4" />}>
              {a.data.status === "active" ? "Pause" : "Switch on"}
            </Button>
          </>
        }
      />
      <Card pad={false}>
        <div className="px-5 pt-3">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "requirements", label: `Requirements (${d.requirements.length})` },
              { value: "skills", label: `Specialists & skills (${d.role.skills.length})` },
              { value: "schedules", label: `Schedules (${a.data.schedules?.length || 0})` },
              { value: "budget", label: "Budget" },
              { value: "rules", label: "Rules & guardrails" },
            ]}
          />
        </div>
        <div className="p-5">
          {tab === "requirements" && (d.requirements.length ? <Requirements reqs={d.requirements} /> : <Empty title="No numbered requirements">This agent was created without them.</Empty>)}
          {tab === "skills" && <SkillsView skills={d.role.skills} />}
          {tab === "schedules" && <SchedulesView agent={a.data} onChange={a.reload} />}
          {tab === "budget" && <BudgetView agentId={id} />}
          {tab === "rules" && (
            <div className="grid gap-8 lg:grid-cols-2">
              <div>
                <h3 className="mb-2 text-sm font-semibold">Instructions</h3>
                <ol className="list-decimal space-y-1.5 pl-5 text-sm">
                  {d.instructions.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ol>
                {d.rules.length > 0 && (
                  <>
                    <h3 className="mb-2 mt-6 text-sm font-semibold">Written rules</h3>
                    <ul className="space-y-2">
                      {d.rules.map((r) => (
                        <li key={r.id} className="rounded-lg border border-line px-3 py-2 text-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">{r.title}</span>
                            <Badge tone={r.enabled ? "up" : "neutral"}>{r.enabled ? "On" : "Off"}</Badge>
                          </div>
                          <div className="mt-0.5 text-ink-2">{r.text}</div>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold">Guardrails</h3>
                <Row label="Paper trading only">Yes, no skill can place an order</Row>
                <Row label="Lowest confidence that gives a signal">{d.guardrails.min_confidence_for_signal}</Row>
                <Row label="Default horizon">{d.default_horizon_days} trading day(s)</Row>
                <Row label="Topics it refuses">{d.guardrails.denied_topics.length ? d.guardrails.denied_topics.join(", ") : "—"}</Row>
                <p className="mt-3 rounded-lg bg-surface-2 px-3 py-2 text-xs text-ink-2">{d.guardrails.disclaimer}</p>
                <h3 className="mb-2 mt-6 text-sm font-semibold">Watchlist</h3>
                <div className="flex flex-wrap gap-1.5">
                  {d.watchlist.map((s) => (
                    <Link key={s} to={`/instrument/${encodeURIComponent(s)}`}>
                      <Badge className="hover:border-accent">{shortSymbol(s)}</Badge>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

function SkillsView({ skills }: { skills: string[] }) {
  const all = useApi(api.skills, []);
  if (all.error) return <ErrorNote message={all.error} onRetry={all.reload} />;
  if (!all.data) return <Loading />;
  const mine = new Set(skills);
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {all.data.agents.map((g) => (
        <div key={g.agent} className="rounded-lg border border-line p-4">
          <div className="mb-2 text-sm font-semibold">{g.agent}</div>
          <ul className="space-y-2">
            {g.skills.map((s) => (
              <li key={s.id} className={cx("text-sm", !mine.has(s.id) && "opacity-50")}>
                <div className="flex items-center gap-1.5">
                  {mine.has(s.id) ? <CheckCircle2 className="size-3.5 text-up" aria-label="This agent has it" /> : <CircleSlash className="size-3.5 text-ink-3" aria-label="Not given to this agent" />}
                  <span className="font-mono text-xs">{s.id}</span>
                </div>
                <div className="mt-0.5 pl-5 text-xs text-ink-2">{s.description}</div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function SchedulesView({ agent, onChange }: { agent: Agent; onChange: () => void }) {
  const { confirm, toast } = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  const list = agent.schedules || [];
  const flip = async (s: Schedule) => {
    if (!s.enabled && !(await confirm({ title: `Switch on “${s.label}”?`, body: `It runs at ${s.cron} (${s.timezone}). Every run spends from the agent's AI budget.`, confirmLabel: "Switch on" }))) return;
    setBusy(s.id);
    try {
      await api.updateSchedule(s.id, { enabled: !s.enabled });
      toast(s.enabled ? "Schedule switched off." : "Schedule switched on.", "ok");
      onChange();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  const runNow = async (s: Schedule) => {
    if (!(await confirm({ title: `Run “${s.label}” now?`, body: "The agent does the task once now; the answer is saved as a conversation. It spends from the AI budget.", confirmLabel: "Run now" }))) return;
    setBusy(s.id);
    try {
      await api.runSchedule(s.id);
      toast("Done. The answer is in the assistant's conversations.", "ok");
      onChange();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  if (!list.length) return <Empty title="No schedules">This agent only answers when asked.</Empty>;
  return (
    <div className="space-y-3">
      {list.map((s) => (
        <div key={s.id} className="rounded-lg border border-line p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <CalendarClock className="size-4 text-ink-2" />
                <span className="font-medium">{s.label}</span>
                <Badge tone={s.enabled ? "up" : "neutral"}>{s.enabled ? "On" : "Off"}</Badge>
              </div>
              <div className="mt-1 text-sm text-ink-2">
                <span className="font-mono text-xs">{s.cron}</span> · {s.timezone}
              </div>
              <div className="mt-2 max-w-3xl text-sm">{s.task}</div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" icon={<Play className="size-3.5" />} busy={busy === s.id} onClick={() => runNow(s)}>
                Run now
              </Button>
              <Button size="sm" variant={s.enabled ? "secondary" : "primary"} disabled={busy === s.id} onClick={() => flip(s)}>
                {s.enabled ? "Switch off" : "Switch on"}
              </Button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-ink-2">
            <span>Next run: {s.next_run_at ? dateTime(s.next_run_at) : "—"}</span>
            <span>Last run: {s.last_run_at ? dateTime(s.last_run_at) : "never"}</span>
            {s.last_status && <span>Last result: {s.last_status}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

function BudgetView({ agentId }: { agentId: string }) {
  const s = useApi(() => api.spend(agentId), [agentId]);
  const rate = useApi(getInrPerUsd, []).data;
  if (s.error) return <ErrorNote message={s.error} onRetry={s.reload} />;
  if (!s.data) return <Loading />;
  const d = s.data;
  const used = d.limit_usd ? d.spent_usd / d.limit_usd : 0;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="rounded-lg border border-line p-4">
        <div className="text-[13px] text-ink-2">This {d.period}'s AI budget</div>
        <div className="mt-1 text-2xl font-semibold">
          {aiCost(d.spent_usd, rate)} <span className="text-base font-normal text-ink-2">of {aiCost(d.limit_usd, rate)}</span>
        </div>
        <div className="mt-3">
          <Meter value={used} tone={used > 0.9 ? "down" : used > 0.7 ? "warn" : "accent"} label="Budget used" />
        </div>
        <div className="mt-2 text-xs text-ink-2">
          {aiCost(d.left_usd, rate)} left · since {dateTime(d.since)}
          {!d.allowed && <span className="text-down"> · spent: the agent stops until the next {d.period}</span>}
        </div>
        {rate && (
          <div className="mt-1 text-xs text-ink-3">
            Billed in US dollars (${d.spent_usd.toFixed(2)} of ${d.limit_usd.toFixed(2)}), shown at ₹{rate.toFixed(2)} per $.
          </div>
        )}
      </div>
      <div className="lg:col-span-2">
        {!d.by_use.length ? (
          <Empty title="Nothing spent yet this period" />
        ) : (
          <div className="table-wrap rounded-lg border border-line">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs text-ink-2">
                <tr>
                  <th className="px-3 py-2 font-medium">Use</th>
                  <th className="px-3 py-2 font-medium">Model</th>
                  <th className="px-3 py-2 text-right font-medium">Calls</th>
                  <th className="px-3 py-2 text-right font-medium">Tokens in / out</th>
                  <th className="px-3 py-2 text-right font-medium">Cost</th>
                </tr>
              </thead>
              <tbody className="num">
                {d.by_use.map((u, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="px-3 py-2">{u.purpose}</td>
                    <td className="px-3 py-2 text-ink-2">{u.model}</td>
                    <td className="px-3 py-2 text-right">{u.calls}</td>
                    <td className="px-3 py-2 text-right">
                      {u.input_tokens.toLocaleString("en-IN")} / {u.output_tokens.toLocaleString("en-IN")}
                    </td>
                    <td className="px-3 py-2 text-right font-medium" title={`US$${u.cost_usd.toFixed(4)}`}>
                      {aiCost(u.cost_usd, rate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// --- the builder ------------------------------------------------------------------------------------------------------

export function AgentBuilder() {
  const nav = useNavigate();
  const { toast } = useFeedback();
  const [req, setReq] = useState("");
  const [design, setDesign] = useState<Design | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"design" | "create" | null>(null);
  const rate = useApi(getInrPerUsd, []).data;
  const [err, setErr] = useState<string | null>(null);
  const elapsed = useElapsed(busy === "design");

  const run = async () => {
    setBusy("design");
    setErr(null);
    try {
      const given = Object.entries(answers)
        .map(([question, a]) => ({ question, answer: a === "__custom" ? (custom[question] || "").trim() : a }))
        .filter((x) => x.answer);
      const d = await api.design(req, given);
      setDesign(d);
      setAnswers(Object.fromEntries(d.questions.map((q) => [q.question, q.recommended])));
      setCustom({});
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  const create = async () => {
    if (!design?.definition) return;
    setBusy("create");
    try {
      const a = await api.createAgent(design.definition, design.schedules);
      forget("agents");
      toast(`${a.name} is created.`, "ok");
      nav(`/agents/${a.id}`);
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <Link to="/agents" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> All agents
      </Link>
      <PageHeader title="Design a new agent" subtitle="Describe what the agent should do in plain words. The builder splits it into numbered requirements, picks the specialist agents, and asks about anything unclear." />
      <Card>
        <label htmlFor="req" className="text-sm font-medium">
          What should the agent do?
        </label>
        <textarea
          id="req"
          value={req}
          onChange={(e) => setReq(e.target.value)}
          rows={5}
          placeholder="e.g. Every weekday at 8:45 IST, predict Nifty 50 and Bank Nifty for the day, scan my banking stocks for the week, and warn me when risk is high. Never give a signal below high confidence."
          className="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm focus:border-accent focus:outline-none"
        />
        <div className="mt-3 flex items-center gap-3">
          <Button variant="primary" icon={<Wand2 className="size-4" />} busy={busy === "design"} disabled={req.trim().length < 3} onClick={run}>
            {design ? "Redesign with my answers" : "Design it"}
          </Button>
          {busy === "design" && <span className="text-sm text-ink-2">The builder is thinking… {elapsed} s</span>}
        </div>
        {err && <ErrorNote message={err} className="mt-4" />}
      </Card>

      {design && (
        <div className="mt-6 space-y-6">
          {design.questions.length > 0 && (
            <Card>
              <CardHeader title="A few questions" subtitle="Pick an option (the builder's recommendation is chosen) or write your own answer, then redesign." icon={<CircleHelp className="size-4" />} />
              <div className="space-y-5">
                {design.questions.map((q) => (
                  <fieldset key={q.question}>
                    <legend className="mb-2 text-sm font-medium">{q.question}</legend>
                    <div className="space-y-1.5">
                      {[...q.options, "__custom"].map((o) => (
                        <label key={o} className={cx("flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm", answers[q.question] === o ? "border-accent bg-accent-soft" : "border-line hover:bg-surface-2")}>
                          <input type="radio" name={q.question} checked={answers[q.question] === o} onChange={() => setAnswers((a) => ({ ...a, [q.question]: o }))} className="mt-1" />
                          {o === "__custom" ? (
                            <input
                              value={custom[q.question] || ""}
                              onChange={(e) => {
                                setCustom((c) => ({ ...c, [q.question]: e.target.value }));
                                setAnswers((a) => ({ ...a, [q.question]: "__custom" }));
                              }}
                              placeholder="Your own answer"
                              className="flex-1 bg-transparent focus:outline-none"
                            />
                          ) : (
                            <span className="flex-1">
                              {o} {o === q.recommended && <Badge tone="accent" className="ml-1">Recommended</Badge>}
                            </span>
                          )}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="What the builder understood" subtitle={design.understanding.summary} icon={<Sparkles className="size-4" />} />
            <Requirements reqs={design.understanding.requirements} />
            {design.issues.length > 0 && (
              <Notice tone="warn" className="mt-4">
                <div className="font-medium">Left out or changed</div>
                <ul className="mt-1 list-disc pl-5">
                  {design.issues.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </Notice>
            )}
          </Card>

          {design.definition && (
            <Card>
              <CardHeader
                title={design.definition.name}
                subtitle={design.definition.goal}
                right={
                  <Button variant="primary" icon={<Plus className="size-4" />} busy={busy === "create"} disabled={!design.ready} onClick={create} title={design.ready ? undefined : "Answer the questions first"}>
                    Create this agent
                  </Button>
                }
              />
              <div className="grid gap-6 lg:grid-cols-2">
                <div>
                  <Row label="Specialist skills">{design.definition.role.skills.length}</Row>
                  <Row label="Watchlist">{design.definition.watchlist.map((s) => shortSymbol(s)).join(", ") || "—"}</Row>
                  <Row label="Lowest confidence for a signal">{design.definition.guardrails.min_confidence_for_signal}</Row>
                  <Row label="Budget">
                    {aiCost(design.definition.budget.limit_usd, rate)} per {design.definition.budget.period}
                    {rate ? <span className="text-ink-3"> (US${design.definition.budget.limit_usd})</span> : null}
                  </Row>
                </div>
                <div>
                  <div className="mb-2 text-sm font-medium">Schedules</div>
                  {design.schedules.length ? (
                    <ul className="space-y-2 text-sm">
                      {design.schedules.map((s) => (
                        <li key={s.label} className="rounded-lg border border-line px-3 py-2">
                          <div className="font-medium">{s.label}</div>
                          <div className="text-xs text-ink-2">
                            <span className="font-mono">{s.cron}</span> · {s.timezone}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-ink-2">None: it answers when asked.</p>
                  )}
                </div>
              </div>
              {!design.ready && <p className="mt-4 text-sm text-ink-2">Answer the questions above and redesign to create it.</p>}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
