import { ChevronDown, ChevronRight, Database, Download, TriangleAlert } from "lucide-react";
import { Fragment, useState } from "react";
import { useFeedback } from "../components/feedback";
import { MarketCore, ResultBadge, TradeIntel, dayText, daysBefore, istToday, rs2, share, signTone, signed, tone } from "../components/tradeIntel";
import { Badge, Button, Card, CardHeader, ErrorNote, Loading, Notice, PageHeader, Segmented, Stat, Tabs, cx, inputClass } from "../components/ui";
import { friendlyError } from "../lib/api";
import { authHeaders } from "../lib/auth";
import { num } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import { optTrial } from "../lib/optTrial";
import { NOT_DEPLOYED, tiError, tradeIntel, type TiCell, type TiExport, type TiGroupBy, type TiQuery, type TiResearchQuery, type TiStats } from "../lib/tradeIntel";

// Trade intelligence: what the recorder keeps of the market and of the NIFTY options trial's decisions, for study.
// Paper records only. Nothing here trades, changes a strategy or is a validated prediction.

type Tab = "overview" | "trades" | "market" | "conditions" | "signals" | "looks" | "days" | "ranking" | "shadow" | "timeline" | "research";
const th = "py-2 pr-3 font-medium";
const err = (e: unknown) => Promise.reject(new Error(tiError(e, friendlyError)));
const LEVELS: Record<string, string> = {
  alert_70: "First alert (70%)",
  raw_slowed: "Raw series slowed",
  raw_stopped: "Raw series stopped",
  critical_only: "Only trades and signals written",
  budget: "Budget full",
};
const FEW_NOTE = (few: number) =>
  `Paper trades of strategies whose profitability is not validated. A group with under ${few} trades says nothing, and even many trades only describe the past: nothing here picks a best strategy or switches one on.`;

function Failed({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  if (!error) return null;
  return error === NOT_DEPLOYED ? <Notice className="mx-5 my-5">{NOT_DEPLOYED}</Notice> : <ErrorNote message={error} onRetry={onRetry} className="mx-5 my-5" />;
}

export default function TradeIntelligence() {
  const today = istToday();
  const [tab, setTab] = useState<Tab>("overview");
  const [from, setFrom] = useState(daysBefore(today, 30));
  const [to, setTo] = useState(today);
  const [sid, setSid] = useState("");
  const strategies = useApi(() => optTrial.overview().then((o) => o.strategies), []);
  const p: TiQuery = { from, to, sid: sid || undefined };
  const filters = tab !== "overview" && tab !== "timeline";
  return (
    <div className="space-y-5">
      <PageHeader
        title="Trade intelligence"
        subtitle="The market recorded every minute of the session (NIFTY, its 50 members, sectors, the option chain, indicators, the 13 engines, news and global markets) and every signal, trade and exit of the NIFTY options trial, with the market at each decision. For study: nothing here trades or changes a strategy."
      />
      <Card pad={false}>
        <div className="px-5 pt-4">
          <Tabs<Tab>
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "overview", label: "Overview" },
              { value: "trades", label: "Trades" },
              { value: "market", label: "By market" },
              { value: "conditions", label: "Strategy × condition" },
              { value: "signals", label: "Signals & rejected" },
              { value: "looks", label: "Every look" },
              { value: "days", label: "Days" },
              { value: "ranking", label: "Ranking" },
              { value: "shadow", label: "Shadow" },
              { value: "timeline", label: "Market timeline" },
              { value: "research", label: "Research data" },
            ]}
          />
          {filters && (
            <div className="flex flex-wrap items-end gap-3 py-3">
              <label className="text-xs text-ink-3">
                From
                <input type="date" className={cx(inputClass, "mt-1 w-40")} value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
              </label>
              <label className="text-xs text-ink-3">
                To
                <input type="date" className={cx(inputClass, "mt-1 w-40")} value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} />
              </label>
              <label className="text-xs text-ink-3">
                Strategy
                <select className={cx(inputClass, "mt-1 w-56")} value={sid} onChange={(e) => setSid(e.target.value)}>
                  <option value="">All strategies</option>
                  {(strategies.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.short || s.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
        {tab === "overview" && <Overview />}
        {tab === "trades" && <Trades p={p} />}
        {tab === "market" && <ByMarket p={p} />}
        {tab === "conditions" && <Conditions p={p} />}
        {tab === "signals" && <Signals p={p} />}
        {tab === "looks" && <Looks p={p} />}
        {tab === "days" && <Days p={p} />}
        {tab === "ranking" && <Ranking p={p} />}
        {tab === "shadow" && <Shadow p={p} />}
        {tab === "timeline" && <Timeline />}
        {tab === "research" && <Research p={p} />}
      </Card>
    </div>
  );
}

// --- overview ---------------------------------------------------------------------------------------------------------

function StatsRow({ s }: { s: TiStats }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      <Stat label="Closed trades" value={s.trades} sub={`${s.days} session${s.days === 1 ? "" : "s"}`} />
      <Stat label="Win rate" value={s.win_rate != null ? `${num(s.win_rate, 0)}%` : "—"} sub={s.win_rate_95 ? `95%: ${s.win_rate_95[0]}–${s.win_rate_95[1]}%` : undefined} />
      <Stat label="Net" value={<span className={tone(s.net)}>{rs2(s.net)}</span>} sub={s.avg_net != null ? `avg ${rs2(s.avg_net)}` : undefined} />
      <Stat label="Profit factor" value={s.profit_factor != null ? num(s.profit_factor, 2) : "—"} />
      <Stat label="Avg win / loss" value={`${rs2(s.avg_win)} / ${rs2(s.avg_loss)}`} />
      <Stat label="Max drawdown" value={<span className="text-down">{rs2(s.max_drawdown_rs)}</span>} />
    </div>
  );
}

