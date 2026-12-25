import { AlertTriangle, Bot, CheckCircle2, ChevronDown, MessageSquarePlus, Send, Trash2, User, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Markdown } from "../components/Markdown";
import { PredictionCard } from "../components/PredictionCard";
import { useFeedback } from "../components/feedback";
import { Badge, Button, Card, ErrorNote, Loading, Notice, Spinner, cx } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { getAgents, getInrPerUsd } from "../lib/cache";
import { ago, aiCost } from "../lib/format";
import { useApi, useElapsed } from "../lib/hooks";
import type { ConversationItem, PredictionReport, Step } from "../lib/types";

type Msg = { role: "user" | "assistant"; content: string; steps?: Step[] | null; report?: PredictionReport | null; stopped?: string; spend?: number; removed?: string[] };

const SUGGESTIONS = [
  "What is your outlook for the Nifty 50 over the next 5 trading days?",
  "Scan my watchlist for the coming week and tell me what stands out.",
  "How risky is Bank Nifty over the next month?",
  "How reliable are your forecasting models?",
  "Give me the technical and news picture for Reliance.",
  "Compare gold and silver for the next 30 days.",
];

const STOPPED: Record<string, string> = {
  llm_error: "The assistant could not use its AI model.",
  budget: "This agent has used its budget for the period.",
  paused: "This agent is paused.",
  max_rounds: "The assistant stopped after its maximum number of steps.",
};

