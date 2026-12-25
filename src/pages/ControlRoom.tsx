import { Activity, AlertTriangle, Ban, CheckCircle2, CircleOff, ExternalLink, KeyRound, Lock, PieChart, Power, RefreshCw, Save, ScrollText, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useFeedback } from "../components/feedback";
import { istDateTime, pnlTone, rs } from "../components/trading";
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, Loading, Meter, Notice, PageHeader, Stat, Tabs, cx, inputClass } from "../components/ui";
import { friendlyError } from "../lib/api";
import { desk, type Breakers, type Engine, type GovernanceView, type Limits, type PortfolioView, type ShareRow } from "../lib/desk";
import { num } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";

// The trading control room: the 17 engines at a glance, the portfolio across every trader, the safety and governance
// engine (global kill switch, circuit breakers, limits, live-trading permission) and the audit log of every safety action.

type Tab = "engines" | "portfolio" | "safety" | "audit";
const TABS: Tab[] = ["engines", "portfolio", "safety", "audit"];

const pctText = (x: number | null | undefined, d = 1) => (x === null || x === undefined ? "—" : `${num(x, d)}%`);

export default function ControlRoom() {
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem("control-room-tab") as Tab) || "engines");
  const choose = (t: Tab) => {
    localStorage.setItem("control-room-tab", t);
    setTab(t);
  };
  // An engine card links here with ?tab=safety (or portfolio): open that tab, then drop the parameter.
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab") as Tab | null;
  useEffect(() => {
    if (asked && TABS.includes(asked)) {
      choose(asked);
      setParams({}, { replace: true });
    }
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div>
      <PageHeader
        title="Control room"
        subtitle="Every engine of the trading agent, the portfolio across all traders, and the safety controls: the global kill switch, circuit breakers, limits, real-money permission and the audit log."
      />
      <Tabs
        value={tab}
        onChange={choose}
        tabs={[
          { value: "engines", label: "Engines" },
          { value: "portfolio", label: "Portfolio" },
          { value: "safety", label: "Safety" },
          { value: "audit", label: "Audit log" },
        ]}
      />
      <div className="mt-5">
        {tab === "engines" && <Engines />}
        {tab === "portfolio" && <Portfolio />}
        {tab === "safety" && <Safety />}
        {tab === "audit" && <Audit />}
      </div>
    </div>
  );
}

// --- engines ------------------------------------------------------------------------------------------------------------

const STATUS: Record<Engine["status"], { label: string; tone: "up" | "warn" | "neutral"; icon: ReactNode }> = {
  ok: { label: "Working", tone: "up", icon: <CheckCircle2 className="size-3.5" aria-hidden /> },
  warn: { label: "Needs attention", tone: "warn", icon: <AlertTriangle className="size-3.5" aria-hidden /> },
  off: { label: "Off", tone: "neutral", icon: <CircleOff className="size-3.5" aria-hidden /> },
};

