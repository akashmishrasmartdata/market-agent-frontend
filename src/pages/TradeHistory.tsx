// Trade history: every paper trade the auto traders took, day by day with each day's totals. A trade opens its full
// report: why it was taken, why it was closed, the money, how it moved, its timeline and orders, and its review.
import { ArrowLeft, ChevronDown, ChevronRight, Download, History } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  OutcomeBadge,
  GapBadge,
  QualityBadge,
  SideBadge,
  TradeHeading,
  TradeReport,
  instrumentLabel,
  istTime,
  pnlTone,
  rText,
  rs,
  useTradeReport,
} from "../components/trading";
import { Badge, Button, Card, Empty, ErrorNote, Loading, Notice, PageHeader, Segmented, Stat, cx, inputClass } from "../components/ui";
import { api } from "../lib/api";
import { day as dayText, pct } from "../lib/format";
import { useApi, useDebounced, useEvery } from "../lib/hooks";
import type { TradeHistory as History_, TradeSummary, TradingTrade } from "../lib/types";

const RANGE_KEY = "mi-trade-history-range";
const RANGES = [
  { value: "1", label: "Today" },
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "0", label: "All" },
];
const OUTCOMES = [
  { value: "all", label: "All" },
  { value: "win", label: "Wins" },
  { value: "loss", label: "Losses" },
  { value: "open", label: "Open" },
];

const th = "whitespace-nowrap px-3 py-2 font-medium";
const thR = "whitespace-nowrap px-3 py-2 text-right font-medium";
const td = "px-3 py-2";
const tdR = "num whitespace-nowrap px-3 py-2 text-right";
// inputClass is full width; the filters size to their content
const filterClass = inputClass.replace("w-full", "");

/** "Mon, 15 Dec 2026" from "2026-12-15" (a calendar date: no time zone shift). */
function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
  return `${wd}, ${dayText(iso)}`;
}

