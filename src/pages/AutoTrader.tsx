// The autonomous intraday paper trader: start / pause / kill it, watch its positions, decisions and the Nifty 500 scan,
// read every trade's review and each day's report, replay a past day, and change its settings and risk limits.
// Paper trading only; the rules decide in code, the AI only advises.
import { Activity, AlertTriangle, Bot, History, LogOut, Pause, Pencil, Play, Plus, Power, RotateCcw, Save, ShieldAlert, Square, Trash2, X } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AtpsCard, QualityChip, QualityScore, ResearchGateNotice } from "../components/atps";
import { useFeedback } from "../components/feedback";
import { PaperRunTab } from "../components/paperrun";
import {
  Checks,
  OutcomeBadge,
  PlanBadge,
  GapBadge,
  QualityBadge,
  SideBadge,
  Toggle,
  TradeDrawer,
  instrumentLabel,
  istDateTime,
  istTime,
  minutesBetween,
  pnlTone,
  rText,
  rs,
  stageLabel,
} from "../components/trading";
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Meter, Notice, PageHeader, Segmented, Stat, Tabs, cx, inputClass } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { ago, pct, signed } from "../lib/format";
import { desk, type ReplayVsLive, type ScoreRow, type TraderSpeed } from "../lib/desk";
import { useApi, useEvery } from "../lib/hooks";
import type { Decision, PlanSettings, ReplayRun, RiskConfig, TraderLive, TraderSettings, TradingAgent, TradingDay, TradingEvent, TradingTrade } from "../lib/types";

const STORE = "mi-autotrader";
type Tab = "positions" | "decisions" | "watchlist" | "trades" | "activity" | "days" | "run" | "replays" | "settings";

const STATUS: Record<TradingAgent["status"], { label: string; tone: "up" | "down" | "neutral" | "warn" | "accent" }> = {
  running: { label: "Running", tone: "up" },
  paused: { label: "Paused", tone: "warn" },
  stopped: { label: "Stopped", tone: "neutral" },
  killed: { label: "Kill switch on", tone: "down" },
};

const REGIME: Record<string, string> = { bullish: "Bullish", bearish: "Bearish", sideways: "Sideways", volatile: "Volatile", uncertain: "Uncertain" };

const th = "px-3 py-2 font-medium";
const thR = "px-3 py-2 text-right font-medium";
const td = "px-3 py-2";
const tdR = "num px-3 py-2 text-right";