function Engines() {
  const data = useApi(() => desk.engines(), []);
  useEvery(data.refresh, 15_000);
  if (data.loading && !data.data) return <Loading />;
  if (data.error && !data.data) return <ErrorNote message={data.error} onRetry={data.refresh} />;
  const v = data.data!;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm text-ink-2">
        <Badge tone={v.ok === v.total ? "up" : "warn"}>
          {v.ok} of {v.total} working
        </Badge>
        <span>Refreshed every 15 seconds, {istDateTime(v.at)} IST.</span>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {v.engines.map((e, k) => {
          const st = STATUS[e.status];
          return (
            <Card key={e.key} className="flex flex-col">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-ink-3">Engine {k + 1}</div>
                  <h2 className="text-[15px] font-semibold text-ink">{e.name}</h2>
                </div>
                <Badge tone={st.tone}>
                  {st.icon}
                  {st.label}
                </Badge>
              </div>
              <p className="mt-2 text-[13px] leading-5 text-ink-2">{e.what}</p>
              {e.facts.length > 0 && (
                <ul className="mt-3 space-y-1 text-[13px] text-ink">
                  {e.facts.map((f) => (
                    <li key={f} className="flex gap-2">
                      <span className="mt-2 size-1 shrink-0 rounded-full bg-ink-3" aria-hidden />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              )}
              {e.page && (
                <div className="mt-auto pt-3">
                  <Link to={e.page} className="inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline">
                    Open <ExternalLink className="size-3.5" aria-hidden />
                  </Link>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

// --- portfolio ----------------------------------------------------------------------------------------------------------

function Shares({ title, rows }: { title: string; rows: ShareRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.pct || 0));
  return (
    <Card>
      <CardHeader title={title} subtitle="Value held, % of the traders' total capital" />
      {rows.length === 0 ? (
        <p className="text-sm text-ink-3">Nothing held.</p>
      ) : (
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.name}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
                <span className="truncate text-ink">{r.name}</span>
                <span className="num text-ink-2">
                  {pctText(r.pct)} · {r.positions} pos · <span className={pnlTone(r.pnl)}>{rs(r.pnl, 0)}</span>
                </span>
              </div>
              <Meter value={(r.pct || 0) / max} label={`${r.name}: ${pctText(r.pct)}`} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function corrStyle(v: number | null): CSSProperties {
  if (v === null) return {};
  const a = Math.round(Math.min(1, Math.abs(v)) * 55);
  return { backgroundColor: `color-mix(in srgb, ${v >= 0 ? "var(--down)" : "var(--accent)"} ${a}%, var(--surface))` };
}

function Portfolio() {
  const data = useApi(() => desk.portfolio(), []);
  useEvery(data.refresh, 30_000);
  if (data.loading && !data.data) return <Loading />;
  if (data.error && !data.data) return <ErrorNote message={data.error} onRetry={data.refresh} />;
  const p: PortfolioView = data.data!;
  if (!p.traders.length)
    return (
      <Card>
        <Empty title="No trader is running" icon={<PieChart className="size-5" />} action={<Link to="/autotrader"><Button variant="primary">Open the auto trader</Button></Link>}>
          The portfolio shows every running trader's positions together.
        </Empty>
      </Card>
    );
  const t = p.totals;
  return (
    <div className="space-y-4">
      {p.limits.room && (
        <Notice tone="warn" icon={<ShieldAlert className="size-4" />}>
          Portfolio limit reached: {p.limits.room}. No trader opens new positions until it clears.
        </Notice>
      )}
      <Card>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
          <Stat label="Capital" value={rs(t.capital, 0)} />
          <Stat label="Equity" value={rs(t.equity, 0)} />
          <Stat label="Today" value={<span className={pnlTone(t.day_pnl)}>{rs(t.day_pnl, 0)}</span>} />
          <Stat label="Open P&L" value={<span className={pnlTone(t.unrealized)}>{rs(t.unrealized, 0)}</span>} />
          <Stat label="Exposure" value={pctText(t.exposure_pct, 0)} sub={`limit ${pctText(p.limits.max_exposure_all_pct, 0)}`} />
          <Stat label="Net long" value={pctText(t.net_long_pct, 0)} sub={`${t.positions} positions (limit ${p.limits.max_open_all})`} />
        </div>
      </Card>
      <Card pad={false}>
        <div className="p-5 pb-0">
          <CardHeader title="Traders" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-2">
              <tr className="border-b border-line">
                <th className="px-5 py-2 font-medium">Trader</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 text-right font-medium">Capital</th>
                <th className="px-3 py-2 text-right font-medium">Equity</th>
                <th className="px-3 py-2 text-right font-medium">Today</th>
                <th className="px-3 py-2 text-right font-medium">Open</th>
                <th className="px-5 py-2 text-right font-medium">Exposure</th>
              </tr>
            </thead>
            <tbody>
              {p.traders.map((r) => (
                <tr key={r.agent_id} className="border-b border-line last:border-0">
                  <td className="px-5 py-2.5 font-medium text-ink">{r.name}</td>
                  <td className="px-3 py-2.5">
                    <Badge tone={r.status === "running" ? "up" : r.status === "killed" ? "down" : "warn"}>{r.status}</Badge>
                  </td>
                  <td className="num px-3 py-2.5 text-right">{rs(r.capital, 0)}</td>
                  <td className="num px-3 py-2.5 text-right">{rs(r.equity, 0)}</td>
                  <td className={cx("num px-3 py-2.5 text-right", pnlTone(r.day_pnl))}>{rs(r.day_pnl, 0)}</td>
                  <td className="num px-3 py-2.5 text-right">{r.open}</td>
                  <td className="num px-5 py-2.5 text-right">{rs(r.exposure, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Shares title="By sector" rows={p.by_sector} />
        <div className="space-y-4">
          <Shares title="By direction" rows={p.by_direction} />
          <Shares title="By holding" rows={p.by_holding} />
          <Shares title="By instrument" rows={p.by_instrument} />
        </div>
      </div>
      <Card pad={false}>
        <div className="p-5 pb-0">
          <CardHeader title="Largest positions" />
        </div>
        {p.largest.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-ink-3">Nothing held.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-ink-2">
                <tr className="border-b border-line">
                  <th className="px-5 py-2 font-medium">Symbol</th>
                  <th className="px-3 py-2 font-medium">Trader</th>
                  <th className="px-3 py-2 font-medium">Strategy</th>
                  <th className="px-3 py-2 font-medium">Side</th>
                  <th className="px-3 py-2 font-medium">Holding</th>
                  <th className="px-3 py-2 text-right font-medium">Value</th>
                  <th className="px-3 py-2 text-right font-medium">% capital</th>
                  <th className="px-5 py-2 text-right font-medium">P&L</th>
                </tr>
              </thead>
              <tbody>
                {p.largest.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="px-5 py-2.5 font-medium text-ink">{r.symbol}</td>
                    <td className="px-3 py-2.5 text-ink-2">{r.trader}</td>
                    <td className="px-3 py-2.5 text-ink-2">{r.strategy}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={r.side === "long" ? "up" : "down"}>{r.side}</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-ink-2">{r.holding}</td>
                    <td className="num px-3 py-2.5 text-right">{rs(r.notional, 0)}</td>
                    <td className="num px-3 py-2.5 text-right">{pctText(r.pct)}</td>
                    <td className={cx("num px-5 py-2.5 text-right", pnlTone(r.pnl))}>{rs(r.pnl, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="How the positions move together"
            subtitle={p.correlation.days ? `Correlation of the last ${p.correlation.days} daily returns: red = move together (concentrated risk), blue = opposite` : "Needs two or more positions"}
          />
          {p.correlation.symbols.length >= 2 ? (
            <>
              <div className="overflow-x-auto">
                <table className="text-xs">
                  <thead>
                    <tr>
                      <th />
                      {p.correlation.symbols.map((s) => (
                        <th key={s} className="px-1.5 py-1 font-medium text-ink-2">
                          {s}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {p.correlation.symbols.map((a, i) => (
                      <tr key={a}>
                        <th className="pr-2 text-right font-medium text-ink-2">{a}</th>
                        {p.correlation.matrix[i].map((v, j) => (
                          <td key={j} className="num border border-surface px-1.5 py-1 text-center text-ink" style={corrStyle(v)} title={`${a} · ${p.correlation.symbols[j]}: ${v ?? "—"}`}>
                            {v === null ? "—" : num(v, 2)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {p.correlation.high_pairs.length > 0 && (
                <p className="mt-3 text-[13px] text-ink-2">
                  Strongly linked: {p.correlation.high_pairs.map((x) => `${x.a} & ${x.b} (${num(x.corr, 2)})`).join(", ")}.
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-ink-3">Fewer than two positions with daily history.</p>
          )}
        </Card>
        <Card>
          <CardHeader
            title="Risk budget by strategy"
            subtitle={`How the learner shares risk between strategies${p.allocation.regime ? ` in the current regime (${p.allocation.regime})` : ""}, from each one's record (Thompson sampling)`}
          />
          {(p.allocation.shares.length ? p.allocation.shares : p.allocation.any).length === 0 ? (
            <p className="text-sm text-ink-3">Not enough closed trades yet: every strategy gets its normal size.</p>
          ) : (
            <ul className="space-y-2.5">
              {(p.allocation.shares.length ? p.allocation.shares : p.allocation.any).map((s) => (
                <li key={s.strategy}>
                  <div className="mb-1 flex justify-between text-[13px]">
                    <span className="text-ink">{s.strategy_name || s.strategy}</span>
                    <span className="num text-ink-2">{pctText(s.share * 100, 0)}</span>
                  </div>
                  <Meter value={s.share} label={`${s.strategy_name || s.strategy}: ${pctText(s.share * 100, 0)}`} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

// --- safety -------------------------------------------------------------------------------------------------------------

const LIMIT_FIELDS: { key: keyof Limits; label: string; step: number }[] = [
  { key: "max_daily_loss_all_pct", label: "Daily loss, all traders (% of capital)", step: 0.1 },
  { key: "max_open_all", label: "Open positions, all traders", step: 1 },
  { key: "max_exposure_all_pct", label: "Exposure, all traders (% of capital)", step: 5 },
];

const BREAKER_FIELDS: { key: keyof Breakers; label: string; step: number }[] = [
  { key: "nifty_move_pct", label: "Nifty move that halts (%)", step: 0.1 },
  { key: "nifty_window_minutes", label: "…within (minutes)", step: 1 },
  { key: "halt_minutes", label: "Halt lasts (minutes)", step: 1 },
  { key: "stale_data_seconds", label: "No fresh quote for (seconds)", step: 10 },
  { key: "max_order_failures", label: "Failed orders in 10 min", step: 1 },
  { key: "max_entries_per_minute", label: "Entries in one minute (runaway)", step: 1 },
  { key: "caution_size", label: "Size while cautious (×)", step: 0.05 },
];

function Safety() {
  const { toast, confirm } = useFeedback();
  const data = useApi(() => desk.governance(), []);
  useEvery(data.refresh, 15_000);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [breakers, setBreakers] = useState<Breakers | null>(null);
  const [phrase, setPhrase] = useState<Record<string, string>>({});
  const [maxValue, setMaxValue] = useState<Record<string, number>>({});
  const g: GovernanceView | undefined = data.data;
  useEffect(() => {
    if (g && !limits) setLimits(g.limits);
    if (g && !breakers) setBreakers(g.breakers);
  }, [g, limits, breakers]);

  if (data.loading && !g) return <Loading />;
  if (data.error && !g) return <ErrorNote message={data.error} onRetry={data.refresh} />;
  if (!g) return null;

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      toast(ok, "ok");
      data.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const killAll = async () => {
    const yes = await confirm({
      title: "Stop every trader now?",
      body: "Every open position of every trader is closed at the market and no trader opens a new one until you release the switch and start them again.",
      confirmLabel: "Kill all",
      danger: true,
    });
    if (!yes) return;
    setBusy("kill");
    try {
      const r = await desk.killAll(reason.trim());
      const left = r.still_open || [];
      toast(
        left.length
          ? `Global kill switch on. ${r.closed} position(s) closed; ${left.length} still open at Upstox (${left[0].symbol}: ${left[0].why}). The traders keep trying while the switch is on.`
          : "Global kill switch on: every position closed, no new trades.",
        left.length ? "error" : "ok",
      );
      data.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  const release = async () => {
    const yes = await confirm({ title: "Release the global kill switch?", body: "Traders stay stopped until you start or resume each one.", confirmLabel: "Release" });
    if (yes) await run("release", () => desk.releaseAll(), "Kill switch released. Start the traders you want from the auto trader.");
  };
  const active = Object.entries(g.active);
  const changed = limits && breakers && (JSON.stringify(limits) !== JSON.stringify(g.limits) || JSON.stringify(breakers) !== JSON.stringify(g.breakers));

  return (
    <div className="space-y-4">
      <Card className={cx(g.kill_all && "border-down")}>
        <CardHeader
          icon={<Power className="size-4" />}
          title="Global kill switch"
          subtitle="One switch above every trader: closes all positions at the market and blocks every new trade."
          right={g.kill_all ? <Badge tone="down">ON since {istDateTime(g.killed_at)}</Badge> : <Badge tone="up">Off</Badge>}
        />
        {g.kill_all ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-ink">Reason: {g.kill_reason || "—"}</p>
            <Button icon={<Lock className="size-4" />} busy={busy === "release"} onClick={release}>
              Release
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Reason (kept in the audit log)" className="min-w-[260px] flex-1">
              <input className={inputClass} value={reason} maxLength={300} placeholder="e.g. unexpected news, checking a problem" onChange={(e) => setReason(e.target.value)} />
            </Field>
            <Button variant="danger" icon={<Ban className="size-4" />} busy={busy === "kill"} onClick={killAll}>
              Kill all traders
            </Button>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader icon={<ShieldAlert className="size-4" />} title="Circuit breakers" subtitle="Tripped automatically; a halt stops new trades, a caution makes them smaller. Each ends by itself, or clear it here." />
        {g.portfolio_room && (
          <Notice tone="warn" className="mb-3">
            Portfolio limit reached: {g.portfolio_room}
          </Notice>
        )}
        {active.length === 0 ? (
          <p className="text-sm text-ink-2">No breaker is active.</p>
        ) : (
          <ul className="divide-y divide-line">
            {active.map(([name, b]) => (
              <li key={name} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge tone={b.kind === "halt" ? "down" : "warn"}>{b.kind === "halt" ? "Halt" : "Caution"}</Badge>
                    <span className="text-sm font-medium text-ink">{name}</span>
                    <span className="text-xs text-ink-3">{b.scope === "all" ? "all traders" : `trader ${b.scope.slice(0, 8)}`}</span>
                  </div>
                  <p className="mt-0.5 text-[13px] text-ink-2">
                    {b.why}
                    {b.until ? ` · until ${istDateTime(b.until)} IST` : ""}
                  </p>
                </div>
                <Button size="sm" icon={<X className="size-3.5" />} busy={busy === `clear:${name}`} onClick={() => run(`clear:${name}`, () => desk.clearBreaker(name), `${name} cleared.`)}>
                  Clear
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {limits && breakers && (
        <Card>
          <CardHeader
            icon={<ShieldCheck className="size-4" />}
            title="Limits and breaker settings"
            subtitle="Portfolio limits apply to all traders together; each trader also has its own risk settings."
            right={
              <Button
                variant="primary"
                icon={<Save className="size-4" />}
                disabled={!changed}
                busy={busy === "save"}
                onClick={() => run("save", () => desk.updateGovernance({ limits, breakers }), "Safety settings saved.")}
              >
                Save
              </Button>
            }
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {LIMIT_FIELDS.map((f) => (
              <Field key={f.key} label={f.label}>
                <input type="number" step={f.step} className={inputClass} value={limits[f.key]} onChange={(e) => setLimits({ ...limits, [f.key]: Number(e.target.value) })} />
              </Field>
            ))}
            {BREAKER_FIELDS.map((f) => (
              <Field key={f.key} label={f.label}>
                <input type="number" step={f.step} className={inputClass} value={breakers[f.key]} onChange={(e) => setBreakers({ ...breakers, [f.key]: Number(e.target.value) })} />
              </Field>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <CardHeader
          icon={<KeyRound className="size-4" />}
          title="Real-money trading"
          subtitle="Off by default. A trader sends real orders through Upstox only when every gate below is open; otherwise it paper-trades."
        />
        <Notice tone="warn" icon={<AlertTriangle className="size-4" />} className="mb-4">
          Real orders lose real money. The live broker path has not been tested against a real Upstox account. Upstox needs its OAuth access token (not the analytics token) and, for algos, a registered static IP.
        </Notice>
        <div className="mb-4 flex flex-wrap gap-2 text-[13px]">
          <Badge tone={g.live_trading_enabled ? "warn" : "neutral"}>LIVE_TRADING_ENABLED {g.live_trading_enabled ? "on" : "off"}</Badge>
          <Badge tone={g.trading_token_set ? "warn" : "neutral"}>UPSTOX_TRADING_TOKEN {g.trading_token_set ? "set" : "not set"}</Badge>
          <span className="text-ink-3">Both are set only in Backend/.env.</span>
        </div>
        {g.paper_only && (
          <Notice tone="neutral" icon={<CircleOff className="size-4" />} className="mb-4">
            {g.paper_only_text || "Real-money trading is switched off on this server: it trades on paper only."}
          </Notice>
        )}
        {g.traders.length === 0 ? (
          <p className="text-sm text-ink-3">No trader yet.</p>
        ) : (
          <div className="space-y-3">
            {g.traders.map((t) => (
              <div key={t.agent_id} className="rounded-lg border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">{t.name}</span>
                    <Badge tone={t.live ? "down" : "neutral"}>{t.live ? "REAL ORDERS" : "paper"}</Badge>
                  </div>
                  {t.permission && (
                    <Button size="sm" busy={busy === `revoke:${t.agent_id}`} onClick={() => run(`revoke:${t.agent_id}`, () => desk.revokeLive(t.agent_id), `${t.name}: real orders no longer allowed.`)}>
                      Revoke permission
                    </Button>
                  )}
                </div>
                <ul className="mt-2 grid gap-1 text-[13px] sm:grid-cols-2">
                  {t.gates.map((x) => (
                    <li key={x.gate} className="flex items-start gap-2">
                      {x.open ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-up" aria-label="open" /> : <CircleOff className="mt-0.5 size-3.5 shrink-0 text-ink-3" aria-label="closed" />}
                      <span className={x.open ? "text-ink" : "text-ink-2"}>{x.gate}</span>
                    </li>
                  ))}
                </ul>
                {t.permission ? (
                  <p className="mt-2 text-[13px] text-ink-2">
                    Allowed {istDateTime(t.permission.granted_at)} · most {rs(t.permission.max_order_value, 0)} an order{t.permission.note ? ` · ${t.permission.note}` : ""}
                  </p>
                ) : g.paper_only ? null : (
                  <div className="mt-3 flex flex-wrap items-end gap-3">
                    <Field label={`Type "${g.live_phrase}"`} className="min-w-[240px] flex-1">
                      <input className={inputClass} value={phrase[t.agent_id] || ""} onChange={(e) => setPhrase({ ...phrase, [t.agent_id]: e.target.value })} autoComplete="off" />
                    </Field>
                    <Field label="Most ₹ an order">
                      <input
                        type="number"
                        min={1000}
                        step={1000}
                        className={inputClass.replace("w-full ", "") + " w-36"}
                        value={maxValue[t.agent_id] ?? 50000}
                        onChange={(e) => setMaxValue({ ...maxValue, [t.agent_id]: Number(e.target.value) })}
                      />
                    </Field>
                    <Button
                      variant="danger"
                      disabled={(phrase[t.agent_id] || "").trim() !== g.live_phrase}
                      busy={busy === `grant:${t.agent_id}`}
                      onClick={async () => {
                        const yes = await confirm({
                          title: `Allow real orders for ${t.name}?`,
                          body: "Real orders are still sent only when every other gate is open too (the .env switches and the trader's broker setting).",
                          confirmLabel: "Allow real orders",
                          danger: true,
                        });
                        if (yes)
                          await run(`grant:${t.agent_id}`, () => desk.grantLive(t.agent_id, { phrase: (phrase[t.agent_id] || "").trim(), max_order_value: maxValue[t.agent_id] ?? 50000 }), `${t.name}: real orders allowed.`);
                      }}
                    >
                      Allow real orders
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// --- audit log ----------------------------------------------------------------------------------------------------------

function Audit() {
  const data = useApi(() => desk.audit({ limit: 300 }), []);
  if (data.loading && !data.data) return <Loading />;
  if (data.error && !data.data) return <ErrorNote message={data.error} onRetry={data.refresh} />;
  const rows = data.data!.entries;
  return (
    <Card pad={false}>
      <div className="p-5 pb-0">
        <CardHeader
          icon={<ScrollText className="size-4" />}
          title="Audit log"
          subtitle="Every start, stop, kill, setting change, hand-made exit or order change, breaker and permission, newest first."
          right={
            <Button size="sm" icon={<RefreshCw className="size-3.5" />} onClick={data.refresh}>
              Refresh
            </Button>
          }
        />
      </div>
      {rows.length === 0 ? (
        <Empty title="Nothing logged yet" icon={<Activity className="size-5" />} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-2">
              <tr className="border-b border-line">
                <th className="px-5 py-2 font-medium">When (IST)</th>
                <th className="px-3 py-2 font-medium">Who</th>
                <th className="px-3 py-2 font-medium">Action</th>
                <th className="px-3 py-2 font-medium">Trader</th>
                <th className="px-5 py-2 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line align-top last:border-0">
                  <td className="whitespace-nowrap px-5 py-2.5 text-ink-2">{istDateTime(r.at)}</td>
                  <td className="px-3 py-2.5 text-ink-2">{r.actor}</td>
                  <td className="px-3 py-2.5">
                    <Badge tone={/kill|breaker|halt|live_granted/.test(r.action) ? "warn" : "neutral"}>{r.action.replace(/_/g, " ")}</Badge>
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">{r.target ? r.target.slice(0, 8) : "all"}</td>
                  <td className="px-5 py-2.5 text-ink">{r.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