export default function Assistant() {
  const { confirm, toast } = useFeedback();
  const [params, setParams] = useSearchParams();
  const agents = useApi(getAgents, []);
  const [agentId, setAgentId] = useState<string | null>(null);
  const agent = agents.data?.find((a) => a.id === agentId) || agents.data?.find((a) => a.status === "active") || agents.data?.[0];
  const convs = useApi(() => (agent ? api.conversations(agent.id).then((r) => r.conversations) : Promise.resolve([] as ConversationItem[])), [agent?.id]);
  const [convId, setConvId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [loadingConv, setLoadingConv] = useState(false);
  const [text, setText] = useState(params.get("ask") || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const elapsed = useElapsed(busy);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (params.get("ask")) {
      params.delete("ask");
      setParams(params, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs.length, busy]);

  const open = async (id: string) => {
    setConvId(id);
    setErr(null);
    setLoadingConv(true);
    try {
      const c = await api.conversation(id);
      setMsgs(c.messages.map((m) => ({ role: m.role, content: m.content, steps: m.steps, report: m.report })));
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setLoadingConv(false);
    }
  };

  const fresh = () => {
    setConvId(null);
    setMsgs([]);
    setErr(null);
  };

  const send = async (message: string) => {
    const m = message.trim();
    if (!m || !agent || busy) return;
    setText("");
    setErr(null);
    setMsgs((x) => [...x, { role: "user", content: m }]);
    setBusy(true);
    try {
      const r = await api.chat(agent.id, m, convId || undefined);
      setConvId(r.conversation_id);
      setMsgs((x) => [...x, { role: "assistant", content: r.reply, steps: r.steps, report: r.report, stopped: r.stopped, spend: r.spend_usd, removed: r.removed_numbers }]);
      if (!convId) convs.reload();
    } catch (e) {
      setErr(friendlyError(e));
      setMsgs((x) => x.slice(0, -1));
      setText(m);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: ConversationItem) => {
    if (!(await confirm({ title: "Delete this conversation?", body: `“${c.title}” and its steps will be removed. Predictions it made stay in the track record.`, confirmLabel: "Delete", danger: true }))) return;
    try {
      await api.deleteConversation(c.id);
      if (convId === c.id) fresh();
      convs.reload();
      toast("Conversation deleted.", "ok");
    } catch (e) {
      toast(friendlyError(e), "error");
    }
  };

  if (agents.error) return <ErrorNote message={agents.error} onRetry={agents.reload} />;
  if (!agents.data) return <Loading />;
  if (!agent) return <Notice>No agent yet. Create one on the Agents page.</Notice>;

  return (
    <div className="grid h-[calc(100vh-7.5rem)] min-h-[560px] gap-4 lg:grid-cols-[280px_1fr]">
      <Card pad={false} className="hidden flex-col overflow-hidden lg:flex">
        <div className="space-y-3 border-b border-line p-4">
          {agents.data.length > 1 && (
            <select value={agent.id} onChange={(e) => { setAgentId(e.target.value); fresh(); }} className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-sm" aria-label="Agent">
              {agents.data.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
          <Button className="w-full" variant="primary" icon={<MessageSquarePlus className="size-4" />} onClick={fresh}>
            New conversation
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {convs.loading && !convs.data ? (
            <Spinner className="p-3" label="Loading…" />
          ) : !convs.data?.length ? (
            <p className="p-3 text-sm text-ink-3">No conversations yet.</p>
          ) : (
            convs.data.map((c) => (
              <div key={c.id} className={cx("group flex items-center gap-1 rounded-lg", c.id === convId ? "bg-accent-soft" : "hover:bg-surface-2")}>
                <button onClick={() => open(c.id)} className="min-w-0 flex-1 px-3 py-2 text-left">
                  <div className={cx("truncate text-sm", c.id === convId ? "font-medium text-accent" : "text-ink")}>{c.title || "Conversation"}</div>
                  <div className="text-xs text-ink-3">
                    {ago(c.created_at)}
                    {c.channel !== "api" ? ` · ${c.channel}` : ""}
                  </div>
                </button>
                <button onClick={() => remove(c)} aria-label="Delete conversation" className="mr-1 rounded p-1.5 text-ink-3 opacity-0 hover:bg-down-soft hover:text-down group-hover:opacity-100 focus:opacity-100">
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </Card>

      <Card pad={false} className="flex min-h-0 flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-full bg-accent-soft text-accent">
              <Bot className="size-4" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{agent.name}</div>
              <div className="truncate text-xs text-ink-3">Supervisor with {new Set(agent.definition.role.skills.map((s) => s.split(".")[0])).size} specialist agents · paper trading only</div>
            </div>
          </div>
          <Button size="sm" variant="ghost" className="lg:hidden" icon={<MessageSquarePlus className="size-4" />} onClick={fresh}>
            New
          </Button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {loadingConv ? (
            <Loading />
          ) : !msgs.length ? (
            <div className="mx-auto max-w-2xl py-8 text-center">
              <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
                <Bot className="size-6" />
              </div>
              <h2 className="text-lg font-semibold">Ask about any Indian stock, index, gold or silver</h2>
              <p className="mt-1 text-sm text-ink-2">
                The assistant plans which specialist agents to use (market data, technicals, news, the price and direction models, risk) and explains their results. Every
                number comes from them, and any it cannot trace is removed.
              </p>
              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} className="rounded-lg border border-line px-3 py-2.5 text-left text-sm text-ink hover:border-accent hover:bg-surface-2">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            msgs.map((m, i) => <Message key={i} m={m} />)
          )}
          {busy && (
            <div className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                <Bot className="size-3.5" />
              </span>
              <div className="rounded-xl bg-surface-2 px-4 py-3">
                <Spinner label={`Working with the specialist agents… ${elapsed} s`} />
              </div>
            </div>
          )}
          <div ref={end} />
        </div>

        <div className="border-t border-line p-4">
          {err && <ErrorNote message={err} className="mb-3" />}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
            className="flex items-end gap-2"
          >
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(text);
                }
              }}
              rows={Math.min(5, Math.max(1, text.split("\n").length))}
              placeholder="Ask about a stock, index, gold or silver…  (Enter to send, Shift+Enter for a new line)"
              aria-label="Message"
              className="min-h-[42px] flex-1 resize-none rounded-lg border border-line bg-surface px-3 py-2.5 text-sm focus:border-accent focus:outline-none"
            />
            <Button type="submit" variant="primary" className="h-[42px]" icon={<Send className="size-4" />} busy={busy} disabled={!text.trim()}>
              Send
            </Button>
          </form>
          <p className="mt-2 text-xs text-ink-3">Research and paper trading only, not investment advice. Each answer spends from the agent's AI budget.</p>
        </div>
      </Card>
    </div>
  );
}

function Message({ m }: { m: Msg }) {
  if (m.role === "user")
    return (
      <div className="flex justify-end gap-3">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-xl bg-accent px-4 py-2.5 text-sm text-accent-ink">{m.content}</div>
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-3 text-ink-2">
          <User className="size-3.5" />
        </span>
      </div>
    );
  const problem = m.stopped && m.stopped !== "reply" ? STOPPED[m.stopped] : null;
  return (
    <div className="flex gap-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
        <Bot className="size-3.5" />
      </span>
      <div className="min-w-0 max-w-[92%] flex-1 space-y-3">
        {problem && (
          <div className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" />
            <div>
              <div className="font-medium">{problem}</div>
              {m.stopped === "llm_error" && (
                <div className="text-ink-2">
                  On the machine that runs the backend, sign in with <code className="rounded bg-surface px-1 font-mono text-xs">ant auth login</code> (or set an Anthropic API key), restart the backend, then ask again.
                </div>
              )}
            </div>
          </div>
        )}
        <div className="rounded-xl border border-line bg-surface px-4 py-3">
          <Markdown text={m.content} />
        </div>
        {m.report && (
          <div className="rounded-xl border border-line bg-surface px-4 py-4">
            <div className="mb-3 text-sm font-semibold">
              Prediction report · {m.report.name}
            </div>
            <PredictionCard r={m.report} compact />
          </div>
        )}
        {(m.steps?.length || m.spend !== undefined) && <Steps steps={m.steps || []} spend={m.spend} removed={m.removed} />}
      </div>
    </div>
  );
}

function Steps({ steps, spend, removed }: { steps: Step[]; spend?: number; removed?: string[] }) {
  const [open, setOpen] = useState(false);
  const rate = useApi(getInrPerUsd, []).data;
  const agents = Array.from(new Set(steps.map((s) => s.agent).filter(Boolean)));
  return (
    <div className="text-xs text-ink-2">
      <button onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1.5 hover:text-ink" aria-expanded={open}>
        <ChevronDown className={cx("size-3.5 transition-transform", open && "rotate-180")} />
        {steps.length ? `${steps.length} step${steps.length > 1 ? "s" : ""}: ${agents.join(", ")}` : "No tools used"}
        {spend !== undefined && (
          <span className="text-ink-3" title={`AI cost US$${spend.toFixed(4)}`}>
            · {aiCost(spend, rate)}
          </span>
        )}
        {removed && removed.length > 0 && <Badge tone="warn">{removed.length} untraceable number(s) removed</Badge>}
      </button>
      {open && (
        <ol className="mt-2 space-y-1.5 border-l-2 border-line pl-4">
          {steps.map((s) => (
            <li key={`${s.round}-${s.n}`} className="flex items-start gap-2">
              {s.ok === false ? <XCircle className="mt-0.5 size-3.5 shrink-0 text-down" /> : <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-up" />}
              <div className="min-w-0">
                <span className="font-medium text-ink">{s.agent || "Unknown"}</span> <span className="font-mono text-[11px]">{s.skill}</span>{" "}
                <span className="text-ink-3">
                  {Object.entries(s.args || {})
                    .map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(",") : String(v)}`)
                    .join(" · ")}
                  {s.ms !== undefined ? ` · ${(s.ms / 1000).toFixed(1)} s` : ""}
                </span>
                {s.ok === false && s.summary && <div className="text-down">{s.summary.replace(/^ERROR:\s*/, "")}</div>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