function Table({ head, children, min = 760 }: { head: ReactNode; children: ReactNode; min?: number }) {
  return (
    <div className="table-wrap">
      <table className="w-full text-left text-sm" style={{ minWidth: min }}>
        <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
          <tr>{head}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

// --- the page ----------------------------------------------------------------------------------------------------------

export default function AutoTrader() {
  const { toast } = useFeedback();
  const list = useApi(() => api.traders(), []);
  const [selected, setSelected] = useState<string | null>(() => localStorage.getItem(STORE));
  const agents = list.data?.agents || [];
  const id = agents.find((a) => a.id === selected)?.id || agents[0]?.id || null;
  const [creating, setCreating] = useState(false);

  const create = async () => {
    setCreating(true);
    try {
      const a = await api.createTrader({ name: agents.length ? `Intraday paper trader ${agents.length + 1}` : "Intraday paper trader" });
      localStorage.setItem(STORE, a.id);
      setSelected(a.id);
      list.reload();
      toast("Trader created. Check its settings, then start it, or replay a past day first.", "ok");
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Auto trader"
        subtitle="Trades your strategies on the stocks and indices each one is set to (Strategies page), with paper money only. The rules decide in code; the AI only advises."
        right={
          <div className="flex items-center gap-2">
            {agents.length > 1 && (
              <select
                aria-label="Trader"
                className={cx(inputClass.replace("w-full ", ""), "w-56")}
                value={id || ""}
                onChange={(e) => {
                  setSelected(e.target.value);
                  localStorage.setItem(STORE, e.target.value);
                }}
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}
            <Link to="/strategies">
              <Button>Strategies</Button>
            </Link>
            <Link to="/learning">
              <Button>Learning</Button>
            </Link>
            {agents.length > 0 && (
              <Button icon={<Plus className="size-4" />} busy={creating} onClick={create}>
                New trader
              </Button>
            )}
          </div>
        }
      />
      <ResearchGateNotice />
      {list.loading && !list.data && <Loading />}
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}
      {list.data && !agents.length && (
        <Card>
          <Empty
            title="No trader yet"
            icon={<Bot className="size-5" />}
            action={
              <Button variant="primary" icon={<Plus className="size-4" />} busy={creating} onClick={create}>
                Create the trader
              </Button>
            }
          >
            It starts with ₹10,00,000 of paper money, risks 0.5% a trade, stops for the day at a 2% loss and squares off by 15:20. You can change all of it
            before starting, and replay a past day to see how it would have traded.
          </Empty>
        </Card>
      )}
      {id && <TraderView key={id} id={id} liveProblem={list.data?.live_problem || null} onChanged={list.refresh} onDeleted={() => { setSelected(null); localStorage.removeItem(STORE); list.reload(); }} />}
    </div>
  );
}

function TraderView({ id, liveProblem, onChanged, onDeleted }: { id: string; liveProblem: string | null; onChanged: () => void; onDeleted: () => void }) {
  const { toast, confirm } = useFeedback();
  const agent = useApi(() => api.trader(id), [id]);
  const a = agent.data;
  const live = a?.live || null;
  useEvery(agent.refresh, a?.running ? 4000 : 30000);
  const [tab, setTab] = useState<Tab>("positions");
  const [mode, setMode] = useState("live");
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const replays = useApi(() => api.replays(id), [id]);
  const runs = replays.data?.runs || [];
  const replayActive = runs.some((r) => r.status === "loading" || r.status === "running");
  useEvery(replays.refresh, replayActive ? 2000 : 60000);

  const control = async (action: "start" | "pause" | "resume" | "stop" | "kill") => {
    if (action === "stop" || action === "kill") {
      const n = live?.positions.length || 0;
      const ok = await confirm({
        title: action === "kill" ? "Turn on the kill switch?" : "Stop the trader?",
        body:
          action === "kill"
            ? `Every open position${n ? ` (${n})` : ""} is closed at the market now, and no new trade is taken until you resume it.`
            : `Every open position${n ? ` (${n})` : ""} is closed at the market and the trader stops scanning.`,
        confirmLabel: action === "kill" ? "Kill switch" : "Stop",
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(action);
    try {
      const r = await api.traderControl(id, action);
      const closed = r.closed ? ` ${r.closed} position(s) closed.` : "";
      const left = r.still_open?.length
        ? ` ${r.still_open.length} still open at Upstox (${r.still_open[0].symbol}: ${r.still_open[0].why}); it keeps trying while the kill switch is on.`
        : "";
      const said: Record<string, string> = {
        start: "Started. It trades only in market hours (new trades 09:20–15:10).",
        pause: "Paused: no new trades; open positions are still managed to their exits.",
        resume: "Resumed. The kill switch and any suspension are cleared.",
        stop: `Stopped.${closed}`,
        kill: `Kill switch on.${closed}${left}`,
      };
      toast(said[action], left ? "error" : action === "kill" ? "info" : "ok");
      agent.refresh();
      onChanged();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: `Delete “${a?.name}”?`,
      body: "Its trades, reports and activity are deleted too. Strategies and what was learned stay.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteTrader(id);
      toast("Trader deleted.", "ok");
      onDeleted();
    } catch (e) {
      toast(friendlyError(e), "error");
    }
  };

  if (agent.loading && !a) return <Loading />;
  if (agent.error && !a) return <ErrorNote message={agent.error} onRetry={agent.reload} />;
  if (!a) return null;
  const st = STATUS[a.status];
  const modeOptions = [{ value: "live", label: "Live paper trading" }, ...runs.filter((r) => r.status === "done" || r.status === "cancelled" || r.status === "failed").map((r) => ({ value: `replay:${r.id}`, label: `Replay of ${r.day}` }))];
  const showMode = tab === "trades" || tab === "activity" || tab === "days" || tab === "decisions";

  return (
    <>
      {liveProblem && (
        <Notice tone="warn" icon={<AlertTriangle className="size-4" />}>
          Live trading cannot start: {liveProblem}. Replays of past days still work.
        </Notice>
      )}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-ink">{a.name}</h2>
              <Badge tone={st.tone}>{st.label}</Badge>
              {live?.paused && a.status === "running" && <Badge tone="warn">Paused</Badge>}
              {live?.broker && <Badge tone={live.broker.live ? "down" : "neutral"} title={live.broker.note}>{live.broker.live ? "REAL ORDERS (Upstox)" : "Paper broker"}</Badge>}
              {a.running && live && (
                <Badge
                  tone={live.price_feed?.live ? "up" : "neutral"}
                  title={
                    live.price_feed?.live
                      ? `Prices pushed by Upstox's live feed: ${live.price_feed.instruments} instruments, ${live.price_feed.hot} with a position or order (each trade is checked at once).`
                      : live.price_feed?.error
                        ? `The live feed is not connected (${live.price_feed.error}); prices are asked for every few seconds until it is back.`
                        : `Prices are asked for every ${a.settings.monitor_seconds} seconds.`
                  }
                >
                  {live.price_feed?.live ? "Live prices" : `Prices every ${a.settings.monitor_seconds} s`}
                </Badge>
              )}
              {a.running && <span className="text-xs text-ink-3">updated {istTime(live?.now, true)} IST</span>}
            </div>
            <div className="mt-1 text-sm text-ink-2">
              {a.settings.trade_stocks ? "Nifty 500 stocks" : "No stocks"}
              {a.settings.index.enabled ? ` · ${a.settings.index.underlyings.join(" / ")} ${a.settings.index.instrument === "options" ? "options" : "futures"}` : ""} · {a.settings.direction === "both" ? "long and short" : `${a.settings.direction} only`} ·{" "}
              {a.settings.strategies.length} strategies · AI {a.settings.llm_mode === "off" ? "off" : a.settings.llm_mode === "hybrid" ? "advises morning and evening" : "also notes every trade"}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(a.status === "stopped" || a.status === "paused") && !(a.status === "paused" && a.running) && (
              <Button variant="primary" icon={<Play className="size-4" />} busy={busy === "start"} disabled={!!liveProblem} onClick={() => control("start")}>
                Start
              </Button>
            )}
            {a.status === "running" && !live?.paused && (
              <Button icon={<Pause className="size-4" />} busy={busy === "pause"} onClick={() => control("pause")}>
                Pause
              </Button>
            )}
            {(a.status === "paused" || a.status === "killed" || !!live?.suspended) && (
              <Button icon={<RotateCcw className="size-4" />} busy={busy === "resume"} onClick={() => control("resume")}>
                Resume
              </Button>
            )}
            {(a.status === "running" || a.status === "paused") && (
              <Button icon={<Square className="size-4" />} busy={busy === "stop"} onClick={() => control("stop")}>
                Stop
              </Button>
            )}
            {a.status !== "killed" && (a.status === "running" || a.status === "paused") && (
              <Button variant="danger" icon={<Power className="size-4" />} busy={busy === "kill"} onClick={() => control("kill")}>
                Kill switch
              </Button>
            )}
            {a.status === "stopped" && (
              <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={remove} aria-label="Delete the trader">
                Delete
              </Button>
            )}
          </div>
        </div>
        {live?.suspended && (
          <Notice tone="warn" className="mt-4" icon={<AlertTriangle className="size-4" />}>
            No new trades today: {live.suspended.reason}. Open positions are still managed. Resume clears it.
          </Notice>
        )}
        {live?.outlook?.stance === "cautious" && (
          <Notice tone="warn" className="mt-4">
            <span className="font-medium">AI outlook: cautious</span>, so every trade is half size today. {live.outlook.summary}
          </Notice>
        )}
        {live?.last_error && <LastProblem text={live.last_error} at={live.last_error_at} />}
        {Object.keys(live?.scan?.history_missing || {}).length > 0 && (
          <Notice tone="warn" className="mt-4" icon={<AlertTriangle className="size-4" />}>
            At the last scan,{" "}
            {Object.entries(live!.scan.history_missing!)
              .map(([name, n]) => `${name} on ${n} ${n === 1 ? "instrument" : "instruments"}`)
              .join(", ")}{" "}
            had no earlier days' bars (Upstox refused them or they are still loading), so their longer charts (such as the
            1-hour trend) could not be read and they could not signal there. They are fetched again within 5 minutes.
          </Notice>
        )}
        {live?.trading_blocked && (
          <Notice tone="down" className="mt-4" icon={<ShieldAlert className="size-4" />}>
            New trades blocked by the safety engine: {live.trading_blocked}. Open positions are still managed.{" "}
            <Link to="/control" className="font-medium underline">
              Control room
            </Link>
          </Notice>
        )}
        {!!live?.caution?.length && (
          <Notice tone="warn" className="mt-4">
            Caution: {live.caution.join("; ")}. New trades are smaller until it clears.
          </Notice>
        )}
        {live?.reconciled && live.reconciled.ok === false && (
          <Notice tone="down" className="mt-4">
            The broker's positions and the trader's book differ ({live.reconciled.note || "see the activity log"}); new trades are halted until it is checked.
          </Notice>
        )}
        <Kpis a={a} live={live} />
        {live && <Meters live={live} />}
      </Card>

      <Card pad={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
          <Tabs<Tab>
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "positions", label: `Positions${live?.positions.length || live?.swing?.positions.length ? ` (${(live?.positions.length || 0) + (live?.swing?.positions.length || 0)})` : ""}` },
              { value: "decisions", label: "Decisions" },
              { value: "watchlist", label: "Scan" },
              { value: "trades", label: "Trades" },
              { value: "activity", label: "Activity" },
              { value: "days", label: "Daily reports" },
              { value: "run", label: "Paper run" },
              { value: "replays", label: `Replays${replayActive ? " ●" : ""}` },
              { value: "settings", label: "Settings" },
            ]}
          />
          {showMode && modeOptions.length > 1 && (
            <select aria-label="Which trading" className={cx(inputClass.replace("w-full ", ""), "w-56")} value={mode} onChange={(e) => setMode(e.target.value)}>
              {modeOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="pt-4">
          {tab === "positions" && <Positions agentId={id} live={live} running={a.running} onChanged={agent.refresh} onOpen={setOpen} />}
          {tab === "decisions" && <Decisions id={id} mode={mode} running={a.running} />}
          {tab === "watchlist" && <Watchlist id={id} running={a.running} speed={live?.speed} />}
          {tab === "trades" && <Trades id={id} mode={mode} onOpen={setOpen} running={a.running} />}
          {tab === "activity" && <ActivityTab id={id} mode={mode} running={a.running} />}
          {tab === "days" && <Days id={id} mode={mode} />}
          {tab === "run" && <PaperRunTab id={id} running={a.running} />}
          {tab === "replays" && (
            <Replays
              id={id}
              runs={runs}
              loading={replays.loading && !replays.data}
              onStarted={replays.reload}
              onShow={(r, t) => {
                setMode(`replay:${r.id}`);
                setTab(t);
              }}
            />
          )}
          {tab === "settings" && (
            <Settings
              agent={a}
              onSaved={(n) => {
                agent.setData(n);
                onChanged();
              }}
            />
          )}
        </div>
      </Card>
      {open && <TradeDrawer tradeId={open} onClose={() => setOpen(null)} />}
    </>
  );
}

// --- numbers at the top ------------------------------------------------------------------------------------------------

function Kpis({ a, live }: { a: TradingAgent; live: TraderLive | null }) {
  if (!live) {
    return (
      <div className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
        <Stat label="Paper capital" value={rs(a.settings.risk.capital, 0)} />
        <Stat label="Trades so far" value={a.totals?.trades ?? 0} sub={a.totals?.trades ? `${a.totals.wins} won` : undefined} />
        <Stat label="Net so far" value={<span className={pnlTone(a.totals?.net)}>{rs(a.totals?.net ?? 0, 0)}</span>} sub="live paper trades, after charges" />
        <Stat label="Last day" value={a.last_day?.report ? <span className={pnlTone(a.last_day.report.net)}>{rs(a.last_day.report.net, 0)}</span> : "—"} sub={a.last_day?.day} />
      </div>
    );
  }
  const r = live.regime;
  const dayPct = live.day_start_equity ? (100 * (live.day_pnl || 0)) / live.day_start_equity : null;
  // realized is every closed trade since the trader began; booked today = today's P&L less what is still open
  const bookedToday = live.day_pnl == null ? null : live.day_pnl - (live.unrealized || 0);
  return (
    <div className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-3 lg:grid-cols-6">
      <Stat label="Equity" value={rs(live.equity, 0)} sub={`cash ${rs(live.capital, 0)}`} />
      <Stat label="Today" value={<span className={pnlTone(live.day_pnl)}>{rs(live.day_pnl, 0)}</span>} sub={dayPct === null ? undefined : `${signed(dayPct, 2)}%`} />
      <Stat
        label="Booked today"
        value={<span className={pnlTone(bookedToday)}>{rs(bookedToday, 0)}</span>}
        sub={`open ${rs(live.unrealized, 0)} · all time ${rs(live.realized, 0)}`}
      />
      <Stat label="Trades today" value={live.meters.trades_today.used ?? 0} sub={`${live.positions.length} open`} />
      <Stat
        label="Market"
        value={r?.regime ? REGIME[r.regime] || r.regime : "—"}
        sub={
          [r?.vix ? `India VIX ${r.vix.value.toFixed(2)}${r.vix.change_pct !== null ? ` (${signed(r.vix.change_pct, 1)}%)` : ""}` : r?.why, live.regime?.tags?.length ? live.regime.tags.join(" · ") : null]
            .filter(Boolean)
            .join(" · ")
        }
        title={r?.why}
      />
      <Stat
        label="AI outlook"
        value={live.outlook ? (live.outlook.stance === "cautious" ? "Cautious" : "Normal") : "—"}
        sub={live.llm ? `${live.llm.calls} AI call${live.llm.calls === 1 ? "" : "s"} today` : "not asked yet"}
        title={live.outlook?.summary}
      />
    </div>
  );
}

function Meters({ live }: { live: TraderLive }) {
  const m = live.meters;
  const items: { label: string; used: number; limit: number; text: string }[] = [
    { label: "Daily loss", used: m.daily_loss.used || 0, limit: m.daily_loss.limit || 1, text: `${rs(m.daily_loss.used || 0, 0)} of ${rs(m.daily_loss.limit, 0)}` },
    { label: "Drawdown", used: Math.max(0, -(m.drawdown.pct || 0)), limit: m.drawdown.limit_pct || 1, text: `${(m.drawdown.pct || 0).toFixed(2)}% (limit −${m.drawdown.limit_pct}%)` },
    { label: "Open positions", used: m.open_positions.used || 0, limit: m.open_positions.limit || 1, text: `${m.open_positions.used} of ${m.open_positions.limit}` },
    { label: "Trades today", used: m.trades_today.used || 0, limit: m.trades_today.limit || 1, text: `${m.trades_today.used} of ${m.trades_today.limit}` },
    { label: "Losses in a row", used: m.losses_in_a_row.used || 0, limit: m.losses_in_a_row.limit || 1, text: `${m.losses_in_a_row.used} of ${m.losses_in_a_row.limit}` },
    { label: "Capital in use", used: m.capital_in_use.used || 0, limit: m.capital_in_use.limit || 1, text: `${rs(m.capital_in_use.used, 0)}` },
  ];
  return (
    <div className="mt-5 grid gap-x-6 gap-y-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((it) => {
        const v = it.used / it.limit;
        return (
          <div key={it.label}>
            <div className="mb-1 flex justify-between text-[13px]">
              <span className="text-ink-2">{it.label}</span>
              <span className="num text-ink">{it.text}</span>
            </div>
            <Meter value={v} tone={v >= 0.9 ? "down" : v >= 0.6 ? "warn" : "accent"} label={it.label} />
          </div>
        );
      })}
    </div>
  );
}

// --- tabs -------------------------------------------------------------------------------------------------------------

function NotRunning({ what }: { what: string }) {
  return (
    <div className="px-5 pb-5">
      <Empty title="The trader is not running" icon={<Activity className="size-5" />}>
        {what}
      </Empty>
    </div>
  );
}

function Positions({ agentId, live, running, onChanged, onOpen }: { agentId: string; live: TraderLive | null; running: boolean; onChanged: () => void; onOpen: (id: string) => void }) {
  const { toast, confirm } = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ id: string; stop: string; target: string } | null>(null);
  const [move, setMove] = useState<{ id: string; limit: string } | null>(null);
  const [mark, setMark] = useState<{ id: string; price: string } | null>(null);
  if (!running || !live) return <NotRunning what="Open positions show here, with their price, stop, target and P&L, every few seconds while it runs." />;
  const act = async <T,>(key: string, fn: () => Promise<T>, ok: string, warning?: (r: T) => string | undefined) => {
    setBusy(key);
    try {
      const r = await fn();
      const w = warning?.(r);
      toast(w ? `${ok} Note: ${w}.` : ok, w ? "info" : "ok");
      onChanged();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  const exit = async (id: string, symbol: string, fraction: number) => {
    const yes = await confirm({
      title: fraction >= 1 ? `Close ${symbol} now?` : `Close half of ${symbol} now?`,
      body: fraction >= 1 ? "The whole position is closed at the market." : "Half the position (in whole lots) is booked at the market; the rest keeps its stop and target.",
      confirmLabel: fraction >= 1 ? "Close" : "Close half",
      danger: fraction >= 1,
    });
    if (yes) await act(`exit:${id}:${fraction}`, () => desk.exitTrade(agentId, id, fraction), fraction >= 1 ? `${symbol} closed.` : `Half of ${symbol} closed.`);
  };
  const markClosed = async (id: string, symbol: string, price: number) => {
    const yes = await confirm({
      title: `Mark ${symbol} closed at ₹${price.toLocaleString("en-IN")}?`,
      body: "Only if you already closed it in Upstox. No order is sent: the trade is booked closed here at this price, and its stop order at Upstox is cancelled.",
      confirmLabel: "Mark closed",
      danger: true,
    });
    if (yes) await act(`mark:${id}`, () => desk.markClosedInUpstox(agentId, id, price), `${symbol} marked closed.`, (r) => r.warning).then(() => setMark(null));
  };
  const pending = live.pending || [];
  const waiting = live.waiting || [];
  const swing = live.swing;
  const nothing = !live.positions.length && !pending.length && !waiting.length && !swing?.positions.length && !swing?.orders.length;
  return (
    <div className="space-y-6 pb-2">
      {nothing && (
        <div className="px-5 pb-3">
          <Empty title="No open positions">{live.counts.signals ? `${live.counts.signals} signals so far today; see Decisions for why each was taken or not.` : "Waiting for a strategy's signal."}</Empty>
        </div>
      )}
      {!!live.positions.length && (
        <Table
          min={1080}
          head={
            <>
              <th className={cx(th, "pl-5")}>Instrument</th>
              <th className={th}>Strategy</th>
              <th className={thR}>Qty</th>
              <th className={thR}>Entry</th>
              <th className={thR}>Price</th>
              <th className={thR}>Stop</th>
              <th className={thR}>Target</th>
              <th className={thR}>P&amp;L</th>
              <th className={thR}>Now</th>
              <th className={thR}>Time</th>
              <th className={cx(thR, "pr-5")}>Actions</th>
            </>
          }
        >
          {live.positions.map((p) => (
            <Fragment key={p.id}>
              <tr>
                <td className={cx(td, "pl-5")}>
                  <div className="flex items-center gap-2">
                    <button className="font-medium text-ink hover:underline" onClick={() => onOpen(p.id)}>
                      {p.symbol}
                    </button>
                    <SideBadge side={p.side} />
                    <PlanBadge plan={p.plan} />
                    {p.broker === "upstox" && (
                      <Badge tone="warn" title="A real position: its exit, part exits and stop go to Upstox, whatever the settings say now">
                        at Upstox
                      </Badge>
                    )}
                    {p.stop_order && <Badge title="A stop-loss order rests at the broker">stop at broker</Badge>}
                  </div>
                  {p.exit_error && (
                    <div className="max-w-md text-xs text-down" title={p.exit_error}>
                      Not closed at Upstox yet: {p.exit_error}
                    </div>
                  )}
                  <div className="text-xs text-ink-3">
                    {instrumentLabel(p.instrument)}
                    {p.underlying !== p.symbol ? ` · on ${p.underlying} ${p.watch_price ? rs(p.watch_price) : ""}` : ""}
                    {p.partials?.length ? ` · ${p.partials.reduce((x, y) => x + y.qty, 0)} of ${p.qty0} booked early` : p.scale_out ? ` · books ${Math.round(p.scale_out.fraction * 100)}% at ${p.scale_out.at_r}R` : ""}
                  </div>
                  {(p.plan?.last || p.plan?.notes?.length) && (
                    <div className="max-w-md truncate text-xs text-ink-3" title={p.plan.last?.why || p.plan.notes?.join("; ")}>
                      {p.plan.last ? `Plan: ${p.plan.last.why}` : `Plan: ${p.plan.notes?.join("; ")}`}
                    </div>
                  )}
                </td>
                <td className={cx(td, "text-ink-2")}>{p.strategy}</td>
                <td className={tdR}>{p.qty}</td>
                <td className={tdR}>{rs(p.entry)}</td>
                <td className={tdR}>{rs(p.price)}</td>
                <td className={tdR}>
                  {rs(p.stop)}
                  {p.plan?.stop_r !== undefined && p.plan.stop_r !== null && p.plan.stop_r > -0.99 && (
                    <div className="text-xs text-ink-3">{p.plan.stop_r < 0.04 ? `at ${rText(p.plan.stop_r)}` : p.plan.stop_r < 0.3 ? "break-even" : `locks ${rText(p.plan.stop_r)}`}</div>
                  )}
                </td>
                <td className={tdR}>
                  {rs(p.target)}
                  {p.plan?.target_r ? <div className="text-xs text-ink-3">1:{p.plan.target_r}</div> : null}
                </td>
                <td className={cx(tdR, "font-medium", pnlTone(p.pnl))}>{rs(p.pnl, 0)}</td>
                <td className={cx(tdR, pnlTone(p.r_now))}>{rText(p.r_now)}</td>
                <td className={cx(tdR, "text-ink-2")}>
                  {p.minutes} min{p.max_hold ? ` / ${p.max_hold}` : ""}
                </td>
                <td className={cx(tdR, "pr-5")}>
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} aria-label={`Change the stop or target of ${p.symbol}`} onClick={() => setEdit(edit?.id === p.id ? null : { id: p.id, stop: String(p.stop), target: String(p.target) })}>
                      Modify
                    </Button>
                    <Button size="sm" variant="ghost" busy={busy === `exit:${p.id}:0.5`} onClick={() => exit(p.id, p.symbol, 0.5)}>
                      Half
                    </Button>
                    <Button size="sm" icon={<LogOut className="size-3.5" />} busy={busy === `exit:${p.id}:1`} onClick={() => exit(p.id, p.symbol, 1)}>
                      Exit
                    </Button>
                    {p.broker === "upstox" && (
                      <Button size="sm" variant="ghost" onClick={() => setMark(mark?.id === p.id ? null : { id: p.id, price: String(p.price ?? p.entry) })}>
                        Closed in Upstox
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
              {mark?.id === p.id && (
                <tr>
                  <td colSpan={11} className="bg-surface-2 px-5 py-3">
                    <div className="flex flex-wrap items-end gap-3">
                      <Field label={`Price it was closed at in Upstox (${p.symbol})`}>
                        <input type="number" step="0.05" className={cx(inputClass.replace("w-full ", ""), "w-36")} value={mark.price} onChange={(e) => setMark({ ...mark, price: e.target.value })} />
                      </Field>
                      <Button variant="primary" busy={busy === `mark:${p.id}`} disabled={!(Number(mark.price) > 0)} onClick={() => markClosed(p.id, p.symbol, Number(mark.price))}>
                        Mark closed
                      </Button>
                      <Button variant="ghost" onClick={() => setMark(null)}>
                        Cancel
                      </Button>
                      <span className="text-xs text-ink-3">For a position you closed in Upstox yourself. The average price is in Upstox's order book.</span>
                    </div>
                  </td>
                </tr>
              )}
              {edit?.id === p.id && (
                <tr>
                  <td colSpan={11} className="bg-surface-2 px-5 py-3">
                    <div className="flex flex-wrap items-end gap-3">
                      <Field label={`New stop (on ${p.underlying})`}>
                        <input type="number" step="0.05" className={cx(inputClass.replace("w-full ", ""), "w-36")} value={edit.stop} onChange={(e) => setEdit({ ...edit, stop: e.target.value })} />
                      </Field>
                      <Field label="New target">
                        <input type="number" step="0.05" className={cx(inputClass.replace("w-full ", ""), "w-36")} value={edit.target} onChange={(e) => setEdit({ ...edit, target: e.target.value })} />
                      </Field>
                      <Button
                        variant="primary"
                        busy={busy === `modify:${p.id}`}
                        onClick={() =>
                          act(
                            `modify:${p.id}`,
                            () => desk.modifyTrade(agentId, p.id, { stop: Number(edit.stop) || undefined, target: Number(edit.target) || undefined }),
                            `${p.symbol}: stop and target changed.`,
                            (r) => r.warning,
                          ).then(() => setEdit(null))
                        }
                      >
                        Save
                      </Button>
                      <Button variant="ghost" onClick={() => setEdit(null)}>
                        Cancel
                      </Button>
                      <span className="text-xs text-ink-3">The stop must stay on the losing side of the price and the target on the winning side.</span>
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </Table>
      )}

      {!!pending.length && (
        <section>
          <h3 className="px-5 pb-2 text-sm font-semibold text-ink">
            {pending.every((o) => o.trigger != null) ? "Stop entries waiting" : pending.some((o) => o.trigger != null) ? "Waiting entries" : "Resting limit orders"}
          </h3>
          {pending.some((o) => o.trigger != null) && (
            <p className="-mt-1 px-5 pb-2 text-xs text-ink-3">A stop entry goes in at the market once the price crosses the confirmation candle&apos;s high (breaks its low for a sale). Nothing waits at the broker.</p>
          )}
          <Table
            min={860}
            head={
              <>
                <th className={cx(th, "pl-5")}>Instrument</th>
                <th className={th}>Strategy</th>
                <th className={thR}>Qty</th>
                <th className={thR}>Enters at</th>
                <th className={thR}>Stop</th>
                <th className={thR}>Target</th>
                <th className={thR}>Expires</th>
                <th className={cx(thR, "pr-5")}>Actions</th>
              </>
            }
          >
            {pending.map((o) => (
              <tr key={o.order_id}>
                <td className={cx(td, "pl-5")}>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">{o.symbol}</span>
                    <SideBadge side={o.side} />
                    {o.broker === "upstox" && <Badge tone="warn" title="A real order resting at Upstox">at Upstox</Badge>}
                  </div>
                  {!!o.filled && <div className="text-xs text-ink-3">{o.filled} of {o.qty} filled so far</div>}
                  {o.cancel_error && (
                    <div className="max-w-md text-xs text-down" title={o.cancel_error}>
                      Not cancelled at Upstox yet: {o.cancel_error}
                    </div>
                  )}
                </td>
                <td className={cx(td, "text-ink-2")}>{o.strategy}</td>
                <td className={tdR}>{o.qty}</td>
                <td className={tdR}>
                  {move?.id === o.order_id ? (
                    <input type="number" step="0.05" aria-label="New limit price" className={cx(inputClass.replace("w-full ", ""), "w-28 text-right")} value={move.limit} onChange={(e) => setMove({ ...move, limit: e.target.value })} />
                  ) : o.trigger != null ? (
                    <span title={`Stop entry: in at the market once ${o.underlying}'s price ${o.side === "long" ? "crosses above" : "breaks below"} this`}>
                      {o.side === "long" ? "above" : "below"} {rs(o.trigger)}
                      {o.underlying !== o.symbol && <span className="block text-xs text-ink-3">on {o.underlying}</span>}
                    </span>
                  ) : (
                    `limit ${rs(o.limit)}`
                  )}
                </td>
                <td className={tdR}>{rs(o.stop)}</td>
                <td className={tdR}>{rs(o.target)}</td>
                <td className={cx(tdR, "text-ink-2")}>{istTime(o.expires)}</td>
                <td className={cx(tdR, "pr-5")}>
                  <div className="flex justify-end gap-1">
                    {move?.id === o.order_id ? (
                      <>
                        <Button size="sm" variant="primary" busy={busy === `move:${o.order_id}`} onClick={() => act(`move:${o.order_id}`, () => desk.modifyOrder(agentId, o.order_id, Number(move.limit)), "Limit price changed.").then(() => setMove(null))}>
                          Save
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setMove(null)}>
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <>
                        {o.trigger == null && (
                          <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setMove({ id: o.order_id, limit: String(o.limit) })}>
                            Move
                          </Button>
                        )}
                        <Button size="sm" icon={<X className="size-3.5" />} busy={busy === `cancel:${o.order_id}`} onClick={() => act(`cancel:${o.order_id}`, () => desk.cancelOrder(agentId, o.order_id), "Order cancelled.")}>
                          Cancel
                        </Button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        </section>
      )}

      {!!waiting.length && (
        <section>
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pb-2">
            <h3 className="text-sm font-semibold text-ink">Next in line</h3>
            <span className="text-xs text-ink-3">Signals that passed every check, best first: a free slot goes to the top one, and each is dropped if the price runs away or time is up</span>
          </div>
          <Table
            min={940}
            head={
              <>
                <th className={cx(th, "pl-5")}>Instrument</th>
                <th className={th}>Strategy</th>
                <th className={thR}>Expected</th>
                <th className={thR}>Win chance</th>
                <th className={thR}>Target</th>
                <th className={th}>Waiting because</th>
                <th className={cx(thR, "pr-5")}>Until</th>
              </>
            }
          >
            {waiting.map((w, i) => (
              <tr key={`${w.symbol}:${w.strategy}:${w.side}`}>
                <td className={cx(td, "pl-5")}>
                  <div className="flex items-center gap-2">
                    <span className="w-5 text-xs tabular-nums text-ink-3">{i + 1}</span>
                    <span className="font-medium text-ink">{w.symbol}</span>
                    <SideBadge side={w.side} />
                    {w.grade && <Badge tone={w.grade === "A" ? "up" : w.grade === "C" ? "warn" : "neutral"}>Grade {w.grade}</Badge>}
                  </div>
                </td>
                <td className={cx(td, "text-ink-2")}>{w.strategy}</td>
                <td className={cx(tdR, pnlTone(w.expected_r))}>{rText(w.expected_r)}</td>
                <td className={tdR} title={w.basis ? `From ${w.basis}` : "An estimate from the setup's quality (no record yet)"}>
                  {w.win_chance != null ? pct(w.win_chance, 0) : "—"}
                  <div className="text-xs text-ink-3">{w.basis || "setup quality"}</div>
                </td>
                <td className={tdR}>{w.target_r != null ? `1:${w.target_r}` : "—"}</td>
                <td className={cx(td, "max-w-xs text-ink-2")}>{w.why || "—"}</td>
                <td className={cx(tdR, "pr-5 text-ink-2")}>{w.until ? istTime(w.until) : "—"}</td>
              </tr>
            ))}
          </Table>
        </section>
      )}

      {swing && (swing.enabled || swing.positions.length > 0 || swing.orders.length > 0) && (
        <section>
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pb-2">
            <h3 className="text-sm font-semibold text-ink">Swing positions (held for days, delivery)</h3>
            <span className="text-xs text-ink-3">
              {rs(swing.notional, 0)} held of {swing.settings.capital_pct}% of capital · open P&amp;L <span className={pnlTone(swing.mtm)}>{rs(swing.mtm, 0)}</span>
              {swing.last_check?.day ? ` · last evening check ${swing.last_check.day}${swing.last_check.checked !== undefined ? ` (${swing.last_check.checked} stocks)` : ""}` : " · checked each evening after the close"}
            </span>
          </div>
          {swing.last_check?.error && (
            <Notice tone="down" className="mx-5 mb-3">
              Last swing check failed: {swing.last_check.error}
            </Notice>
          )}
          {swing.positions.length ? (
            <Table
              min={900}
              head={
                <>
                  <th className={cx(th, "pl-5")}>Stock</th>
                  <th className={th}>Strategy</th>
                  <th className={thR}>Qty</th>
                  <th className={thR}>Entry</th>
                  <th className={thR}>Last</th>
                  <th className={thR}>Stop</th>
                  <th className={thR}>Target</th>
                  <th className={thR}>P&amp;L</th>
                  <th className={thR}>Days</th>
                  <th className={cx(thR, "pr-5")}>Actions</th>
                </>
              }
            >
              {swing.positions.map((p) => (
                <tr key={p.id}>
                  <td className={cx(td, "pl-5 font-medium text-ink")}>
                    <button className="hover:underline" onClick={() => onOpen(p.id)}>
                      {p.symbol}
                    </button>
                  </td>
                  <td className={cx(td, "text-ink-2")}>{p.strategy}</td>
                  <td className={tdR}>{p.qty}</td>
                  <td className={tdR}>{rs(p.entry)}</td>
                  <td className={tdR}>{rs(p.last)}</td>
                  <td className={tdR}>{rs(p.cur_stop)}</td>
                  <td className={tdR}>{rs(p.target)}</td>
                  <td className={cx(tdR, "font-medium", pnlTone(p.pnl))}>{rs(p.pnl, 0)}</td>
                  <td className={cx(tdR, "text-ink-2")}>{p.days ?? "—"}</td>
                  <td className={cx(tdR, "pr-5")}>
                    <Button size="sm" icon={<LogOut className="size-3.5" />} busy={busy === `exit:${p.id}:1`} onClick={() => exit(p.id, p.symbol, 1)}>
                      Exit
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="px-5 text-sm text-ink-3">No swing position open.</p>
          )}
          {swing.orders.length > 0 && (
            <ul className="mx-5 mt-3 divide-y divide-line rounded-lg border border-line">
              {swing.orders.map((o) => (
                <li key={`${o.kind}:${o.symbol}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span>
                    <Badge tone={o.kind === "entry" ? "accent" : "neutral"}>{o.kind === "entry" ? "Buy at next open" : "Sell at next open"}</Badge>{" "}
                    <span className="font-medium text-ink">{o.symbol}</span>
                    <span className="text-ink-2">
                      {o.kind === "entry" ? ` · ${o.strategy_name} · stop ${rs(o.stop)} · target ${rs(o.target)}` : ` · ${o.why}`}
                    </span>
                  </span>
                  {o.kind === "entry" && (
                    <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} busy={busy === `swing:${o.symbol}`} onClick={() => act(`swing:${o.symbol}`, () => desk.cancelSwingOrder(agentId, o.symbol), `Swing buy of ${o.symbol} cancelled.`)}>
                      Cancel
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function Scorecard({ rows }: { rows: ScoreRow[] }) {
  return (
    <table className="w-full max-w-3xl text-[13px]">
      <thead className="text-left text-xs text-ink-2">
        <tr>
          <th className="py-1 pr-3 font-medium">Engine</th>
          <th className="py-1 pr-3 font-medium">What it said</th>
          <th className="py-1 font-medium">Result</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.analysis} className="border-t border-line">
            <td className="py-1.5 pr-3 text-ink-2">{r.analysis}</td>
            <td className="py-1.5 pr-3 text-ink">{r.result}</td>
            <td className="py-1.5">{r.ok === null ? <span className="text-ink-3">—</span> : r.ok ? <Badge tone="up">pass</Badge> : <Badge tone="down">fail</Badge>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Decisions({ id, mode, running }: { id: string; mode: string; running: boolean }) {
  const liveMode = mode === "live" && running;
  const live = useApi(() => api.traderDecisions(id), [id], liveMode);
  useEvery(live.refresh, 5000, liveMode);
  const past = useApi(() => api.traderEvents(id, { mode, limit: 500 }), [id, mode], !liveMode);
  const [filter, setFilter] = useState<"all" | "taken" | "rejected">("all");
  const [openRow, setOpenRow] = useState<number | null>(null);

  const rows: Decision[] = useMemo(() => {
    if (liveMode) return live.data?.decisions || [];
    return (past.data?.events || [])
      .filter((e) => e.kind === "reject" || e.kind === "entry")
      .map((e): Decision => {
        const data = (e.data || {}) as { stage?: string; checks?: Decision["checks"] };
        return {
          at: Date.parse(e.at) / 1000,
          strategy_id: "",
          strategy_name: e.message.split(" long on ")[0].split(" short on ")[0],
          symbol: e.symbol || "",
          side: e.message.includes(" short ") ? "short" : "long",
          timeframe: "",
          result: e.kind === "entry" ? "taken" : "rejected",
          reason: e.kind === "entry" ? e.message : e.message.split(": ").slice(1).join(": "),
          stage: data.stage,
          checks: data.checks || undefined,
        };
      });
  }, [liveMode, live.data, past.data]);
  const shown = rows.filter((r) => filter === "all" || (filter === "taken" ? r.result === "taken" : r.result !== "taken"));
  const loading = liveMode ? live.loading && !live.data : past.loading && !past.data;
  const error = liveMode ? live.error : past.error;
  if (mode === "live" && !running && !past.data?.events.some((e) => e.kind === "reject" || e.kind === "entry") && !loading)
    return <NotRunning what="Every signal shows here: taken or rejected, at which check, and how long the decision took." />;
  return (
    <div>
      <div className="flex items-center justify-between gap-3 px-5 pb-3">
        <Segmented<"all" | "taken" | "rejected">
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: `All (${rows.length})` },
            { value: "taken", label: `Taken (${rows.filter((r) => r.result === "taken").length})` },
            { value: "rejected", label: `Not taken (${rows.filter((r) => r.result !== "taken").length})` },
          ]}
        />
        <span className="text-xs text-ink-3">Signals that were not taken are still followed to see whether skipping them was right.</span>
      </div>
      {loading && <Loading />}
      {error && <ErrorNote message={error} className="mx-5 mb-5" />}
      {!loading && !shown.length && (
        <div className="px-5 pb-5">
          <Empty title="No decisions yet">Signals show here as the strategies fire.</Empty>
        </div>
      )}
      {!!shown.length && (
        <Table
          min={860}
          head={
            <>
              <th className={cx(th, "pl-5")}>Time</th>
              <th className={th}>Signal</th>
              <th className={th}>Decision</th>
              <th className={th}>Stopped at</th>
              <th className={th}>Why</th>
              <th className={cx(thR, "pr-5")}>{liveMode ? "Decided in" : ""}</th>
            </>
          }
        >
          {shown.slice(0, 300).map((d, i) => (
            <Fragment key={i}>
              <tr className={cx(d.checks?.length || d.scorecard?.length || d.quality ? "cursor-pointer hover:bg-surface-2" : "")} onClick={() => (d.checks?.length || d.scorecard?.length || d.quality) && setOpenRow(openRow === i ? null : i)}>
                <td className={cx(td, "num pl-5 text-ink-2")}>{istTime(d.at)}</td>
                <td className={td}>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">{d.symbol}</span>
                    <SideBadge side={d.side} />
                  </div>
                  <div className="text-xs text-ink-3">{d.strategy_name}</div>
                </td>
                <td className={td}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={d.result === "taken" ? "up" : d.result === "order" ? "accent" : d.result === "duplicate" ? "neutral" : d.stage === "watchlist" ? "accent" : "warn"}>
                      {d.result === "taken" ? "Taken" : d.result === "order" ? (d.trigger != null ? "Stop entry placed" : "Limit order placed") : d.result === "duplicate" ? "Already handled" : d.stage === "watchlist" ? "Watchlist only" : "Not taken"}
                    </Badge>
                    {d.quality && <QualityChip q={d.quality} />}
                  </div>
                </td>
                <td className={cx(td, "text-ink-2")}>{d.result === "taken" || d.result === "order" ? "—" : stageLabel(d.stage)}</td>
                <td className={cx(td, "max-w-[420px] text-ink-2")}>
                  {d.result === "taken" && liveMode
                    ? `${d.qty} ${d.instrument === "option" ? `× ${d.traded}` : ""} at ${rs(d.price)} · 1:${d.rr?.toFixed(1)}${d.size_factor && d.size_factor < 1 ? ` · size × ${d.size_factor.toFixed(2)}` : ""}`
                    : d.result === "order" && liveMode
                      ? d.trigger != null
                        ? `in once the price ${d.side === "long" ? "crosses above" : "breaks below"} ${rs(d.trigger)} · 1:${d.rr?.toFixed(1)}`
                        : `limit ${rs(d.limit)} · 1:${d.rr?.toFixed(1)}`
                      : d.reason}
                </td>
                <td className={cx(tdR, "pr-5 text-ink-2")}>{d.latency_ms !== undefined ? `${d.latency_ms.toFixed(0)} ms` : ""}</td>
              </tr>
              {openRow === i && (
                <tr>
                  <td colSpan={6} className="space-y-3 bg-surface-2 px-5 py-3">
                    {d.quality ? <QualityScore q={d.quality} /> : null}
                    {d.scorecard?.length ? <Scorecard rows={d.scorecard} /> : null}
                    {d.tags?.length ? <div className="text-xs text-ink-2">Market tags: {d.tags.join(", ")}</div> : null}
                    {d.checks?.length ? <Checks checks={d.checks} /> : null}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </Table>
      )}
    </div>
  );
}

/** ms below a second, else seconds. */
function dur(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** How fast the trader is: bar end → decision, the scan's parts, models scored vs trained, where the bars came from. */
function Speed({ sp }: { sp: TraderSpeed }) {
  if (!sp.scans) return null;
  const sc = sp.scan;
  const parts = [
    ["prices", sc.quotes_ms],
    ["bars", sc.bars_ms],
    ["strategies", sc.rules_ms],
    ["models", sc.models_wait_ms],
    ["decide", sc.decide_ms],
  ].filter(([, v]) => v !== null && v !== undefined) as [string, number][];
  const d = sp.signal_delay_s;
  const m = sp.models;
  const b = sp.bars;
  return (
    <div className="mx-5 mb-4 grid gap-4 rounded-lg border border-line px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
      <Stat
        label="Bar end → decision"
        title="How long after a bar's last minute each of today's signals was decided (median; p95 = 95 of 100 were faster)."
        value={d.median === null ? "—" : `${d.median.toFixed(1)} s`}
        sub={d.n ? `p95 ${d.p95?.toFixed(1) ?? "—"} s · ${d.n} signal${d.n === 1 ? "" : "s"} today` : "no signal yet today"}
      />
      <Stat
        label="Scan"
        title={`Median of the last ${sp.scans} scans. Each starts right after a minute ends, once its candle is in.`}
        value={dur(sc.total_ms)}
        sub={
          <>
            {sc.late_s !== null && sc.late_s !== undefined ? `starts ${sc.late_s.toFixed(1)} s after the minute` : `${sp.scans} scans`}
            {parts.length > 0 && <div className="whitespace-normal text-xs text-ink-3">{parts.map(([k, v]) => `${k} ${dur(v)}`).join(" · ")}</div>}
          </>
        }
      />
      <Stat
        label="Direction models"
        title="Trained once a day per stock and bar size, then each new bar is scored with that model. Trained every bar if the model server cannot keep models."
        value={m.scored || m.trained ? `${m.scored} scored · ${m.trained} trained` : "—"}
        sub={m.scored || m.trained ? `scoring ${dur(m.scored_ms)} · training ${dur(m.trained_ms)}` : "none asked yet"}
      />
      <Stat
        label="Bars"
        title="1-minute bars: the live feed's finished minutes (each arrives within a second) or Upstox's candle API asked again (about 20 s late). The feed's minutes are checked against the API's every 10 minutes."
        value={b ? `${b.from_feed} feed · ${b.over_rest} API` : "API only"}
        sub={
          b
            ? `${b.minutes_checked} minutes checked${b.minutes_differed ? `, ${b.minutes_differed} differed` : ""}${b.feed_missed ? `, ${b.feed_missed} missed by the feed` : ""}`
            : "the live feed is not connected"
        }
      />
    </div>
  );
}

function Watchlist({ id, running, speed }: { id: string; running: boolean; speed?: TraderSpeed }) {
  const w = useApi(() => api.traderWatchlist(id), [id], running);
  useEvery(w.refresh, 15000, running);
  const [all, setAll] = useState(false);
  if (!running) return <NotRunning what="The two-stage scan shows here: every Nifty 500 stock priced each minute, ranked by an opportunity score, and the shortlist the strategies check." />;
  if (w.loading && !w.data) return <Loading />;
  if (w.error) return <ErrorNote message={w.error} className="mx-5 mb-5" onRetry={w.reload} />;
  const rows = w.data?.rows || [];
  const scan = (w.data?.scan || {}) as TraderLive["scan"];
  const shown = all ? rows : rows.filter((r) => !r.reject).slice(0, 40);
  if (!rows.length)
    return (
      <div className="px-5 pb-5">
        <Empty title="No scan yet">The scan runs in market hours, every minute.</Empty>
      </div>
    );
  return (
    <div>
      {speed && <Speed sp={speed} />}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 text-sm text-ink-2">
        <span>
          {scan.priced ?? rows.length} of {scan.members ?? rows.length} priced at {istTime(scan.at, true)}
          {scan.breadth !== undefined && scan.breadth !== null ? ` · ${pct(scan.breadth, 0)} above yesterday's close` : ""}
          {scan.shortlist?.length ? ` · shortlist: ${scan.shortlist.join(", ")}` : ""}
        </span>
        <Toggle on={all} onChange={setAll} label="Show filtered-out stocks" />
      </div>
      <Table
        min={980}
        head={
          <>
            <th className={cx(th, "pl-5")}>Stock</th>
            <th className={thR}>Score</th>
            <th className={th}>Bias</th>
            <th className={thR}>Price</th>
            <th className={thR}>Today</th>
            <th className={thR}>From VWAP</th>
            <th className={thR}>Volume vs usual</th>
            <th className={thR}>Move / ATR</th>
            <th className={thR}>Spread</th>
            <th className={cx(th, "pr-5")}>{all ? "Filtered out" : "Sector today"}</th>
          </>
        }
      >
        {shown.map((r) => (
          <tr key={r.symbol} className={r.reject ? "text-ink-3" : ""}>
            <td className={cx(td, "pl-5")}>
              <div className="font-medium text-ink">{r.symbol}</div>
              <div className="max-w-[200px] truncate text-xs text-ink-3">{r.industry}</div>
            </td>
            <td className={cx(tdR, "font-medium")}>{r.score.toFixed(0)}</td>
            <td className={td}>{r.bias ? <SideBadge side={r.bias} /> : <span className="text-ink-3">—</span>}</td>
            <td className={tdR}>{rs(r.ltp)}</td>
            <td className={cx(tdR, pnlTone(r.change_pct))}>{r.change_pct === undefined ? "—" : `${signed(r.change_pct, 2)}%`}</td>
            <td className={tdR}>{r.vwap_dist_pct === null || r.vwap_dist_pct === undefined ? "—" : `${signed(r.vwap_dist_pct, 2)}%`}</td>
            <td className={tdR}>{r.rvol_day ? `${r.rvol_day.toFixed(1)}×` : "—"}</td>
            <td className={tdR}>{r.move_atr === null || r.move_atr === undefined ? "—" : r.move_atr.toFixed(1)}</td>
            <td className={tdR}>{r.spread_bps === null || r.spread_bps === undefined ? "—" : `${r.spread_bps.toFixed(1)} bps`}</td>
            <td className={cx(td, "pr-5 text-ink-2")}>{all && r.reject ? r.reject : r.sector_change_pct === null || r.sector_change_pct === undefined ? "—" : `${signed(r.sector_change_pct, 2)}%`}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function Trades({ id, mode, onOpen, running }: { id: string; mode: string; onOpen: (id: string) => void; running: boolean }) {
  const t = useApi(() => api.traderTrades(id, { mode, limit: 300 }), [id, mode]);
  useEvery(t.refresh, 10000, running && mode === "live");
  if (t.loading && !t.data) return <Loading />;
  if (t.error) return <ErrorNote message={t.error} className="mx-5 mb-5" onRetry={t.reload} />;
  const rows: TradingTrade[] = t.data?.trades || [];
  if (!rows.length)
    return (
      <div className="px-5 pb-5">
        <Empty title="No trades yet">{mode === "live" ? "Paper trades show here with their review. Replay a past day to see some now." : "This replay took no trades."}</Empty>
      </div>
    );
  const closed = rows.filter((r) => r.status === "closed");
  const net = closed.reduce((s, r) => s + (r.net || 0), 0);
  const wins = closed.filter((r) => (r.net || 0) > 0).length;
  return (
    <div>
      <div className="flex flex-wrap gap-x-6 gap-y-1 px-5 pb-3 text-sm text-ink-2">
        <span>
          {rows.length} trades · {closed.length} closed
        </span>
        <span>
          Net <span className={cx("num font-medium", pnlTone(net))}>{rs(net, 0)}</span>
        </span>
        <span>Won {closed.length ? pct(wins / closed.length, 0) : "—"}</span>
        <span>Click a trade for its review: what was right, what went wrong, and why it was taken.</span>
        <Link to="/trades" className="text-accent hover:underline">
          Every day's trades: Trade history
        </Link>
      </div>
      <Table
        min={1000}
        head={
          <>
            <th className={cx(th, "pl-5")}>Entry</th>
            <th className={th}>Instrument</th>
            <th className={th}>Strategy</th>
            <th className={thR}>Qty</th>
            <th className={thR}>Entry price</th>
            <th className={thR}>Exit price</th>
            <th className={th}>Exit</th>
            <th className={thR}>Net</th>
            <th className={thR}>R</th>
            <th className={cx(th, "pr-5")}>Review</th>
          </>
        }
      >
        {rows.map((r) => (
          <tr key={r.id} className="cursor-pointer hover:bg-surface-2" onClick={() => onOpen(r.id)}>
            <td className={cx(td, "num pl-5 text-ink-2")}>{mode === "live" ? istDateTime(r.entry_time) : istTime(r.entry_time)}</td>
            <td className={td}>
              <div className="flex items-center gap-2">
                <span className="font-medium text-ink">{r.symbol}</span>
                <SideBadge side={r.side} />
              </div>
              <div className="text-xs text-ink-3">{instrumentLabel(r.instrument)}</div>
            </td>
            <td className={cx(td, "text-ink-2")}>{r.strategy}</td>
            <td className={tdR}>{r.qty}</td>
            <td className={tdR}>{rs(r.entry_price)}</td>
            <td className={tdR}>{r.exit_price === null ? "—" : rs(r.exit_price)}</td>
            <td className={cx(td, "text-ink-2")}>
              {r.status === "open" ? <Badge tone="accent">Open</Badge> : r.exit_reason}
              {r.status === "closed" && <div className="text-xs text-ink-3">{minutesBetween(r.entry_time, r.exit_time)} min</div>}
            </td>
            <td className={cx(tdR, "font-medium", pnlTone(r.net))}>{r.net === null ? "—" : rs(r.net, 0)}</td>
            <td className={cx(tdR, pnlTone(r.r))}>{rText(r.r)}</td>
            <td className={cx(td, "pr-5")}>
              <div className="flex flex-wrap gap-1">
                <OutcomeBadge outcome={r.outcome} />
                <QualityBadge quality={r.quality} />
                <GapBadge t={r} />
              </div>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

const KINDS: { value: string; label: string }[] = [
  { value: "all", label: "All" },
  { value: "entry", label: "Entries" },
  { value: "exit", label: "Exits" },
  { value: "manage", label: "Plan" },
  { value: "reject", label: "Not taken" },
  { value: "risk", label: "Risk" },
  { value: "learn", label: "Learning" },
  { value: "ai", label: "AI" },
  { value: "system", label: "System" },
];
const KIND_TONE: Record<string, "up" | "down" | "neutral" | "warn" | "accent"> = { entry: "accent", exit: "neutral", manage: "warn", reject: "neutral", risk: "down", learn: "up", ai: "accent", system: "neutral", error: "down" };

function ActivityTab({ id, mode, running }: { id: string; mode: string; running: boolean }) {
  const [kind, setKind] = useState("all");
  const ev = useApi(() => api.traderEvents(id, { mode, kind: kind === "all" ? undefined : kind, limit: 300 }), [id, mode, kind]);
  useEvery(ev.refresh, 8000, running && mode === "live");
  const rows: TradingEvent[] = ev.data?.events || [];
  return (
    <div>
      <div className="overflow-x-auto px-5 pb-3">
        <Segmented size="sm" value={kind} onChange={setKind} options={KINDS} />
      </div>
      {ev.loading && !ev.data && <Loading />}
      {ev.error && <ErrorNote message={ev.error} className="mx-5 mb-5" onRetry={ev.reload} />}
      {ev.data && !rows.length && (
        <div className="px-5 pb-5">
          <Empty title="Nothing here yet">What the trader does shows here as it happens.</Empty>
        </div>
      )}
      <ul className="divide-y divide-line border-t border-line">
        {rows.map((e) => (
          <li key={e.id} className="flex items-start gap-3 px-5 py-2.5 text-sm">
            <span className="num w-24 shrink-0 text-ink-3">{mode === "live" ? istDateTime(e.at) : istTime(e.at)}</span>
            <Badge tone={KIND_TONE[e.kind] || "neutral"} className="shrink-0">
              {KINDS.find((k) => k.value === e.kind)?.label || e.kind}
            </Badge>
            <span className="min-w-0 text-ink">{e.message}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Days({ id, mode }: { id: string; mode: string }) {
  const d = useApi(() => api.traderDays(id, mode), [id, mode]);
  if (d.loading && !d.data) return <Loading />;
  if (d.error) return <ErrorNote message={d.error} className="mx-5 mb-5" onRetry={d.reload} />;
  const days = d.data?.days || [];
  if (!days.length)
    return (
      <div className="px-5 pb-5">
        <Empty title="No reports yet">A report is written after each session closes: what went right and wrong, by strategy, and what to change.</Empty>
      </div>
    );
  return (
    <div className="space-y-4 px-5 pb-5">
      {days.map((day) => (
        <DayReport key={`${day.mode}${day.day}`} day={day} />
      ))}
    </div>
  );
}

function DayReport({ day }: { day: TradingDay }) {
  const r = day.report;
  if (!r)
    return (
      <div className="rounded-lg border border-line p-4 text-sm text-ink-2">
        {day.day}: the session is still going (started with {rs(day.start_equity, 0)}).
      </div>
    );
  const shadow = r.shadow_outcomes || {};
  const hit = shadow["target first"] || 0;
  const missed = shadow["not target first"] || 0;
  const shadowTotal = hit + missed;
  return (
    <div className="rounded-lg border border-line">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-ink">{day.day}</span>
          <Badge>{REGIME[r.regime] || r.regime} market</Badge>
          {(r as { suspended?: string }).suspended && <Badge tone="warn">stopped early</Badge>}
        </div>
        <span className={cx("num text-lg font-semibold", pnlTone(r.net))}>{rs(r.net, 0)}</span>
      </div>
      <div className="grid grid-cols-2 gap-4 px-4 py-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Trades" value={r.trades} sub={`${r.wins} won · ${r.losses} lost`} />
        <Stat label="Win rate" value={r.win_rate === null ? "—" : pct(r.win_rate, 0)} />
        <Stat label="Average" value={<span className={pnlTone(r.avg_r)}>{rText(r.avg_r)}</span>} sub="per trade, in risk units" />
        <Stat label="Charges" value={rs(r.charges, 0)} sub={r.gross !== null ? `gross ${rs(r.gross, 0)}` : undefined} />
        <Stat label="Signals" value={r.signals} sub={Object.entries(r.rejected_by_stage).map(([k, n]) => `${n} ${stageLabel(k).toLowerCase()}`).join(" · ") || undefined} />
        <Stat label="Decision speed" value={r.latency_ms ? `${r.latency_ms.toFixed(0)} ms` : "—"} sub="median, signal to order" />
      </div>
      <div className="grid gap-5 border-t border-line px-4 py-3 lg:grid-cols-2">
        <div>
          <div className="mb-1.5 text-[13px] font-medium text-ink">By strategy</div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-line">
              {Object.entries(r.by_strategy).map(([name, s]) => (
                <tr key={name}>
                  <td className="py-1.5 text-ink">{name}</td>
                  <td className="num py-1.5 text-right text-ink-2">{s.trades} trade{s.trades === 1 ? "" : "s"}</td>
                  <td className="num py-1.5 text-right text-ink-2">{s.win_rate === null ? "—" : pct(s.win_rate, 0)}</td>
                  <td className={cx("num py-1.5 text-right", pnlTone(s.avg_r))}>{rText(s.avg_r)}</td>
                  <td className={cx("num py-1.5 text-right font-medium", pnlTone(s.net))}>{rs(s.net, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(r.best || r.worst) && (
            <div className="mt-2 text-sm text-ink-2">
              {r.best && (
                <div>
                  Best: {r.best.symbol} ({r.best.strategy}) <span className="num text-up">{rs(r.best.net, 0)}</span>
                </div>
              )}
              {r.worst && (
                <div>
                  Worst: {r.worst.symbol} ({r.worst.strategy}) <span className="num text-down">{rs(r.worst.net, 0)}</span>
                </div>
              )}
            </div>
          )}
        </div>
        <div>
          {!!r.top_rejections.length && (
            <>
              <div className="mb-1.5 text-[13px] font-medium text-ink">Why signals were not taken</div>
              <ul className="space-y-1 text-sm text-ink-2">
                {r.top_rejections.slice(0, 5).map((x, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className="min-w-0">{x.reason}</span>
                    <span className="num shrink-0">{x.count}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {shadowTotal > 0 && (
            <div className="mt-3 text-sm text-ink-2">
              <p>
                <span className="font-medium text-ink">Skipped signals, followed afterwards:</span> {hit} of {shadowTotal} would have reached the target before the stop
                {hit / shadowTotal < 0.34 ? ", so skipping most of them was right" : ", so some good trades were missed"}.
              </p>
              {Object.keys(shadow).some((k) => k.startsWith("saved by") || k.startsWith("missed by")) && (
                <ul className="mt-1 space-y-0.5">
                  {Array.from(new Set(Object.keys(shadow).filter((k) => / by /.test(k)).map((k) => k.split(" by ")[1]))).map((stage) => (
                    <li key={stage}>
                      {stageLabel(stage)}: saved {shadow[`saved by ${stage}`] || 0} losing trade{shadow[`saved by ${stage}`] === 1 ? "" : "s"}, missed {shadow[`missed by ${stage}`] || 0} winning
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
      {(r.went_right.length > 0 || r.went_wrong.length > 0) && (
        <div className="grid gap-5 border-t border-line px-4 py-3 lg:grid-cols-2">
          <div>
            <div className="mb-1.5 text-[13px] font-medium text-ink">What went right</div>
            <ul className="space-y-1 text-sm text-ink-2">
              {r.went_right.slice(0, 6).map((x, i) => (
                <li key={i}>
                  {x.text} {x.count > 1 && <span className="text-ink-3">×{x.count}</span>}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="mb-1.5 text-[13px] font-medium text-ink">What went wrong</div>
            <ul className="space-y-1 text-sm text-ink-2">
              {r.went_wrong.slice(0, 6).map((x, i) => (
                <li key={i}>
                  {x.text} {x.count > 1 && <span className="text-ink-3">×{x.count}</span>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {day.llm_review && (
        <div className="border-t border-line px-4 py-3 text-sm">
          <div className="mb-1 font-medium text-ink">AI review of the day</div>
          <p className="text-ink-2">{day.llm_review.summary}</p>
          {!!day.llm_review.for_tomorrow?.length && (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-ink-2">
              {day.llm_review.for_tomorrow.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// --- replays ----------------------------------------------------------------------------------------------------------

function lastWeekday(): string {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000);
  d.setUTCDate(d.getUTCDate() - 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function Replays({ id, runs, loading, onStarted, onShow }: { id: string; runs: ReplayRun[]; loading: boolean; onStarted: () => void; onShow: (r: ReplayRun, tab: Tab) => void }) {
  const { toast } = useFeedback();
  const [day, setDay] = useState(lastWeekday);
  const [symbols, setSymbols] = useState("");
  const [index, setIndex] = useState(true);
  const [models, setModels] = useState(false);
  const [busy, setBusy] = useState(false);
  const [compare, setCompare] = useState<string | null>(null);
  const active = runs.some((r) => r.status === "loading" || r.status === "running");
  const start = async () => {
    setBusy(true);
    try {
      const list = symbols
        .split(/[\s,]+/)
        .map((s) => s.trim().toUpperCase().replace(/\.NS$/, ""))
        .filter(Boolean);
      await api.startReplay(id, { day, symbols: list, index, models });
      toast("Replay started. It loads the day's 1-minute bars, then trades them minute by minute.", "ok");
      onStarted();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5 px-5 pb-5">
      <div className="rounded-lg border border-line p-4">
        <div className="mb-3 text-sm text-ink-2">
          Trades a past day with this trader's settings and strategies, one minute at a time, seeing only what it would have seen then. The results are kept apart from live
          paper trading and count less in learning.
        </div>
        <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
          <Field label="Day">
            <input type="date" className={inputClass} value={day} max={lastWeekday()} onChange={(e) => setDay(e.target.value)} />
          </Field>
          <Field label="Stocks" hint="NSE symbols separated by commas; empty = the Nifty 50">
            <input className={inputClass} value={symbols} onChange={(e) => setSymbols(e.target.value)} placeholder="RELIANCE, HDFCBANK, TCS" />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-6">
          <Toggle on={index} onChange={setIndex} label="Also trade Nifty / Bank Nifty (their futures)" />
          <Toggle on={models} onChange={setModels} label="Ask the AI models about every signal (slower)" />
          <Button variant="primary" icon={<History className="size-4" />} busy={busy} disabled={active || !day} onClick={start}>
            {active ? "A replay is running" : "Replay this day"}
          </Button>
        </div>
      </div>
      {loading && <Loading />}
      {!loading && !runs.length && <Empty title="No replays yet">Pick a day above. A replay of 50 stocks takes about a minute.</Empty>}
      {runs.map((r) => {
        const s = r.summary;
        return (
          <div key={r.id} className="rounded-lg border border-line p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">{r.day}</span>
                <Badge tone={r.status === "done" ? "up" : r.status === "failed" ? "down" : r.status === "cancelled" ? "neutral" : "accent"}>
                  {r.status === "done" ? "Done" : r.status === "failed" ? "Failed" : r.status === "cancelled" ? "Cancelled" : r.status === "loading" ? "Loading bars" : "Trading"}
                </Badge>
                <span className="text-sm text-ink-2">
                  {r.symbols} stocks{r.index ? " + index futures" : ""}
                  {r.models ? " · with AI models" : ""}
                </span>
              </div>
              {r.status === "done" && (
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => onShow(r, "trades")}>
                    Trades
                  </Button>
                  <Button size="sm" onClick={() => onShow(r, "decisions")}>
                    Decisions
                  </Button>
                  <Button size="sm" onClick={() => onShow(r, "days")}>
                    Report
                  </Button>
                  <Button size="sm" variant={compare === r.id ? "primary" : undefined} onClick={() => setCompare(compare === r.id ? null : r.id)}>
                    Compare with live
                  </Button>
                </div>
              )}
            </div>
            {(r.status === "loading" || r.status === "running") && (
              <div className="mt-3">
                <Meter value={r.progress} label="Replay progress" />
                <div className="mt-1 text-xs text-ink-3">
                  {Math.round(r.progress * 100)}% · {r.note}
                </div>
              </div>
            )}
            {r.status === "failed" && <div className="mt-2 text-sm text-down">{r.note}</div>}
            {s && r.status !== "loading" && (
              <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-5">
                <Stat label="Net" value={<span className={pnlTone(s.day_pnl)}>{rs(s.day_pnl, 0)}</span>} />
                <Stat label="Trades" value={r.counts?.trades ?? 0} sub={`${r.counts?.signals ?? 0} signals`} />
                <Stat label="Not taken" value={Object.entries(r.counts || {}).filter(([k]) => k.startsWith("rejected")).reduce((n, [, v]) => n + v, 0)} />
                <Stat label="Market" value={s.regime?.regime ? REGIME[s.regime.regime] || s.regime.regime : "—"} />
                <Stat label="Stopped early" value={s.suspended ? "Yes" : "No"} sub={s.suspended?.reason} />
              </div>
            )}
            {compare === r.id && r.status === "done" && <ReplayCompare agentId={id} runId={r.id} />}
            {r.load?.accuracy && r.status === "done" && (
              <div className="mt-2 text-xs text-ink-3">
                Previous closes: official (daily candles) for {r.load.accuracy.official_prev_close} stocks
                {r.load.accuracy.prev_close_from_bars ? `, the last 1-minute bar for ${r.load.accuracy.prev_close_from_bars}` : ""}
                {r.load.accuracy.vix ? " · India VIX read into the market regime" : " · without India VIX"}
                {r.waited_for_live_s ? ` · waited ${Math.round(r.waited_for_live_s)} s so live scans went first` : ""}
                {r.replaced_samples ? ` · replaced ${r.replaced_samples} learning samples of an earlier replay of this day` : ""}
              </div>
            )}
            {!!r.load?.missing?.length && <div className="mt-2 text-xs text-ink-3">No bars for: {r.load.missing.join(", ")}</div>}
            {(r.load?.notes || []).map((n) => (
              <div key={n} className="mt-2 text-xs text-ink-3">{n}</div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

const COMPARE_TONE: Record<ReplayVsLive["verdict"], "up" | "warn" | "neutral"> = { close: "up", differs: "warn", no_live: "neutral" };

function ReplayCompare({ agentId, runId }: { agentId: string; runId: string }) {
  const res = useApi(() => desk.replayVsLive(agentId, runId), [agentId, runId]);
  if (res.loading && !res.data) return <Loading label="Matching the replay's trades with live…" />;
  if (res.error) return <ErrorNote message={res.error} onRetry={res.reload} />;
  const c = res.data;
  if (!c) return null;
  const s = c.summary;
  const one = (t: ReplayVsLive["only_live"][number]) => (
    <li key={`${t.strategy_name}-${t.underlying}-${t.entry_ts}`} className="flex flex-wrap items-center gap-2">
      <span className="num text-ink-3">{istTime(t.entry_ts)}</span>
      <span className="font-medium text-ink">{t.underlying}</span>
      <SideBadge side={t.side} />
      <span className="text-ink-2">{t.strategy_name}</span>
      <span className={cx("num", pnlTone(t.r))}>{rText(t.r)}</span>
    </li>
  );
  return (
    <div className="mt-4 space-y-4 border-t border-line pt-4">
      <Notice tone={COMPARE_TONE[c.verdict]}>{c.why}</Notice>
      {s.live_trades + s.replay_trades > 0 && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Same trades" value={s.agreement === null ? "—" : pct(s.agreement, 0)} sub={`${s.matched} matched · ${s.only_live} only live · ${s.only_replay} only replay`} />
          <Stat label="Entries apart" value={s.median_entry_diff_bps === null ? "—" : `${s.median_entry_diff_bps.toFixed(1)} bps`} sub="median, matched trades" />
          <Stat label="Results apart" value={s.avg_r_diff === null ? "—" : <span className={pnlTone(s.avg_r_diff)}>{rText(s.avg_r_diff)}</span>} sub="replay minus live, a trade" />
          <Stat
            label="Day, in R"
            value={
              <span>
                <span className={pnlTone(s.live_r)}>{rText(s.live_r)}</span> / <span className={pnlTone(s.replay_r)}>{rText(s.replay_r)}</span>
              </span>
            }
            sub="live / replay"
          />
        </div>
      )}
      {c.pairs.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-xs text-ink-3">
              <tr>
                <th className="py-1 text-left font-normal">Trade</th>
                <th className="py-1 text-right font-normal">Entry apart</th>
                <th className="py-1 text-right font-normal">Live</th>
                <th className="py-1 pl-3 text-right font-normal">Replay</th>
                <th className="py-1 pl-5 text-left font-normal">Exits (live / replay)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {c.pairs.map((p) => (
                <tr key={p.replay_id}>
                  <td className="py-1.5">
                    <span className="font-medium text-ink">{p.symbol}</span> <SideBadge side={p.side} /> <span className="text-ink-3">{p.strategy}</span>
                    {p.instruments && <div className="text-xs text-ink-3">{p.instruments}: results not compared</div>}
                  </td>
                  <td className="num py-1.5 text-right text-ink-2">
                    {Math.abs(p.entry_gap_s) < 30 ? "same minute" : `${p.entry_gap_s > 0 ? "+" : "−"}${Math.abs(Math.round(p.entry_gap_s / 60))} min`} ·{" "}
                    {p.entry_diff_bps === null ? "—" : `${p.entry_diff_bps.toFixed(1)} bps`}
                  </td>
                  <td className={cx("num py-1.5 text-right", pnlTone(p.live_r))}>{rText(p.live_r)}</td>
                  <td className={cx("num py-1.5 text-right", pnlTone(p.replay_r))}>{rText(p.replay_r)}</td>
                  <td className="py-1.5 pl-5 text-ink-2">
                    {p.same_exit ? (p.live_exit ?? "—") : `${p.live_exit ?? "—"} / ${p.replay_exit ?? "—"}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(c.only_live.length > 0 || c.only_replay.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {c.only_live.length > 0 && (
            <div>
              <div className="mb-1 text-[13px] font-medium text-ink">Only live took</div>
              <ul className="space-y-1 text-sm">{c.only_live.map(one)}</ul>
            </div>
          )}
          {c.only_replay.length > 0 && (
            <div>
              <div className="mb-1 text-[13px] font-medium text-ink">Only the replay took</div>
              <ul className="space-y-1 text-sm">{c.only_replay.map(one)}</ul>
            </div>
          )}
        </div>
      )}
      <p className="text-xs text-ink-3">{c.limits}</p>
    </div>
  );
}

// --- settings ---------------------------------------------------------------------------------------------------------

function Num({ label, value, onChange, step = 1, min, max, hint, suffix }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; hint?: string; suffix?: string }) {
  // The backend refuses a value outside these bounds: say so here, next to the field, before saving.
  const out = !Number.isFinite(value) ? "Enter a number" : min !== undefined && value < min ? `At least ${min.toLocaleString("en-IN")}` : max !== undefined && value > max ? `At most ${max.toLocaleString("en-IN")}` : null;
  return (
    <Field label={label} hint={out ? undefined : hint} error={out ?? undefined}>
      <div className="relative">
        <input
          type="number"
          className={cx(inputClass, suffix && "pr-10")}
          value={Number.isFinite(value) ? value : ""}
          step={step}
          min={min}
          max={max}
          onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
        />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-3">{suffix}</span>}
      </div>
    </Field>
  );
}

function Time({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <input type="time" className={inputClass} value={value} min="09:15" max="15:30" onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

function Settings({ agent, onSaved }: { agent: TradingAgent; onSaved: (a: TradingAgent) => void }) {
  const { toast } = useFeedback();
  const [name, setName] = useState(agent.name);
  const [s, setS] = useState<TraderSettings>(agent.settings);
  const [busy, setBusy] = useState(false);
  const strategies = useApi(() => api.strategies(), []);
  const single = !!agent.single_strategy;
  const atps = useApi(() => api.atps(), [single], single);
  useEffect(() => {
    setS(agent.settings);
    setName(agent.name);
  }, [agent.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = <K extends keyof TraderSettings>(k: K, v: TraderSettings[K]) => setS((p) => ({ ...p, [k]: v }));
  const risk = <K extends keyof RiskConfig>(k: K, v: RiskConfig[K]) => setS((p) => ({ ...p, risk: { ...p.risk, [k]: v } }));
  const exe = <K extends keyof TraderSettings["execution"]>(k: K, v: TraderSettings["execution"][K]) => setS((p) => ({ ...p, execution: { ...p.execution, [k]: v } }));
  const sw = <K extends keyof TraderSettings["swing"]>(k: K, v: TraderSettings["swing"][K]) => setS((p) => ({ ...p, swing: { ...p.swing, [k]: v } }));
  const pl = <K extends keyof PlanSettings>(k: K, v: PlanSettings[K]) => setS((p) => ({ ...p, plan: { ...p.plan, [k]: v } }));
  const dirty = JSON.stringify(s) !== JSON.stringify(agent.settings) || name !== agent.name;
  const save = useCallback(async () => {
    setBusy(true);
    try {
      const n = await api.updateTrader(agent.id, { name, settings: s });
      onSaved(n);
      toast(agent.running ? "Saved. The running trader uses the new settings from its next scan." : "Saved.", "ok");
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  }, [agent.id, agent.running, name, s, onSaved, toast]);
  const all = strategies.data?.strategies || [];
  const list = all.filter((x) => x.timeframe !== "1d");
  const swingList = all.filter((x) => x.timeframe === "1d");
  const toggle = (sid: string) => set("strategies", s.strategies.includes(sid) ? s.strategies.filter((x) => x !== sid) : [...s.strategies, sid]);
  const toggleSwing = (sid: string) => sw("strategies", s.swing.strategies.includes(sid) ? s.swing.strategies.filter((x) => x !== sid) : [...s.swing.strategies, sid]);
  const R = s.risk;
  return (
    <div className="space-y-6 px-5 pb-5">
      <section>
        <h3 className="mb-3 text-sm font-semibold text-ink">What it trades</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Name">
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
          </Field>
          <Field label="Direction">
            <Segmented<TraderSettings["direction"]>
              value={s.direction}
              onChange={(v) => set("direction", v)}
              options={[
                { value: "both", label: "Long and short" },
                { value: "long", label: "Long only" },
                { value: "short", label: "Short only" },
              ]}
            />
          </Field>
          <Field label="Index trades as">
            <Segmented<"options" | "futures">
              value={s.index.instrument}
              onChange={(v) => set("index", { ...s.index, instrument: v })}
              options={[
                { value: "options", label: "Options (buy CE / PE)" },
                { value: "futures", label: "Futures" },
              ]}
            />
          </Field>
        </div>
        {single && (
          <p className="mt-4 text-xs text-ink-3">
            Which indices and stocks are traded is set on each strategy (Strategies page, “Choose where it trades”). Now: {s.trade_stocks ? "stocks" : "no stocks"}
            {s.index.enabled && s.index.underlyings.length ? `, ${s.index.underlyings.join(", ")}` : ", no index"}.
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-6">
          {!single && <Toggle on={s.trade_stocks} onChange={(v) => set("trade_stocks", v)} label="Nifty 500 stocks" />}
          {!single && <Toggle on={s.index.enabled && s.index.underlyings.includes("NIFTY")} onChange={(v) => set("index", { ...s.index, enabled: v || s.index.underlyings.includes("BANKNIFTY"), underlyings: v ? Array.from(new Set([...s.index.underlyings, "NIFTY" as const])) : s.index.underlyings.filter((u) => u !== "NIFTY") })} label="Nifty" />}
          {!single && <Toggle on={s.index.enabled && s.index.underlyings.includes("BANKNIFTY")} onChange={(v) => set("index", { ...s.index, enabled: v || s.index.underlyings.includes("NIFTY"), underlyings: v ? Array.from(new Set([...s.index.underlyings, "BANKNIFTY" as const])) : s.index.underlyings.filter((u) => u !== "BANKNIFTY") })} label="Bank Nifty" />}
          <Toggle on={R.allow_short} onChange={(v) => risk("allow_short", v)} label="Allow short selling (intraday)" />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Num label="Least share price" value={s.min_price} onChange={(v) => set("min_price", v)} suffix="₹" min={1} max={100000} />
          <Num label="Least daily turnover" hint="average of the last 20 sessions" value={s.min_turnover_cr} onChange={(v) => set("min_turnover_cr", v)} suffix="cr" step={0.5} min={0} max={10000} />
          <Num label="Shortlist size" value={s.shortlist} onChange={(v) => set("shortlist", v)} hint="stocks the strategies always check" min={3} max={50} />
          <Num label="Shortlist up to" value={s.shortlist_max ?? Math.max(25, s.shortlist)} onChange={(v) => set("shortlist_max", v)} hint="stocks scoring 70+ join, up to this many" min={3} max={60} />
          <Num label="Scan every" value={s.scan_seconds} onChange={(v) => set("scan_seconds", v)} hint="live: whole minutes, just after each candle" suffix="s" min={30} max={600} />
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">Strategies</h3>
          <Link to="/strategies" className="text-sm text-accent hover:underline">
            {single ? "Switch strategies on or off" : "Add or test strategies"}
          </Link>
        </div>
        {single ? (
          <>
            {atps.loading && !atps.data && <Loading />}
            {atps.error && <ErrorNote message={atps.error} onRetry={atps.reload} />}
            {strategies.data && (
              <p className="mb-3 text-sm text-ink-2">
                Trading now:{" "}
                {(strategies.data.trades_with || []).length ? (
                  <span className="font-medium text-ink">
                    {strategies.data.strategies
                      .filter((x) => (strategies.data?.trades_with || []).includes(x.id))
                      .map((x) => x.name)
                      .join(", ")}
                  </span>
                ) : (
                  <span className="font-medium text-ink">none (no strategy is switched on, so no new trades)</span>
                )}
                . Only the strategies switched on on the Strategies page trade, one or several.
              </p>
            )}
            {atps.data && <AtpsCard info={atps.data} />}
            <p className="mt-3 text-xs text-ink-3">
              Only an approved version of the master strategy paper-trades on its own; every other switched-on strategy is watched in shadow only (Strategies
              page, Shadow tab). The settings below that go beyond these limits are brought back to them when saved.
            </p>
          </>
        ) : (
        <>
        {strategies.loading && !strategies.data && <Loading />}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((st) => (
            <label key={st.id} className={cx("flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm", s.strategies.includes(st.id) ? "border-accent bg-accent-soft" : "border-line")}>
              <input type="checkbox" className="mt-0.5" checked={s.strategies.includes(st.id)} onChange={() => toggle(st.id)} />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-ink">{st.name}</span>
                  <Badge tone={st.verdict === "validated" ? "up" : st.verdict === "losing" ? "down" : "neutral"}>{st.verdict}</Badge>
                  {st.status === "paused" && <Badge tone="warn">paused</Badge>}
                </span>
                <span className="block text-xs text-ink-3">
                  {st.timeframe} · {st.instruments}
                </span>
              </span>
            </label>
          ))}
        </div>
        <div className="mt-4">
          <Field label="Strategies without a backtest edge" hint="Only on a server with the validated-strategy gate switched off; with it on, they are watched in shadow only.">
            <Segmented<TraderSettings["unvalidated"]>
              value={s.unvalidated}
              onChange={(v) => set("unvalidated", v)}
              options={[
                { value: "paper_test", label: "Paper-test at half size" },
                { value: "off", label: "Don't trade them" },
              ]}
            />
          </Field>
        </div>
        </>
        )}
      </section>

      {s.plan && single && (
        <section>
          <h3 className="mb-1 text-sm font-semibold text-ink">Trade plan</h3>
          <p className="text-sm text-ink-2">
            Set by the strategy: target 2R from the real fill, the stop trailed by 1 ATR once a trade is 1.5R up, never moved further away, no early exits by plan, out by
            the end of the day (index trades after 30 minutes). When signals outnumber the free slots, the highest quality score gets them.
          </p>
        </section>
      )}

      {s.plan && !single && (
        <section>
          <h3 className="mb-1 text-sm font-semibold text-ink">Trade plan</h3>
          <p className="mb-3 text-sm text-ink-2">
            Each trade gets its own target (1:1 to 1:{s.plan.max_target_r}) and holding time from how good the setup is, the market and the strategy&apos;s record. Open
            trades are checked against their plan every minute: closed early when the plan stops working, the stop moved up as they gain, and given more room when the
            trend stays strong.
          </p>
          <div className="flex flex-wrap gap-6">
            <Toggle on={s.plan.adaptive} onChange={(v) => pl("adaptive", v)} label="Choose each trade's target and time" />
            <Toggle on={s.plan.manage} onChange={(v) => pl("manage", v)} label="Watch open trades against their plan" />
            <Toggle on={s.plan.with_stock_trend} onChange={(v) => pl("with_stock_trend", v)} label="Short weak stocks in a rising market (and buy strong ones in a falling market)" />
          </div>
          <h4 className="mb-1 mt-5 text-sm font-semibold text-ink">When there are more signals than free slots</h4>
          <p className="mb-3 text-sm text-ink-2">
            Signals found in the same scan are ranked by their expected gain after charges and the free slots go to the best, not to whichever came first. The rest
            wait in line (Positions → Next in line) and take a slot when one frees up, unless the price runs away first.
          </p>
          <div className="flex flex-wrap gap-6">
            <Toggle on={s.plan.select_best ?? true} onChange={(v) => pl("select_best", v)} label="Give free slots to the best signals" />
            <Toggle on={s.plan.patience ?? true} onChange={(v) => pl("patience", v)} label="With 1–2 slots left, let an ordinary signal wait a scan for a better one" />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Num label="A signal waits at most" value={s.plan.wait_minutes ?? 10} onChange={(v) => pl("wait_minutes", v)} step={1} min={1} max={60} suffix="min" hint="never longer than two of its bars" />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Num label="Farthest target" value={s.plan.max_target_r} onChange={(v) => pl("max_target_r", v)} step={0.5} min={1} max={8} hint="1 : this" />
            <Num label="Stop to break-even at" value={s.plan.breakeven_at_r} onChange={(v) => pl("breakeven_at_r", v)} step={0.25} min={0.5} max={5} suffix="R" />
            <Num label="Nearest target allowed" value={R.rr_floor} onChange={(v) => risk("rr_floor", v)} step={0.1} min={0.5} max={10} hint="1 : this, only when the win chance pays for it" />
            <Num label="Least expected gain" value={R.min_edge_r} onChange={(v) => risk("min_edge_r", v)} step={0.05} min={0} max={2} suffix="R" hint="after charges, for a target under the least reward to risk" />
          </div>
        </section>
      )}

      <section>
        <h3 className="mb-3 text-sm font-semibold text-ink">Risk limits</h3>
        {single && (
          <p className="-mt-2 mb-3 text-xs text-ink-3">
            The strategy&apos;s limits are the most allowed: 0.5% risk a trade, stop for the day at a 1.5% loss or after 3 losses in a row, 5 trades a day, 3 open, at
            least 1:2. A stricter value you set stays.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Num label="Paper capital" value={R.capital} onChange={(v) => risk("capital", v)} step={10000} suffix="₹" min={10000} max={1000000000} />
          <Num label="Risk per trade" value={R.risk_per_trade_pct} onChange={(v) => risk("risk_per_trade_pct", v)} step={0.05} suffix="%" min={0.01} max={single ? 0.5 : 5} />
          <Num label="Stop for the day at a loss of" value={R.max_daily_loss_pct} onChange={(v) => risk("max_daily_loss_pct", v)} step={0.1} suffix="%" min={0.01} max={single ? 1.5 : 20} />
          <Num label="Most drawdown" value={R.max_drawdown_pct} onChange={(v) => risk("max_drawdown_pct", v)} step={0.5} suffix="%" min={0.01} max={50} />
          <Num label="Most open positions" value={R.max_open_positions} onChange={(v) => risk("max_open_positions", v)} min={1} max={single ? 3 : 50} />
          <Num label="Most trades a day" value={R.max_trades_per_day} onChange={(v) => risk("max_trades_per_day", v)} min={1} max={single ? 5 : 500} />
          <Num label="Most in one position" value={R.max_position_pct} onChange={(v) => risk("max_position_pct", v)} step={1} suffix="%" min={0.01} max={100} />
          <Num label="Most in one sector" value={R.max_sector_pct} onChange={(v) => risk("max_sector_pct", v)} step={1} suffix="%" min={0.01} max={100} />
          <Num label="Least reward to risk" value={R.min_rr} onChange={(v) => risk("min_rr", v)} step={0.1} hint="1 : this" min={single ? 2 : 0.5} max={10} />
          <Num label="Losses in a row before stopping" value={R.max_consecutive_losses} onChange={(v) => risk("max_consecutive_losses", v)} min={1} max={single ? 3 : 50} />
          <Num label="No re-entry after a loss for" value={R.revenge_cooldown_minutes} onChange={(v) => risk("revenge_cooldown_minutes", v)} suffix="min" min={0} max={375} />
          <Num label="Charges at most" value={R.max_cost_share * 100} onChange={(v) => risk("max_cost_share", v / 100)} suffix="%" hint="of the planned reward" min={0.01} max={100} />
          <Num label="Widest spread" value={R.max_spread_bps} onChange={(v) => risk("max_spread_bps", v)} suffix="bps" min={0.01} max={500} />
          <Num label="Oldest price used" value={R.stale_quote_seconds} onChange={(v) => risk("stale_quote_seconds", v)} suffix="s" min={5} max={600} />
          <Num label="Slippage assumed" value={R.slippage_bps} onChange={(v) => risk("slippage_bps", v)} step={0.5} suffix="bps" min={0} max={100} />
          <Num label="Futures margin" value={R.futures_margin_pct} onChange={(v) => risk("futures_margin_pct", v)} suffix="%" min={0.01} max={100} />
          <Num label="Most total exposure" value={R.max_exposure_pct} onChange={(v) => risk("max_exposure_pct", v)} step={10} suffix="%" hint="value of everything held, % of capital" min={0.01} max={1000} />
          <Num label="Correlated means at least" value={R.correlation_limit} onChange={(v) => risk("correlation_limit", v)} step={0.05} min={0.3} max={1} hint="5-minute returns moving together" />
          <Num label="Most correlated positions" value={R.max_correlated} onChange={(v) => risk("max_correlated", v)} min={0} max={50} hint="same direction; 0 = no check" />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Time label="First trade at" value={R.start_trading} onChange={(v) => risk("start_trading", v)} />
          <Time label="No new trades after" value={R.no_new_after} onChange={(v) => risk("no_new_after", v)} />
          <Time label="Square off at" value={R.square_off} onChange={(v) => risk("square_off", v)} />
          <Num label="Stock trade, longest" value={s.stock_hold_max} onChange={(v) => set("stock_hold_max", v)} suffix="min" min={10} max={375} />
          <Num label="Index trade, longest" value={s.index_hold_max} onChange={(v) => set("index_hold_max", v)} suffix="min" min={1} max={single ? 30 : 120} />
        </div>
        <div className="mt-4">
          <Toggle on={R.leverage} onChange={(v) => risk("leverage", v)} label="Use intraday leverage (stock positions bigger than the cash)" />
        </div>
      </section>

      <section>
        <h3 className="mb-1 text-sm font-semibold text-ink">Swing and positional trading</h3>
        <p className="mb-3 text-[13px] text-ink-2">
          Daily-bar strategies checked each evening after the close; buys at the next open, held for days (delivery, long only), with delivery charges. Paper only.
        </p>
        {single ? (
          <p className="text-[13px] text-ink-2">Off: the strategy holds nothing overnight.</p>
        ) : (
          <Toggle on={s.swing.enabled} onChange={(v) => sw("enabled", v)} label="Run swing strategies" />
        )}
        {s.swing.enabled && !single && (
          <>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <Num label="Most capital in swing" value={s.swing.capital_pct} onChange={(v) => sw("capital_pct", v)} min={5} max={100} suffix="%" />
              <Num label="Most swing positions" value={s.swing.max_positions} onChange={(v) => sw("max_positions", v)} min={1} max={30} />
              <Num label="Stocks checked each evening" value={s.swing.universe} onChange={(v) => sw("universe", v)} min={10} max={300} hint="the most traded" />
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {swingList.map((st) => (
                <label key={st.id} className={cx("flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm", s.swing.strategies.includes(st.id) ? "border-accent bg-accent-soft" : "border-line")}>
                  <input type="checkbox" className="mt-0.5" checked={s.swing.strategies.includes(st.id)} onChange={() => toggleSwing(st.id)} />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-ink">{st.name}</span>
                      <Badge tone={st.verdict === "validated" ? "up" : st.verdict === "losing" ? "down" : "neutral"}>{st.verdict}</Badge>
                    </span>
                    <span className="block text-xs text-ink-3">daily bars · {st.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </>
        )}
      </section>

      <section>
        <h3 className="mb-1 text-sm font-semibold text-ink">Order execution</h3>
        {single ? (
          <p className="mb-3 text-[13px] text-ink-2">Paper fills against the live order book. The single strategy trades on paper only, so Upstox cannot be chosen.</p>
        ) : agent.real_orders_enabled === false ? (
          <p className="mb-3 text-[13px] text-ink-2">
            Paper fills against the live order book. This server trades on paper only: real orders are switched off, so Upstox cannot be chosen.
          </p>
        ) : (
          <p className="mb-3 text-[13px] text-ink-2">
            Paper fills against the live order book. Upstox sends REAL orders, and only once every gate in the{" "}
            <Link to="/control" className="text-accent hover:underline">
              Control room
            </Link>{" "}
            is open; until then it paper-trades.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Broker">
            <Segmented<"paper" | "upstox">
              value={s.execution.broker}
              onChange={(v) => exe("broker", v)}
              options={[
                { value: "paper", label: "Paper" },
                {
                  value: "upstox",
                  label: "Upstox (real)",
                  disabled: (single || agent.real_orders_enabled === false) && s.execution.broker !== "upstox",
                  title: single ? "The single strategy trades on paper only" : agent.real_orders_enabled === false ? "Real orders are switched off on this server" : undefined,
                },
              ]}
            />
          </Field>
          <Num label="Real orders: most per order" value={s.execution.max_order_value} onChange={(v) => exe("max_order_value", v)} step={1000} suffix="₹" />
          <div className="flex items-end pb-2">
            <Toggle on={s.execution.protective_stop} onChange={(v) => exe("protective_stop", v)} label="Real orders: stop-loss order at the broker" />
          </div>
        </div>
        {s.execution.broker === "upstox" && agent.real_orders_enabled === false && (
          <Notice tone="warn" className="mt-3" icon={<AlertTriangle className="size-4" />}>
            This server trades on paper only, so Upstox cannot be saved: choose Paper, then save.
          </Notice>
        )}
        {s.execution.broker === "upstox" && agent.real_orders_enabled !== false && (
          <Notice tone="warn" className="mt-3" icon={<AlertTriangle className="size-4" />}>
            Real money. The live broker path has not been tested against a real Upstox account; start with a small most-per-order value.
          </Notice>
        )}
      </section>

      <section>
        <h3 className="mb-3 text-sm font-semibold text-ink">AI help</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="AI (Claude) role" hint="It never places or blocks a trade by itself; a cautious outlook halves the size.">
            <Segmented<TraderSettings["llm_mode"]>
              value={s.llm_mode}
              onChange={(v) => set("llm_mode", v)}
              options={[
                { value: "off", label: "Off" },
                { value: "hybrid", label: "Morning + evening" },
                { value: "enhanced", label: "Also every trade", disabled: single && s.llm_mode !== "enhanced", title: single ? "Not on every trade with the single strategy: the models validate it" : undefined },
              ]}
            />
          </Field>
          <Num label="Most AI calls a day" value={s.llm_daily_calls} onChange={(v) => set("llm_daily_calls", v)} min={0} max={100} />
        </div>
        <div className="mt-4">
          {single ? (
            <p className="text-[13px] text-ink-2">
              The AI models (price forecasts, LightGBM / XGBoost direction models, FinBERT news, the trade-outcome model) validate every signal; none of them trades on its own.
            </p>
          ) : (
            <Toggle on={s.use_models} onChange={(v) => set("use_models", v)} label="Use the price models (LightGBM / XGBoost) and the trade-outcome model, computed in the background" />
          )}
        </div>
      </section>

      <div className="sticky bottom-0 -mx-5 flex items-center justify-end gap-2 border-t border-line bg-surface px-5 py-3">
        {dirty && <span className="mr-auto text-sm text-ink-2">Unsaved changes</span>}
        <Button
          variant="ghost"
          disabled={!dirty}
          onClick={() => {
            setS(agent.settings);
            setName(agent.name);
          }}
        >
          Undo
        </Button>
        <Button variant="primary" icon={<Save className="size-4" />} busy={busy} disabled={!dirty} onClick={save}>
          Save settings
        </Button>
      </div>
    </div>
  );
}


/** The trader's newest problem with when it happened: an old one (prices fine since) is shown quietly, not as current. */
function LastProblem({ text, at }: { text: string; at?: number | null }) {
  const iso = at ? new Date(at * 1000).toISOString() : null;
  const old = at ? Date.now() / 1000 - at > 5 * 60 : false;
  const when = iso ? ` at ${new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })} IST (${ago(iso)})` : "";
  return (
    <Notice tone={old ? "neutral" : "down"} className="mt-4">
      Last problem{when}: {text}
      {old && <span className="text-ink-3"> No new problem since.</span>}
    </Notice>
  );
}