function csvOf(h: History_): string {
  const head = [
    "Date", "Entry (IST)", "Exit (IST)", "Trader", "Symbol", "Signal on", "Instrument", "Side", "Strategy", "Timeframe", "Qty", "Entry price",
    "Exit price", "Stop", "Target", "Why closed", "Held (min)", "Gross (INR)", "Charges (INR)", "Net (INR)", "R", "Result", "Decision",
  ];
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = h.days.flatMap((d) =>
    d.trades.map((t) => [
      d.day, istTime(t.entry_time, true), t.exit_time ? istTime(t.exit_time, true) : "", t.agent || "", t.symbol, t.underlying, instrumentLabel(t.instrument),
      t.side, t.strategy, t.timeframe, t.qty, t.entry_price, t.exit_price ?? "", t.stop, t.target, t.status === "open" ? "open" : t.exit_reason || "",
      t.held_minutes ?? "", t.gross ?? "", t.charges ?? "", t.net ?? "", t.r ?? "", t.outcome || "", t.quality || "",
    ]),
  );
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\n");
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function money(x: number | null | undefined) {
  return x === null || x === undefined ? "—" : rs(x, 0);
}

export default function TradeHistory() {
  const [range, setRange] = useState(() => localStorage.getItem(RANGE_KEY) || "30");
  const [outcome, setOutcome] = useState("all");
  const [agent, setAgent] = useState("");
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim(), 300);
  const h = useApi(
    () => api.tradeHistory({ days: Number(range), outcome: outcome === "all" ? undefined : outcome, agent_id: agent || undefined, q: q || undefined }),
    [range, outcome, agent, q],
  );
  useEvery(h.refresh, 15000, !!h.data?.totals.open);
  const data = h.data;
  const agents = data?.agents || [];
  const many = agents.length > 1;
  const tot = data?.totals;

  return (
    <div>
      <PageHeader
        title="Trade history"
        subtitle="Every paper trade the auto traders took, day by day. Click a trade for its full report: why it was taken, why it was closed, and what it made or lost."
        right={
          <Button
            icon={<Download className="size-4" />}
            disabled={!data || !tot?.trades}
            onClick={() => data && download(`trades-${data.start || "all"}-to-${data.end}.csv`, csvOf(data))}
          >
            Download CSV
          </Button>
        }
      />
      <Notice className="mb-4">
        The NIFTY options trial's trades (its sixteen paper books) are in their own history:{" "}
        <Link to="/options-trial?tab=history" className="font-medium text-accent hover:underline">
          NIFTY options trial → History
        </Link>
        .
      </Notice>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented
          label="Range"
          value={range}
          options={RANGES}
          onChange={(v) => {
            setRange(v);
            localStorage.setItem(RANGE_KEY, v);
          }}
        />
        <Segmented label="Result" value={outcome} options={OUTCOMES} onChange={setOutcome} />
        {many && (
          <select className={cx(filterClass, "w-auto max-w-56")} value={agent} onChange={(e) => setAgent(e.target.value)} aria-label="Trader">
            <option value="">All traders</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        )}
        <input className={cx(filterClass, "w-64")} placeholder="Symbol, strategy or exit reason" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search trades" />
      </div>

      {h.error && <ErrorNote message={h.error} onRetry={h.reload} className="mb-4" />}
      {!data && !h.error && <Loading className="py-16" />}
      {data && tot && (
        <>
          <Card className="mb-4">
            <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Trades" value={tot.trades} sub={`${tot.closed} closed · ${tot.open} open`} />
              <Stat label="Won" value={tot.win_rate === null ? "—" : pct(tot.win_rate, 0)} sub={`${tot.wins} won · ${tot.losses} lost`} />
              <Stat label="Net P&L" value={<span className={pnlTone(tot.net)}>{money(tot.net)}</span>} sub={`gross ${money(tot.gross)}`} />
              <Stat label="Charges" value={money(tot.charges)} sub="brokerage, taxes, fees" />
              <Stat label="Best trade" value={<span className={pnlTone(tot.best)}>{money(tot.best)}</span>} sub={tot.avg_win === null ? undefined : `average win ${money(tot.avg_win)}`} />
              <Stat label="Worst trade" value={<span className={pnlTone(tot.worst)}>{money(tot.worst)}</span>} sub={tot.avg_loss === null ? undefined : `average loss ${money(tot.avg_loss)}`} />
            </div>
          </Card>
          {data.capped && (
            <Notice tone="warn" className="mb-4">
              Showing the latest 5,000 trades of this range. Pick a shorter range to see older ones.
            </Notice>
          )}
          {data.days.length === 0 ? (
            <Card>
              <Empty
                title="No trades here"
                icon={<History className="size-5" />}
                action={
                  <Link to="/autotrader">
                    <Button>Open the auto trader</Button>
                  </Link>
                }
              >
                {q || outcome !== "all" || agent ? "Nothing matches these filters. Clear them or pick a longer range." : "The auto traders' paper trades show here, day by day. Pick a longer range, or start a trader."}
              </Empty>
            </Card>
          ) : (
            <div className="space-y-4">
              {data.days.map((d, i) => (
                <DayCard key={d.day} day={d.day} summary={d.summary} trades={d.trades} many={many} startOpen={i < 5} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function DayCard({ day, summary: s, trades, many, startOpen }: { day: string; summary: TradeSummary; trades: TradingTrade[]; many: boolean; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const navigate = useNavigate();
  return (
    <Card pad={false}>
      <button className="flex w-full flex-wrap items-center gap-x-5 gap-y-1 px-5 py-3.5 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="flex items-center gap-2">
          {open ? <ChevronDown className="size-4 text-ink-2" /> : <ChevronRight className="size-4 text-ink-2" />}
          <span className="text-[15px] font-semibold text-ink">{dayLabel(day)}</span>
        </span>
        <span className="text-sm text-ink-2">
          {s.trades} trade{s.trades === 1 ? "" : "s"}
          {s.closed ? ` · ${s.wins} won · ${s.losses} lost` : ""}
          {s.open ? ` · ${s.open} open` : ""}
        </span>
        {s.win_rate !== null && <span className="text-sm text-ink-2">won {pct(s.win_rate, 0)}</span>}
        <span className="text-sm text-ink-2">charges {money(s.charges)}</span>
        <span className="ml-auto text-right">
          <span className="mr-2 text-[13px] text-ink-2">Net</span>
          <span className={cx("num text-base font-semibold", pnlTone(s.net))}>{money(s.net)}</span>
        </span>
      </button>
      {open && (
        <div className="table-wrap">
          <table className="w-full text-left text-sm" style={{ minWidth: 1040 }}>
            <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
              <tr>
                <th className={cx(th, "pl-5")}>Time</th>
                <th className={th}>Instrument</th>
                <th className={th}>Strategy</th>
                <th className={thR}>Qty</th>
                <th className={thR}>Entry</th>
                <th className={thR}>Exit</th>
                <th className={th}>Why closed</th>
                <th className={thR}>Net</th>
                <th className={thR}>R</th>
                <th className={cx(th, "pr-5")}>Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {trades.map((t) => (
                <tr key={t.id} className="cursor-pointer hover:bg-surface-2" onClick={() => navigate(`/trades/${t.id}`)}>
                  <td className={cx(td, "num whitespace-nowrap pl-5 text-ink-2")}>
                    {istTime(t.entry_time)} → {t.exit_time ? istTime(t.exit_time) : "open"}
                    {t.held_minutes !== null && t.held_minutes !== undefined && <div className="text-xs text-ink-3">{t.held_minutes} min</div>}
                  </td>
                  <td className={td}>
                    <div className="flex items-center gap-2">
                      <Link to={`/trades/${t.id}`} className="font-medium text-ink hover:text-accent" onClick={(e) => e.stopPropagation()}>
                        {t.symbol}
                      </Link>
                      <SideBadge side={t.side} />
                    </div>
                    <div className="text-xs text-ink-3">
                      {instrumentLabel(t.instrument)}
                      {t.underlying && t.underlying !== t.symbol ? ` · on ${t.underlying}` : ""}
                    </div>
                  </td>
                  <td className={cx(td, "text-ink-2")}>
                    {t.strategy}
                    {many && t.agent && <div className="text-xs text-ink-3">{t.agent}</div>}
                  </td>
                  <td className={tdR}>{t.qty}</td>
                  <td className={tdR}>{rs(t.entry_price)}</td>
                  <td className={tdR}>{t.exit_price === null ? "—" : rs(t.exit_price)}</td>
                  <td className={cx(td, "whitespace-nowrap text-ink-2")}>{t.status === "open" ? <Badge tone="accent">Open</Badge> : t.exit_reason}</td>
                  <td className={cx(tdR, "font-medium", pnlTone(t.net))}>{t.net === null ? "—" : rs(t.net, 0)}</td>
                  <td className={cx(tdR, pnlTone(t.r))}>{rText(t.r)}</td>
                  <td className={cx(td, "pr-5")}>
                    <div className="flex flex-wrap gap-1">
                      <OutcomeBadge outcome={t.outcome} />
                      <QualityBadge quality={t.quality} />
                      <GapBadge t={t} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** One trade's full report on its own page (/trades/:id). */
export function TradeReportPage() {
  const { id = "" } = useParams();
  const r = useTradeReport(id);
  const t = r.trade;
  return (
    <div>
      <Link to="/trades" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> Trade history
      </Link>
      {r.error && <ErrorNote message={r.error} onRetry={r.reload} />}
      {!t && !r.error && <Loading className="py-16" />}
      {t && (
        <Card pad={false}>
          <div className="px-5 py-4">
            <TradeHeading t={t} big />
          </div>
          <TradeReport t={t} />
        </Card>
      )}
    </div>
  );
}