function Overview() {
  const st = useApi(() => tradeIntel.status().catch(err), []);
  const sto = useApi(() => tradeIntel.storage().catch(err), []);
  const today = istToday();
  const tr = useApi(() => tradeIntel.trades({ from: daysBefore(today, 365), to: today }).catch(err), []);
  useEvery(st.refresh, 30_000);
  const s = st.data?.status;
  return (
    <div className="space-y-5 px-5 py-5">
      <Failed error={st.error} onRetry={st.refresh} />
      {st.data && (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-ink">Recorder</h3>
          {st.data.running && s ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              <Stat label="State" value={<Badge tone={s.errors ? "warn" : "up"}>{s.note ?? "recording"}</Badge>} sub={s.lease ?? undefined} />
              <Stat label="Snapshots" value={s.snapshots} sub={s.last_at ? `last look ${new Date(s.last_at * 1000).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour12: false })}` : undefined} />
              <Stat label="Written" value={s.written} sub={`${s.queue} waiting`} />
              <Stat label="Dropped" value={s.dropped} />
              <Stat label="Raw series" value={s.raw} />
              <Stat label="Errors" value={s.errors} title={s.last_error ?? undefined} sub={s.last_error ? s.last_error.slice(0, 60) : undefined} />
            </div>
          ) : (
            <Notice>{st.data.why_not ?? "The recorder is not running on the server instance that answered."}</Notice>
          )}
          {st.data.health && st.data.health.length > 0 && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {st.data.health.map((h) => (
                <div key={h.check} className="flex items-start gap-2 rounded-lg border border-line px-3 py-2">
                  <Badge tone={h.state === "ok" ? "up" : h.state === "warn" ? "warn" : "down"}>{h.state === "ok" ? "OK" : h.state === "warn" ? "Check" : "Problem"}</Badge>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium capitalize text-ink">{h.check}</div>
                    <div className="text-xs text-ink-3">{h.text}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="mt-2 text-xs text-ink-3">
            Not recorded (no source this server can reach): {Object.entries(st.data.unavailable).map(([k, v]) => `${k} (${v})`).join("; ")}.
          </p>
        </div>
      )}
      {sto.data && (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-ink">Storage</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Database" value={`${num(sto.data.used_mb, 1)} MB`} sub={`of a ${num(sto.data.quota_mb, 0)} MB budget`} />
            <Stat label="Trade intelligence" value={`${num(sto.data.trade_intel_mb, 1)} MB`} sub={`${sto.data.sessions} session${sto.data.sessions === 1 ? "" : "s"} recorded`} />
            <Stat label="A session" value={sto.data.per_session_mb != null ? `${num(sto.data.per_session_mb, 1)} MB` : "—"} sub="uncompressed" />
            <Stat label="Sessions left" value={sto.data.sessions_left ?? "—"} sub="at this rate" />
          </div>
          {sto.data.pct != null && (
            <div className="mt-3">
              <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(100 * sto.data.pct)} aria-label="Database used">
                <div className={cx("h-full rounded-full", sto.data.pct >= 0.9 ? "bg-down" : sto.data.pct >= 0.7 ? "bg-warn" : "bg-accent")} style={{ width: `${Math.min(100, 100 * sto.data.pct)}%` }} />
              </div>
              <div className="mt-1 text-xs text-ink-3">{num(100 * sto.data.pct, 1)}% of the budget used{sto.data.growth_how ? ` · growth: ${sto.data.growth_how}` : ""}</div>
            </div>
          )}
          {sto.data.projection && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-[13px] tabular-nums">
                <thead>
                  <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                    <th className={cx(th, "pl-3")}>Level</th>
                    <th className={cx(th, "text-right")}>At</th>
                    <th className={cx(th, "text-right")}>Sessions left</th>
                    <th className={cx(th, "pr-3")}>About</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(sto.data.projection).map(([k, m]) => (
                    <tr key={k} className="border-b border-line">
                      <td className="py-2 pl-3 pr-3 text-ink">{LEVELS[k] ?? k}</td>
                      <td className="py-2 pr-3 text-right">{num(m.at_mb, 0)} MB</td>
                      <td className="py-2 pr-3 text-right">{m.sessions_left ?? "—"}</td>
                      <td className="py-2 pr-3 text-ink-2">{m.about ? dayText(m.about) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(sto.data.alerts ?? []).length > 0 && (
            <Notice tone="warn" icon={<TriangleAlert className="size-4" />} className="mt-3">
              {(sto.data.alerts ?? []).slice(0, 3).map((a) => `${dayText(a.day)}: ${a.text}`).join(" · ")}
            </Notice>
          )}
          {sto.data.archive && (
            <p className="mt-2 text-xs text-ink-3">
              Archive:{" "}
              {sto.data.archive.files
                ? `${sto.data.archive.verified ?? 0} of ${sto.data.archive.files} day files verified (${num(sto.data.archive.raw_mb ?? 0, 1)} MB → ${num(sto.data.archive.archive_mb ?? 0, 1)} MB); ${sto.data.archive.deleted_from_db ?? 0} deleted from the database after a verified archive.`
                : "off. Nothing is archived, and nothing is ever deleted without a verified archive and the owner's retention setting."}
            </p>
          )}
          <p className="mt-2 text-xs text-ink-3">{sto.data.note}.</p>
        </div>
      )}
      {tr.data && (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-ink">The last 12 months</h3>
          <StatsRow s={tr.data.summary.all} />
          {tr.data.summary.strategies.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[720px] text-[13px] tabular-nums">
                <thead>
                  <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                    <th className={cx(th, "pl-3")}>Strategy</th>
                    <th className={cx(th, "text-right")}>Trades</th>
                    <th className={cx(th, "text-right")}>Win rate (95%)</th>
                    <th className={cx(th, "text-right")}>Net</th>
                    <th className={cx(th, "text-right")}>Profit factor</th>
                    <th className={cx(th, "pr-3 text-right")}>Drawdown</th>
                  </tr>
                </thead>
                <tbody>
                  {tr.data.summary.strategies.map((x) => (
                    <tr key={x.sid} className={cx("border-b border-line", x.few && "text-ink-3")}>
                      <td className="py-2 pl-3 pr-3 text-ink">{x.name}</td>
                      <td className="py-2 pr-3 text-right">{x.trades}</td>
                      <td className="py-2 pr-3 text-right">
                        {x.win_rate != null ? `${num(x.win_rate, 0)}%` : "—"} {x.win_rate_95 && <span className="text-ink-3">({x.win_rate_95[0]}–{x.win_rate_95[1]})</span>}
                      </td>
                      <td className={cx("py-2 pr-3 text-right", tone(x.net))}>{rs2(x.net)}</td>
                      <td className="py-2 pr-3 text-right">{x.profit_factor != null ? num(x.profit_factor, 2) : "—"}</td>
                      <td className="py-2 pr-3 text-right text-down">{rs2(x.max_drawdown_rs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Notice tone="warn" icon={<TriangleAlert className="size-4" />} className="mt-3">
            {FEW_NOTE(20)}
          </Notice>
        </div>
      )}
    </div>
  );
}

// --- trades -----------------------------------------------------------------------------------------------------------

function Trades({ p }: { p: TiQuery }) {
  const r = useApi(() => tradeIntel.trades(p).catch(err), [p.from, p.to, p.sid]);
  const [open, setOpen] = useState<string | null>(null);
  useEvery(r.refresh, 60_000);
  const rows = r.data ? [...r.data.trades].reverse() : [];
  return (
    <>
      {r.loading && !r.data && <Loading className="px-5 py-5" />}
      <Failed error={r.data ? null : r.error} onRetry={r.refresh} />
      {r.data && (
        <>
          <div className="px-5 pb-4">
            <StatsRow s={r.data.summary.all} />
          </div>
          <div className="@container overflow-x-auto">
            <table className="w-full min-w-[1180px] text-[13px] tabular-nums">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                  <th className={cx(th, "pl-5")}>Day</th>
                  <th className={th}>Strategy</th>
                  <th className={th}>In → out</th>
                  <th className={th}>Structure</th>
                  <th className={cx(th, "text-right")}>Net</th>
                  <th className={th}>Result</th>
                  <th className={th}>Exit</th>
                  <th className={cx(th, "text-right")} title="NIFTY futures on the previous close, when it decided">NIFTY</th>
                  <th className={cx(th, "text-right")}>VIX</th>
                  <th className={cx(th, "text-right")} title="The NIFTY 50's members up, when it decided">N50 up</th>
                  <th className={th}>Regime</th>
                  <th className={cx(th, "pr-5")}>Sentiment</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={12} className="px-5 py-6 text-center text-sm text-ink-3">
                      No trade in these days{p.sid ? " for this strategy" : ""}.
                    </td>
                  </tr>
                )}
                {rows.map((t) => (
                  <Fragment key={t.trade_id}>
                    <tr className={cx("cursor-pointer border-b border-line hover:bg-surface-2", open === t.trade_id && "bg-surface-2")} onClick={() => setOpen(open === t.trade_id ? null : t.trade_id)}>
                      <td className="whitespace-nowrap py-2 pl-5 pr-3">
                        {open === t.trade_id ? <ChevronDown className="mr-1 inline size-3.5" /> : <ChevronRight className="mr-1 inline size-3.5" />}
                        {dayText(t.day)}
                      </td>
                      <td className="py-2 pr-3 text-ink">{t.strategy_name}</td>
                      <td className="whitespace-nowrap py-2 pr-3">
                        {t.entry_time?.slice(0, 5) ?? "—"} → {t.open ? <Badge tone="up">open</Badge> : t.exit_time?.slice(0, 5) ?? "—"}
                      </td>
                      <td className="max-w-[220px] truncate py-2 pr-3 text-ink-2" title={t.structure}>{t.structure || "—"}</td>
                      <td className={cx("whitespace-nowrap py-2 pr-3 text-right font-medium", tone(t.net))}>{t.net != null ? rs2(t.net) : "—"}</td>
                      <td className="py-2 pr-3"><ResultBadge r={t.result} /></td>
                      <td className="py-2 pr-3 text-ink-2" title={t.exit_reason ?? undefined}>{t.open ? "—" : t.exit_kind ?? "—"}</td>
                      {t.m_snapshot_id == null ? (
                        <td colSpan={5} className="py-2 pr-5 text-xs text-ink-3">no snapshot before this entry</td>
                      ) : (
                        <>
                          <td className={cx("py-2 pr-3 text-right", signTone(t.m_fut_change_pct))}>{signed(t.m_fut_change_pct)}</td>
                          <td className="py-2 pr-3 text-right">{t.m_vix != null ? num(t.m_vix, 2) : "—"}</td>
                          <td className="py-2 pr-3 text-right">{share(t.m_breadth_pct_up)}</td>
                          <td className="py-2 pr-3">{t.m_regime ?? "—"}</td>
                          <td className="py-2 pr-5">{t.m_sentiment ?? "—"}</td>
                        </>
                      )}
                    </tr>
                    {open === t.trade_id && (
                      <tr className="border-b border-line">
                        <td colSpan={12} className="p-0">
                          <div className="sticky left-0 w-[100cqw] px-5 py-4">
                            <TradeIntel id={t.trade_id} open={t.open} />
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-5 py-3 text-xs text-ink-3">{r.data.note}</p>
        </>
      )}
    </>
  );
}

// --- by market --------------------------------------------------------------------------------------------------------

const DIMS = "strategy,regime,trend,vix,vix_move,gap,move,breadth,sentiment,news,pcr,iv_rank,dte,weekday,time,direction,sector,exit";

function ByMarket({ p }: { p: TiQuery }) {
  const r = useApi(() => tradeIntel.analytics({ ...p, by: DIMS }).catch(err), [p.from, p.to, p.sid]);
  const [dim, setDim] = useState("regime");
  const x = r.data;
  const g = x?.by[dim];
  return (
    <div className="pb-2">
      {r.loading && !x && <Loading className="px-5 py-5" />}
      <Failed error={x ? null : r.error} onRetry={r.refresh} />
      {x && (
        <>
          <div className="flex flex-wrap items-center gap-3 px-5 pb-3">
            <label className="text-xs text-ink-3">
              Split by
              <select className={cx(inputClass, "ml-2 inline-block w-64")} value={dim} onChange={(e) => setDim(e.target.value)}>
                {Object.keys(x.by).map((k) => (
                  <option key={k} value={k}>
                    {x.by[k].label}
                  </option>
                ))}
              </select>
            </label>
            <span className="text-xs text-ink-3">{x.summary.all.trades} closed trades · the market when each one decided</span>
          </div>
          <Notice tone="warn" icon={<TriangleAlert className="size-4" />} className="mx-5 mb-3">
            {FEW_NOTE(x.few)}
          </Notice>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-[13px] tabular-nums">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                  <th className={cx(th, "pl-5")}>{g?.label}</th>
                  <th className={cx(th, "text-right")}>Trades</th>
                  <th className={cx(th, "text-right")}>Won</th>
                  <th className={cx(th, "text-right")} title="The 95% Wilson interval: how little a small sample says">Win rate (95%)</th>
                  <th className={cx(th, "text-right")}>Net</th>
                  <th className={cx(th, "text-right")}>Avg a trade</th>
                  <th className={cx(th, "text-right")}>Profit factor</th>
                  <th className={cx(th, "pr-5 text-right")}>Drawdown</th>
                </tr>
              </thead>
              <tbody>
                {(g?.groups ?? []).length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-5 py-6 text-center text-sm text-ink-3">No closed trade in these days.</td>
                  </tr>
                )}
                {(g?.groups ?? []).map((c) => (
                  <tr key={c.value} className={cx("border-b border-line", c.few && "text-ink-3")} title={c.few ? `Under ${x.few} trades: too few to say anything` : undefined}>
                    <td className="py-2 pl-5 pr-3 text-ink">{c.value}</td>
                    <td className="py-2 pr-3 text-right">{c.trades}</td>
                    <td className="py-2 pr-3 text-right">{c.wins}</td>
                    <td className="py-2 pr-3 text-right">
                      {c.win_rate != null ? `${num(c.win_rate, 0)}%` : "—"}
                      {c.win_rate_95 && <span className="text-ink-3"> ({c.win_rate_95[0]}–{c.win_rate_95[1]})</span>}
                      {c.few ? " *" : ""}
                    </td>
                    <td className={cx("py-2 pr-3 text-right", tone(c.net))}>{rs2(c.net)}</td>
                    <td className={cx("py-2 pr-3 text-right", tone(c.avg_net))}>{rs2(c.avg_net)}</td>
                    <td className="py-2 pr-3 text-right">{c.profit_factor != null ? num(c.profit_factor, 2) : "—"}</td>
                    <td className="py-2 pr-5 text-right text-down">{rs2(c.max_drawdown_rs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(g?.groups ?? []).some((c) => c.few) && <p className="px-5 pt-2 text-xs text-ink-3">* under {x.few} trades: too few to say anything.</p>}
        </>
      )}
    </div>
  );
}

// --- signals and rejected ---------------------------------------------------------------------------------------------

const FLAG_LABEL: Record<string, string> = {
  insufficient_margin: "margin", low_liquidity: "liquidity", high_spread: "spread", missing_data: "data", risk_limit: "risk", incomplete: "incomplete", strategy_disabled: "switched off",
};

// --- strategy x market condition (research, NOT VALIDATED) -----------------------------------------------------------

const MATRIX_DIMS: [string, string][] = [
  ["volatility", "Volatility (India VIX class)"], ["trend", "Trend direction"], ["trend_strength", "Trend strength"], ["structure", "Market structure"],
  ["vix", "India VIX at entry"], ["opening", "Opening gap"], ["breadth", "NIFTY 50 breadth"], ["concentration", "Index move concentration"],
  ["sector", "Strongest sector"], ["iv_level", "IV level"], ["iv_change", "IV change"], ["pcr", "Put-call ratio (OI)"], ["liquidity", "Option liquidity"],
  ["sentiment", "Sentiment"], ["news", "News / events"], ["session", "Trading session"], ["expiry", "Expiry"], ["dte", "Days to expiry"], ["weekday", "Weekday"],
];

function cellTitle(c: TiCell): string {
  if (!c.trades) return "No trades in this condition";
  const parts = [`${c.trades} trades on ${c.sessions ?? "?"} sessions`, `net ${rs2(c.net)} after charges (${rs2(c.avg_charges)} a trade)`];
  if (c.win_rate != null) parts.push(`win rate ${num(c.win_rate, 0)}%` + (c.win_rate_95 ? ` (95%: ${num(c.win_rate_95[0], 0)}–${num(c.win_rate_95[1], 0)}%)` : ""));
  if (c.expectancy_95) parts.push(`expectancy 95%: ${rs2(c.expectancy_95[0])} – ${rs2(c.expectancy_95[1])}`);
  if (c.profit_factor != null) parts.push(`profit factor ${num(c.profit_factor, 2)}`);
  if (c.max_drawdown != null) parts.push(`max drawdown ${rs2(c.max_drawdown)}`);
  if (c.completeness != null) parts.push(`${num(100 * c.completeness, 0)}% complete records, ${num(100 * (c.pit_verified ?? 0), 0)}% verified before the decision`);
  return parts.join(" · ");
}

function Conditions({ p }: { p: TiQuery }) {
  const [dim, setDim] = useState("volatility");
  const [by, setBy] = useState<TiGroupBy>("strategy");
  const [source, setSource] = useState<"paper" | "shadow">("paper");
  const m = useApi(() => tradeIntel.matrix({ ...p, dim, by, source }).catch(err), [p.from, p.to, p.sid, dim, by, source]);
  return (
    <div className="space-y-4 px-5 pb-5 pt-2">
      <Notice tone="warn" icon={<TriangleAlert className="size-4" />}>
        <b>NOT VALIDATED.</b> What each strategy's trades did in each recorded market condition, net after charges. A small cell is INSUFFICIENT DATA, and the 16
        strategies trade the same market, so their trades are not independent: nothing here picks or switches on a strategy.
      </Notice>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-ink-3">
          Condition
          <select className={cx(inputClass, "mt-1 w-64")} value={dim} onChange={(e) => setDim(e.target.value)}>
            {MATRIX_DIMS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Segmented label="Rows" value={by} onChange={setBy} options={GROUP_BY} />
        <Segmented
          label="Trades"
          value={source}
          onChange={setSource}
          options={[
            { value: "paper", label: "Paper" },
            { value: "shadow", label: "Shadow (hypothetical)" },
          ]}
        />
      </div>
      <Failed error={m.error} onRetry={m.refresh} />
      {m.loading && !m.data && <Loading />}
      {m.data && (
        <>
          {m.data.rows.length === 0 ? (
            <Notice>No closed {source === "shadow" ? "shadow" : "paper"} trades on these dates.</Notice>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] tabular-nums" style={{ minWidth: 240 + 150 * m.data.classes.length }}>
                <thead>
                  <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                    <th className={cx(th, "pl-3")}>{by === "strategy" ? "Strategy" : by === "version" ? "Strategy · version" : "Strategy · version · book"}</th>
                    <th className={cx(th, "text-right")}>Trades</th>
                    {m.data.classes.map((c) => (
                      <th key={c} className={cx(th, "text-right capitalize")}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {m.data.rows.map((r) => (
                    <tr key={r.key} className="border-b border-line align-top">
                      <td className="py-2 pl-3 pr-3 text-ink">
                        {r.name}
                        {by !== "strategy" && <div className="text-[11px] text-ink-3">{r.key.split("|").slice(1).map((x) => x.slice(0, 12)).join(" · ")}</div>}
                      </td>
                      <td className="py-2 pr-3 text-right">{r.trades}</td>
                      {m.data!.classes.map((c) => {
                        const x = r.cells[c];
                        return (
                          <td key={c} className="py-2 pr-3 text-right" title={cellTitle(x)}>
                            {x.trades ? (
                              <>
                                <div className={tone(x.net)}>{rs2(x.net)}</div>
                                <div className="text-[11px] text-ink-3">
                                  {x.trades} tr · {x.win_rate != null ? `${num(x.win_rate, 0)}%` : "—"}
                                  {x.profit_factor != null ? ` · PF ${num(x.profit_factor, 2)}` : ""}
                                </div>
                                {x.status !== "RESEARCH" && <div className="text-[10px] uppercase text-warn">{x.status.toLowerCase()}</div>}
                              </>
                            ) : (
                              <span className="text-ink-3">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-ink-3">
            {m.data.label}: the class recorded in each trade's decision snapshot; "not known" is its own column (never counted as neutral). Hover a cell for its sample, intervals,
            profit factor and drawdown. {source === "shadow" && "Shadow trades are hypothetical: never in a paper book's P&L."}
          </p>
        </>
      )}
    </div>
  );
}

// --- every look of each strategy (no-trade evaluations) ------------------------------------------------------------------

const STATUS_LABEL: Record<string, string> = {
  NO_SIGNAL: "No signal", OUTSIDE_ENTRY_WINDOW: "Outside its entry window", POSITION_ALREADY_OPEN: "Position open", STALE_DATA: "Stale data",
  MISSING_DATA: "Missing data", SIGNAL_GENERATED: "Signal", TRADE_EXECUTED: "Traded", INSUFFICIENT_MARGIN: "Margin", LOW_LIQUIDITY: "Liquidity",
  CONTRACT_UNAVAILABLE: "No contract", RULE_NOT_MET: "Rule not met", ENTRY_REFUSED: "Entry refused", DAY_FILTERED: "Day filtered", DONE_FOR_DAY: "Done for the day",
  MAX_TRADES_REACHED: "Max trades", STRATEGY_OFF: "Off", BOOK_OUTDATED: "Book outdated", SYSTEM_ERROR: "Error",
};

function Looks({ p }: { p: TiQuery }) {
  const [mode, setMode] = useState<"paper" | "shadow">("paper");
  const e = useApi(() => tradeIntel.evaluations({ ...p, mode }).catch(err), [p.from, p.to, p.sid, mode]);
  return (
    <div className="space-y-4 px-5 pb-5 pt-2">
      <Segmented
        label="Books"
        value={mode}
        onChange={setMode}
        options={[
          { value: "paper", label: "Paper" },
          { value: "shadow", label: "Shadow" },
        ]}
      />
      <Failed error={e.error} onRetry={e.refresh} />
      {e.loading && !e.data && <Loading />}
      {e.data && (
        <>
          {e.data.strategies.length === 0 ? (
            <Notice>No evaluations recorded on these dates (they are recorded from the Phase 3 recorder on; earlier days have none).</Notice>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1200px] text-[13px] tabular-nums">
                <thead>
                  <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                    <th className={cx(th, "pl-3")}>Strategy</th>
                    <th className={cx(th, "text-right")}>Sessions</th>
                    <th className={cx(th, "text-right")} title="Sessions it looked at without a trade">No trade</th>
                    <th className={cx(th, "text-right")} title="Minutes switched on, sampled once a minute">Minutes on</th>
                    <th className={cx(th, "text-right")} title="Session minutes the recorder did not watch (down or not holding the lease): never counted as no-trade time">
                      Not watched
                    </th>
                    <th className={cx(th, "text-right")} title="One a look">Looks</th>
                    <th className={cx(th, "text-right")} title="Signals the strategy's rules gave (SIGNAL_GENERATED)">Signals</th>
                    <th className={cx(th, "text-right")} title="Signals entered as paper trades (TRADE_EXECUTED)">Executed</th>
                    <th className={th}>What the looks found</th>
                    <th className={cx(th, "pr-3")}>Most frequent reasons</th>
                  </tr>
                </thead>
                <tbody>
                  {e.data.strategies.map((g) => (
                    <tr key={g.sid} className="border-b border-line align-top">
                      <td className="py-2 pl-3 pr-3 text-ink">{g.name}</td>
                      <td className="py-2 pr-3 text-right">{g.sessions}</td>
                      <td className="py-2 pr-3 text-right">{g.no_trade_sessions}</td>
                      <td className="py-2 pr-3 text-right">{num(g.minutes_on, 0)}</td>
                      <td className="py-2 pr-3 text-right text-ink-3">{g.minutes_unobserved != null ? num(g.minutes_unobserved, 0) : "—"}</td>
                      <td className="py-2 pr-3 text-right">{num(g.totals.looks, 0)}</td>
                      <td className="py-2 pr-3 text-right">{g.totals.signals != null ? num(g.totals.signals, 0) : "—"}</td>
                      <td className="py-2 pr-3 text-right">{g.totals.executions != null ? num(g.totals.executions, 0) : "—"}</td>
                      <td className="py-2 pr-3 text-xs text-ink-2">
                        {Object.entries(g.totals.counts)
                          .sort((a, b) => b[1] - a[1])
                          .map(([k, v]) => `${STATUS_LABEL[k] ?? k} ${num(v, 0)} (${share(g.totals.looks ? v / g.totals.looks : null)})`)
                          .join(" · ")}
                        {g.totals.outcomes && Object.keys(g.totals.outcomes).length > 0 && (
                          <div className="mt-1 text-ink-3">
                            Signal outcomes:{" "}
                            {Object.entries(g.totals.outcomes)
                              .sort((a, b) => b[1] - a[1])
                              .map(([k, v]) => `${STATUS_LABEL[k] ?? k} ${num(v, 0)}`)
                              .join(" · ")}
                          </div>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-xs text-ink-3">
                        {g.totals.top_reasons
                          .slice(0, 3)
                          .map((x) => {
                            const [code, ...rest] = x.reason.split(": ");
                            return `${STATUS_LABEL[code] ?? code}: ${rest.join(": ")} (${num(x.looks, 0)})`;
                          })
                          .join("; ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-ink-3">
            {e.data.note.charAt(0).toUpperCase() + e.data.note.slice(1)}. A strategy reports its state, not each condition's result: no condition is made up.
          </p>
        </>
      )}
    </div>
  );
}

function Signals({ p }: { p: TiQuery }) {
  const s = useApi(() => tradeIntel.signals(p).catch(err), [p.from, p.to, p.sid]);
  const rj = useApi(() => tradeIntel.rejected(p).catch(err), [p.from, p.to, p.sid]);
  const rows = s.data ? [...s.data.signals].reverse() : [];
  return (
    <div className="pb-2">
      {s.loading && !s.data && <Loading className="px-5 py-5" />}
      <Failed error={s.data ? null : s.error} onRetry={s.refresh} />
      {rj.data && (
        <div className="flex flex-wrap gap-2 px-5 pb-3 text-xs">
          <span className="text-ink-3">{rj.data.count} rejected:</span>
          {Object.entries(rj.data.flags).filter(([, n]) => n > 0).map(([k, n]) => (
            <Badge key={k} tone="warn">{FLAG_LABEL[k] ?? k} {n}</Badge>
          ))}
          {Object.values(rj.data.flags).every((n) => !n) && <span className="text-ink-3">none flagged</span>}
          {!!rj.data.traded_later && (
            <span className="text-ink-3">· {rj.data.traded_later} more refused at first and traded at a later look (not counted)</span>
          )}
        </div>
      )}
      {s.data && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-[13px] tabular-nums">
            <thead>
              <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                <th className={cx(th, "pl-5")}>Day · time</th>
                <th className={th}>Strategy</th>
                <th className={th}>Why it signalled</th>
                <th className={th}>Outcome</th>
                <th className={cx(th, "text-right")} title="Looks it was tried at">Tries</th>
                <th className={cx(th, "text-right")} title="NIFTY futures 15 minutes after the signal">+15 min</th>
                <th className={cx(th, "text-right")} title="NIFTY futures 60 minutes after the signal">+60 min</th>
                <th className={cx(th, "pr-5 text-right")}>To the close</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-6 text-center text-sm text-ink-3">No signal in these days.</td>
                </tr>
              )}
              {rows.map((x) => (
                <tr key={x._id} className="border-b border-line">
                  <td className="whitespace-nowrap py-2 pl-5 pr-3">{dayText(x.day)} <span className="text-ink-3">{x.time.slice(0, 5)}</span></td>
                  <td className="py-2 pr-3 text-ink">{x.strategy_name}</td>
                  <td className="max-w-[260px] truncate py-2 pr-3 text-ink-2" title={x.why ?? undefined}>{x.why ?? "—"}</td>
                  <td className="max-w-[260px] py-2 pr-3" title={x.rejection ?? undefined}>
                    {x.outcome === "traded" ? <Badge tone="up">traded</Badge> : <span className="text-ink-2">{x.outcome}{x.rejection ? `: ${x.rejection}` : ""}</span>}
                  </td>
                  <td className="py-2 pr-3 text-right">{x.attempts}</td>
                  <td className={cx("py-2 pr-3 text-right", signTone(x.subsequent?.chg_15m_pct))}>{signed(x.subsequent?.chg_15m_pct)}</td>
                  <td className={cx("py-2 pr-3 text-right", signTone(x.subsequent?.chg_60m_pct))}>{signed(x.subsequent?.chg_60m_pct)}</td>
                  <td className={cx("py-2 pr-5 text-right", signTone(x.subsequent?.chg_close_pct))}>{signed(x.subsequent?.chg_close_pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-5 pt-2 text-xs text-ink-3">NIFTY's movement after a signal is written after the close. A rejected signal's would-be P&L is never added to any book.</p>
        </div>
      )}
    </div>
  );
}

// --- days -------------------------------------------------------------------------------------------------------------

function Days({ p }: { p: TiQuery }) {
  const r = useApi(() => tradeIntel.days(p).catch(err), [p.from, p.to, p.sid]);
  const rows = r.data ? [...r.data.days].reverse() : [];
  return (
    <div className="pb-2">
      {r.loading && !r.data && <Loading className="px-5 py-5" />}
      <Failed error={r.data ? null : r.error} onRetry={r.refresh} />
      {r.data && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-[13px] tabular-nums">
            <thead>
              <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                <th className={cx(th, "pl-5")}>Day</th>
                <th className={th}>Strategy</th>
                <th className={cx(th, "text-right")}>Signals</th>
                <th className={cx(th, "text-right")}>Rejected</th>
                <th className={cx(th, "text-right")}>Trades</th>
                <th className={cx(th, "text-right")}>Won</th>
                <th className={cx(th, "text-right")}>Net</th>
                <th className={cx(th, "text-right")}>Drawdown</th>
                <th className={cx(th, "pr-5")}>No trade because</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-5 py-6 text-center text-sm text-ink-3">No day recorded in these dates yet (each is written after the close).</td>
                </tr>
              )}
              {rows.map((d) => (
                <tr key={d._id} className="border-b border-line">
                  <td className="whitespace-nowrap py-2 pl-5 pr-3">{dayText(d.day)}</td>
                  <td className="py-2 pr-3 text-ink">{d.strategy_name}</td>
                  <td className="py-2 pr-3 text-right">{d.signals}</td>
                  <td className="py-2 pr-3 text-right">{d.rejected}</td>
                  <td className="py-2 pr-3 text-right">{d.trades}</td>
                  <td className="py-2 pr-3 text-right">{d.wins}</td>
                  <td className={cx("py-2 pr-3 text-right font-medium", tone(d.net))}>{rs2(d.net)}</td>
                  <td className="py-2 pr-3 text-right text-down">{rs2(d.max_drawdown_rs)}</td>
                  <td className="max-w-[280px] truncate py-2 pr-5 text-ink-3" title={d.blocked ?? d.skipped ?? undefined}>{d.trades ? "" : d.blocked ?? d.skipped ?? "no signal"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// --- the market timeline ----------------------------------------------------------------------------------------------

function Timeline() {
  const [day, setDay] = useState(istToday());
  const [sel, setSel] = useState<string | null>(null);
  const r = useApi(() => tradeIntel.snapshots(day).catch(err), [day]);
  const one = useApi(() => (sel ? tradeIntel.snapshot(sel).catch(err) : Promise.resolve(null)), [sel]);
  useEvery(r.refresh, 60_000, day === istToday());
  const rows = r.data ? [...r.data.snapshots].reverse() : [];
  return (
    <div className="pb-2">
      <div className="flex flex-wrap items-end gap-3 px-5 py-3">
        <label className="text-xs text-ink-3">
          Session
          <input type="date" className={cx(inputClass, "mt-1 w-40")} value={day} max={istToday()} onChange={(e) => e.target.value && (setDay(e.target.value), setSel(null))} />
        </label>
        {r.data && <span className="text-xs text-ink-3">{r.data.count} snapshots</span>}
      </div>
      {r.loading && !r.data && <Loading className="px-5 py-5" />}
      <Failed error={r.data ? null : r.error} onRetry={r.refresh} />
      {r.data && (
        <div className="grid gap-4 px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="max-h-[640px] overflow-auto rounded-lg border border-line">
            <table className="w-full text-[13px] tabular-nums">
              <thead className="sticky top-0 bg-surface-2">
                <tr className="text-left text-ink-3">
                  <th className={cx(th, "pl-3")}>Time</th>
                  <th className={cx(th, "text-right")}>NIFTY fut</th>
                  <th className={cx(th, "text-right")}>VIX</th>
                  <th className={th}>Regime</th>
                  <th className={cx(th, "text-right")}>N50 up</th>
                  <th className={cx(th, "text-right")}>Sentiment</th>
                  <th className={cx(th, "pr-3 text-right")}>PCR</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-sm text-ink-3">No snapshot on this day (the recorder runs in market hours).</td>
                  </tr>
                )}
                {rows.map((x) => (
                  <tr key={x.id} className={cx("cursor-pointer border-t border-line hover:bg-surface-2", sel === x.id && "bg-surface-2")} onClick={() => setSel(x.id)}>
                    <td className="whitespace-nowrap py-1.5 pl-3 pr-3">
                      {x.time.slice(0, 5)} {x.kind !== "periodic" && <Badge className="ml-1">{x.kind.replace("_", " ")}</Badge>}
                      {x.missing > 0 && <span className="ml-1 text-warn" title={`${x.missing} parts not read`}>•</span>}
                    </td>
                    <td className="whitespace-nowrap py-1.5 pr-3 text-right">
                      {x.fut != null ? num(x.fut, 1) : "—"} <span className={signTone(x.fut_change_pct)}>{signed(x.fut_change_pct)}</span>
                    </td>
                    <td className="py-1.5 pr-3 text-right">{x.vix != null ? num(x.vix, 2) : "—"}</td>
                    <td className="max-w-[160px] truncate py-1.5 pr-3" title={x.labels?.join(", ")}>{x.regime ?? "—"}</td>
                    <td className="py-1.5 pr-3 text-right">{share(x.pct_up)}</td>
                    <td className={cx("py-1.5 pr-3 text-right", signTone(x.sentiment))}>{x.sentiment != null ? num(x.sentiment, 2) : "—"}</td>
                    <td className="py-1.5 pr-3 text-right">{x.pcr != null ? num(x.pcr, 2) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            {!sel && <p className="text-sm text-ink-3">Pick a minute to see the market then.</p>}
            {sel && one.loading && !one.data && <Loading />}
            {sel && one.data && <MarketCore m={one.data} title="The market" />}
            {sel && one.error && <p className="text-sm text-ink-3">{one.error}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

// --- research data ----------------------------------------------------------------------------------------------------

const EXPORTS: { value: TiExport; label: string }[] = [
  { value: "trades", label: "Trades (with the market at the decision)" },
  { value: "legs", label: "Legs" },
  { value: "events", label: "Trade events" },
  { value: "signals", label: "Signals" },
  { value: "rejected", label: "Rejected signals" },
  { value: "days", label: "Days" },
  { value: "learning", label: "Post-trade analyses" },
  { value: "snapshots", label: "Market snapshots" },
  { value: "data_quality", label: "Data quality" },
  { value: "ml", label: "Research dataset (point in time)" },
];

const SUIT: [string, string][] = [["regime", "Regime now"], ["vix", "India VIX now"], ["breadth", "NIFTY 50 breadth now"], ["sentiment", "Sentiment now"], ["dte", "Days to expiry"]];

const FAMILY_LABEL: Record<string, string> = {
  logistic_regression: "Logistic regression",
  random_forest: "Random forest",
  xgboost: "XGBoost",
  lightgbm: "LightGBM",
  catboost: "CatBoost",
};

function Research({ p: base }: { p: TiQuery }) {
  const { toast, confirm } = useFeedback();
  const [regime, setRegime] = useState("");
  const [groups, setGroups] = useState<string[]>([]);
  const [complete, setComplete] = useState(false);
  const [family, setFamily] = useState("");
  const p: TiResearchQuery = { ...base, regime: regime || undefined, feature_groups: groups.length ? groups.join(",") : undefined, complete_only: complete || undefined };
  const ds = useApi(() => tradeIntel.dataset(p).catch(err), [p.from, p.to, p.sid, regime, groups.join(","), complete]);
  const fe = useApi(() => tradeIntel.features().catch(() => null), []);
  const su = useApi(() => tradeIntel.suitability().catch(err), []);
  const [what, setWhat] = useState<TiExport>("trades");
  const [busy, setBusy] = useState<string | null>(null);
  const classes = Object.entries(fe.data?.regime_classes ?? {});

  const download = async (format: "csv" | "json" | "parquet") => {
    setBusy(format);
    try {
      const res = await fetch(tradeIntel.exportUrl(what, format, { ...p, family: what === "ml" && family ? family : undefined }), { headers: authHeaders() });
      if (!res.ok) {
        let detail = "";
        try {
          detail = ((await res.json()) as { detail?: string }).detail || "";
        } catch {
          detail = "";
        }
        throw new Error(res.status === 404 && detail === "Not Found" ? NOT_DEPLOYED : detail || `The download failed (${res.status}). Try again.`);
      }
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") || "")?.[1] || `tradeintel-${what}.${format}`;
      const blob = format === "csv" ? new Blob(["\ufeff" + (await res.text())], { type: "text/csv;charset=utf-8" }) : await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(e instanceof TypeError ? "The backend did not answer, so the file was not made. Check that it is running and try again." : (e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const freeze = async () => {
    const ok = await confirm({
      title: "Freeze this dataset?",
      body: "Its exact rows, feature schema and parts are written once and never replaced, then read back and checked: only a dataset that verifies is frozen. A trade recorded later never changes it. Nothing is trained.",
      confirmLabel: "Freeze",
    });
    if (!ok) return;
    setBusy("freeze");
    try {
      const r = await tradeIntel.freezeDataset(p);
      toast(r.new ? `Dataset ${r.id} frozen and verified (${r.rows} rows).` : `Dataset ${r.id} was already frozen and still verifies: the same records give the same dataset.`, "ok");
    } catch (e) {
      toast(tiError(e, friendlyError), "error");
    } finally {
      setBusy(null);
    }
  };

  const keep = async () => {
    setBusy("keep");
    try {
      const r = await tradeIntel.keepDataset(p);
      toast(r.new ? `Dataset ${r.id} kept (${r.rows} rows).` : `Dataset ${r.id} was already kept: the same records give the same dataset.`, "ok");
    } catch (e) {
      toast(tiError(e, friendlyError), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6 px-5 pb-5 pt-2">
      <div>
        <CardHeader
          icon={<Download className="size-4" />}
          title="Export"
          subtitle="These dates, strategy and filters, as a file. A Parquet file carries its metadata: schema version, feature definitions, strategy versions, source times and data quality."
        />
        {fe.data && (
          <div className="mb-3 flex flex-wrap items-end gap-3">
            <label className="text-xs text-ink-3">
              Entry regime
              <select className={cx(inputClass, "mt-1 w-48")} value={regime} onChange={(e) => setRegime(e.target.value)}>
                <option value="">Any</option>
                {classes.map(([dim, cs]) => (
                  <optgroup key={dim} label={dim.replace(/_/g, " ")}>
                    {cs.map((c) => (
                      <option key={`${dim}:${c}`} value={`${dim}:${c}`}>
                        {c}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <fieldset className="text-xs text-ink-3">
              <legend>Feature groups (research dataset)</legend>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                {fe.data.groups.map((g) => (
                  <label key={g} className="flex items-center gap-1 text-[13px] text-ink-2">
                    <input type="checkbox" checked={groups.includes(g)} onChange={(e) => setGroups(e.target.checked ? [...groups, g] : groups.filter((x) => x !== g))} />
                    {g.replace(/_/g, " ")}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex items-center gap-1.5 text-[13px] text-ink-2">
              <input type="checkbox" checked={complete} onChange={(e) => setComplete(e.target.checked)} />
              Only trades with a complete market record
            </label>
            {what === "ml" && (
              <label className="text-xs text-ink-3">
                Prepared for
                <select className={cx(inputClass, "mt-1 w-48")} value={family} onChange={(e) => setFamily(e.target.value)}>
                  <option value="">The dataset as it is</option>
                  {Object.keys(fe.data.families).map((f) => (
                    <option key={f} value={f}>
                      {FAMILY_LABEL[f] ?? f}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <select className={cx(inputClass, "w-72")} value={what} onChange={(e) => setWhat(e.target.value as TiExport)}>
            {EXPORTS.map((x) => (
              <option key={x.value} value={x.value}>
                {x.label}
              </option>
            ))}
          </select>
          {(["csv", "json", "parquet"] as const).map((f) => (
            <Button key={f} size="sm" icon={<Download className="size-4" />} busy={busy === f} disabled={!!busy} onClick={() => download(f)}>
              {f.toUpperCase()}
            </Button>
          ))}
        </div>
      </div>
      <div>
        <CardHeader
          icon={<Database className="size-4" />}
          title="Research dataset"
          subtitle="One row a closed trade: the market at its decision (only what was known then) and its outcome. Split by day, oldest first, with a day left out between the parts. No model is trained here."
          right={
            <div className="flex gap-2">
              <Button size="sm" busy={busy === "keep"} disabled={!!busy || !ds.data} onClick={keep}>
                Keep this version
              </Button>
              <Button size="sm" busy={busy === "freeze"} disabled={!!busy || !ds.data || !ds.data.rows} onClick={freeze}>
                Freeze rows
              </Button>
            </div>
          }
        />
        {ds.loading && !ds.data && <Loading />}
        {!ds.data && ds.error && (ds.error === NOT_DEPLOYED ? <Notice>{NOT_DEPLOYED}</Notice> : <ErrorNote message={ds.error} onRetry={ds.refresh} />)}
        {ds.data && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Stat label="Status" value={<Badge tone={ds.data.status === "ok" ? "up" : "warn"}>{ds.data.status}</Badge>} sub={ds.data.why ?? undefined} />
              {(["train", "valid", "test"] as const).map((k) => (
                <Stat
                  key={k}
                  label={k === "valid" ? "Validation" : k === "train" ? "Train" : "Test"}
                  value={`${ds.data?.splits[k]?.rows ?? 0} rows`}
                  sub={ds.data?.splits[k]?.from ? `${dayText(ds.data.splits[k].from)} – ${dayText(ds.data.splits[k].to)}` : "no days"}
                />
              ))}
              <Stat
                label="Left out"
                value={Object.values(ds.data.left_out).reduce((n, x) => n + (x?.length ?? 0), 0)}
                sub={
                  ds.data.filters?.pit_strict
                    ? "market not verified before the decision, or a manual / rebuilt trade"
                    : "no snapshot at or before the decision"
                }
                title={Object.entries(ds.data.left_out)
                  .filter(([, x]) => x && x.length)
                  .map(([k, x]) => `${k.replace(/_/g, " ")}: ${x!.length}`)
                  .join(" · ")}
              />
            </div>
            <p className="mt-2 text-xs text-ink-3">
              {ds.data.features.length} features, {ds.data.categories.length} categories, labels {ds.data.labels.join(", ")}. {ds.data.point_in_time}.
              {ds.data.purged && ds.data.purged.length > 0 && ` ${ds.data.purged.length} rows purged (their outcome reaches the next part).`}
              {ds.data.market_incomplete && ds.data.market_incomplete.length > 0 && ` ${ds.data.market_incomplete.length} trades have gaps in their market record.`}
            </p>
            {ds.data.readiness && (
              <div className="mt-3 rounded-lg border border-line px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-ink">Prediction</span>
                  <Badge tone="warn">{ds.data.readiness.prediction}</Badge>
                  <span className="text-xs text-ink-3">
                    Stage: {ds.data.readiness.stage}
                    {ds.data.readiness.next_stage && ` · next at ${ds.data.readiness.next_stage.sessions} sessions (${ds.data.readiness.next_stage.name})`}
                    {ds.data.independence?.clusters != null && ` · ${ds.data.independence.clusters} independent trade clusters`}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ds.data.readiness.stages.map((x) => (
                    <Badge key={x.sessions} tone={x.reached ? "up" : "neutral"} title={x.name}>
                      {x.sessions}+ · {x.name}
                    </Badge>
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-3">
                  Datasets prepared for {ds.data.readiness.families_prepared.map((f) => FAMILY_LABEL[f] ?? f).join(", ")}. Validation a model must pass:{" "}
                  {ds.data.readiness.validation_plan.join("; ")}. {ds.data.gate_note}. {ds.data.readiness.note.charAt(0).toUpperCase() + ds.data.readiness.note.slice(1)}.
                </p>
              </div>
            )}
          </>
        )}
      </div>
      <div>
        <CardHeader title="Suitability now" subtitle="How each strategy's past paper trades did in market conditions like the latest snapshot's. Descriptive, never a prediction; it changes nothing." />
        {su.loading && !su.data && <Loading />}
        {!su.data && su.error && (su.error === NOT_DEPLOYED ? <Notice>{NOT_DEPLOYED}</Notice> : <ErrorNote message={su.error} onRetry={su.refresh} />)}
        {su.data && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-[13px] tabular-nums">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                  <th className={cx(th, "pl-3")}>Strategy</th>
                  <th className={cx(th, "text-right")}>Trades</th>
                  <th className={th}>Status</th>
                  {SUIT.map(([d, label]) => (
                    <th key={d} className={th} title="Now, and how its past trades did in the same condition (trades · win rate)">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {su.data.strategies.map((s) => (
                  <tr key={s.sid} className="border-b border-line">
                    <td className="py-2 pl-3 pr-3 text-ink">{s.name}</td>
                    <td className="py-2 pr-3 text-right">{s.trades}</td>
                    <td className="py-2 pr-3"><Badge tone={s.status === "ok" ? "up" : "warn"}>{s.status}</Badge></td>
                    {SUIT.map(([d]) => {
                      const m = s.matches[d];
                      return (
                        <td key={d} className="py-2 pr-3 text-xs" title={m ? `${m.now}: ${m.trades} past trades` : undefined}>
                          {m ? (
                            <>
                              <span className="text-ink-2">{m.now}</span>{" "}
                              <span className={m.few ? "text-ink-3" : tone(m.net)}>{m.trades ? `${m.trades} · ${m.win_rate != null ? `${num(m.win_rate, 0)}%` : "—"}` : "no trade"}</span>
                            </>
                          ) : "—"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="pt-2 text-xs text-ink-3">{su.data.note.charAt(0).toUpperCase() + su.data.note.slice(1)} Under {su.data.need_trades} trades a strategy says INSUFFICIENT DATA.</p>
          </div>
        )}
      </div>
    </div>
  );
}

// --- ranking (PRELIMINARY) --------------------------------------------------------------------------------------------

const METRIC_LABEL: Record<string, string> = {
  net_expectancy: "Net expectancy",
  return_on_capital: "Return on capital",
  profit_factor: "Profit factor",
  max_drawdown: "Max drawdown",
  regime_consistency: "Regime consistency",
  risk_adjusted: "Risk-adjusted",
  win_rate: "Win rate",
  execution: "Execution",
  recent_period: "Recent period",
};

const GROUP_BY: { value: TiGroupBy; label: string }[] = [
  { value: "version", label: "Rules version" },
  { value: "book", label: "Version and book" },
  { value: "strategy", label: "Strategy (versions pooled)" },
];

function Ranking({ p }: { p: TiQuery }) {
  const [period, setPeriod] = useState<"all" | "month" | "week" | "day">("all");
  const [by, setBy] = useState<TiGroupBy>("version");
  const r = useApi(() => tradeIntel.ranking({ from: p.from, to: p.to, period, by }).catch(err), [p.from, p.to, period, by]);
  const [shown, setShown] = useState(0);
  const per = r.data?.periods[Math.min(shown, Math.max(0, (r.data?.periods.length ?? 1) - 1))];
  return (
    <div className="space-y-4 px-5 pb-5 pt-2">
      <Notice tone="warn" icon={<TriangleAlert className="size-4" />}>
        <b>PRELIMINARY research comparison.</b> {r.data?.warning ?? "No strategy's profitability is validated."} One day's or one week's result never picks a strategy, and nothing
        here switches one on.
      </Notice>
      <div className="flex flex-wrap items-end gap-3">
        <Segmented
          label="Period"
          value={period}
          onChange={(v) => {
            setPeriod(v);
            setShown(0);
          }}
          options={[
            { value: "all", label: "These dates" },
            { value: "month", label: "Monthly" },
            { value: "week", label: "Weekly" },
            { value: "day", label: "Daily" },
          ]}
        />
        <Segmented label="Compare" value={by} onChange={setBy} options={GROUP_BY} />
        {r.data && period !== "all" && r.data.periods.length > 1 && (
          <label className="text-xs text-ink-3">
            {period === "day" ? "Day" : period === "week" ? "Week" : "Month"}
            <select className={cx(inputClass, "mt-1 w-40")} value={shown} onChange={(e) => setShown(Number(e.target.value))}>
              {r.data.periods.map((x, i) => (
                <option key={x.period} value={i}>
                  {x.period}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <Failed error={r.error} onRetry={r.refresh} />
      {r.loading && !r.data && <Loading />}
      {r.data && per && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-[13px] tabular-nums">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                  <th className={cx(th, "pl-3")}>#</th>
                  <th className={th}>Strategy</th>
                  <th className={cx(th, "text-right")}>Score</th>
                  <th className={cx(th, "text-right")}>Trades</th>
                  <th className={cx(th, "text-right")} title="Average net a trade, with its 95% interval (day blocks resampled)">Expectancy (95%)</th>
                  <th className={cx(th, "text-right")}>Return on capital</th>
                  <th className={cx(th, "text-right")}>Profit factor</th>
                  <th className={cx(th, "text-right")}>Max drawdown</th>
                  <th className={cx(th, "text-right")}>Win rate</th>
                  <th className={cx(th, "text-right")} title="Average net of its latest 30% of trades (by entry time): a recent period of the same paper record, not untouched out-of-sample data">Recent period</th>
                  <th className={cx(th, "pr-3 text-right")}>Execution</th>
                </tr>
              </thead>
              <tbody>
                {per.ranked.map((x) => (
                  <tr key={x.sid} className="border-b border-line">
                    <td className="py-2 pl-3 pr-3 text-ink-3">{x.rank}</td>
                    <td className="py-2 pr-3 text-ink">{x.name}</td>
                    <td className="py-2 pr-3 text-right font-medium">{x.score != null ? num(x.score, 1) : "—"}</td>
                    <td className="py-2 pr-3 text-right">{x.trades}</td>
                    <td className={cx("py-2 pr-3 text-right", tone(x.net_expectancy))}>
                      {rs2(x.net_expectancy)} {x.expectancy_95 && <span className="text-ink-3">({rs2(x.expectancy_95[0])} – {rs2(x.expectancy_95[1])})</span>}
                    </td>
                    <td className="py-2 pr-3 text-right">{x.return_on_capital != null ? `${num(x.return_on_capital, 2)}%` : "—"}</td>
                    <td className="py-2 pr-3 text-right">{x.profit_factor != null ? num(x.profit_factor, 2) : "—"}</td>
                    <td className="py-2 pr-3 text-right text-down">{rs2(x.max_drawdown)}</td>
                    <td className="py-2 pr-3 text-right">{x.win_rate != null ? `${num(x.win_rate, 0)}%` : "—"}</td>
                    <td className={cx("py-2 pr-3 text-right", tone(x.recent_period ?? null))}>{rs2(x.recent_period ?? null)}</td>
                    <td className="py-2 pr-3 text-right">{x.execution != null ? `${num(100 * x.execution, 0)}%` : "—"}</td>
                  </tr>
                ))}
                {per.ranked.length === 0 && (
                  <tr>
                    <td colSpan={11} className="px-3 py-4 text-sm text-ink-3">
                      Nothing passes the gates yet: {per.gates.min_trades} closed trades
                      {per.gates.min_sessions != null && ` on ${per.gates.min_sessions} sessions`}, {num(100 * per.gates.min_complete, 0)}% of them with a complete market record
                      {per.gates.min_pit_verified != null && ` and ${num(100 * per.gates.min_pit_verified, 0)}% with the market verified before the decision`}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {per.not_ranked.length > 0 && (
            <div>
              <h3 className="mb-1 text-sm font-semibold text-ink">Not ranked</h3>
              <ul className="space-y-0.5 text-xs text-ink-2">
                {per.not_ranked.map((x) => (
                  <li key={x.sid}>
                    <span className="text-ink">{x.name}</span>: {x.why.join("; ")}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-ink-3">
            Weights: {Object.entries(r.data.weights).map(([k, v]) => `${METRIC_LABEL[k] ?? k} ${v}`).join(", ")}. {per.note.charAt(0).toUpperCase() + per.note.slice(1)}
          </p>
          {r.data.overlap.length > 0 && (
            <p className="text-xs text-ink-3">
              Most overlapping pairs (trades open at the same time):{" "}
              {r.data.overlap
                .slice(0, 5)
                .map((o) => `${o.a} / ${o.b} ${num(100 * (o.overlap_share ?? 0), 0)}%${o.daily_net_corr != null ? `, daily net correlation ${num(o.daily_net_corr, 2)}` : ""}`)
                .join(" · ")}
              . Overlapping trades are not independent evidence.
            </p>
          )}
        </>
      )}
    </div>
  );
}

// --- shadow mode (hypothetical) ---------------------------------------------------------------------------------------

function Shadow({ p }: { p: TiQuery }) {
  const sh = useApi(() => tradeIntel.shadow(p).catch(err), [p.from, p.to, p.sid]);
  return (
    <div className="space-y-4 px-5 pb-5 pt-2">
      <Notice tone="warn" icon={<TriangleAlert className="size-4" />}>
        <b>Hypothetical outcomes.</b> {sh.data?.note ?? "SHADOW mode: no paper trade is made; kept apart from every P&L."}
      </Notice>
      <Failed error={sh.error} onRetry={sh.refresh} />
      {sh.loading && !sh.data && <Loading />}
      {sh.data && (
        <>
          {sh.data.by_strategy.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {sh.data.by_strategy.map((g) => (
                <Stat key={g.sid} label={g.name || g.sid} value={<span className={tone(g.net)}>{rs2(g.net)}</span>} sub={`${g.trades} hypothetical trades · ${g.wins} wins`} />
              ))}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-[13px] tabular-nums">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                  <th className={cx(th, "pl-3")}>Day</th>
                  <th className={th}>Strategy</th>
                  <th className={th}>Structure</th>
                  <th className={th}>Entry</th>
                  <th className={th}>Exit</th>
                  <th className={th}>Exit reason</th>
                  <th className={cx(th, "pr-3 text-right")}>Hypothetical net</th>
                </tr>
              </thead>
              <tbody>
                {sh.data.trades.map((t) => (
                  <tr key={t._id} className="border-b border-line">
                    <td className="py-2 pl-3 pr-3">{dayText(t.day)}</td>
                    <td className="py-2 pr-3 text-ink">{t.strategy_name}</td>
                    <td className="py-2 pr-3 text-xs">{t.structure}</td>
                    <td className="py-2 pr-3">{t.entry_time ?? "—"}</td>
                    <td className="py-2 pr-3">{t.open ? <Badge tone="accent">open</Badge> : (t.exit_time ?? "—")}</td>
                    <td className="py-2 pr-3 text-xs text-ink-2">{t.exit_reason ?? "—"}</td>
                    <td className={cx("py-2 pr-3 text-right", tone(t.net))}>{t.net != null ? rs2(t.net) : "—"}</td>
                  </tr>
                ))}
                {sh.data.trades.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-4 text-sm text-ink-3">
                      No hypothetical trade on these dates. Put a strategy in shadow mode on the NIFTY options trial page to evaluate its rules without a paper trade.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-ink-3">{sh.data.signals.length} shadow signals on these dates.</p>
        </>
      )}
    </div>
  );
}
