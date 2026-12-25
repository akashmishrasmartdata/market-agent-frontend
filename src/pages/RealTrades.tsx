// Trades & P&L: every earlier trade at the owner's real Upstox account, matched into closed trades on the server, with
// profit and loss by day, month, underlying, option type, weekday, days to expiry and holding time; win rate, profit
// factor, drawdown and streaks; the closed trades, fills and what is still open; Upstox's own P&L statement and charges.
// One filter row above everything scopes every figure, chart and table. The admin only.

import { Download, FilterX, Info, RefreshCw, ShieldAlert, TriangleAlert } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AccountTabs } from "../components/AccountTabs";
import { ColumnChart, GAIN, GainLossLegend, HBarChart, LineChart, LOSS, money, type Column, type TipContent } from "../components/charts/pnl";
import { DateRangePicker, type DayPreset, type DayRange } from "../components/DateRangePicker";
import { MultiSelect } from "../components/MultiSelect";
import { Badge, Button, Card, Empty, ErrorNote, Loading, Notice, PageHeader, Row, Segmented, Stat, Tabs, cx, inputClass } from "../components/ui";
import {
  account,
  type Analysis,
  type AnalysisFilters,
  type ClosedTrade,
  type Fill,
  type GroupRow,
  type OpenLot,
  type StatementRow,
  type TradeKind,
} from "../lib/account";
import { useMe } from "../lib/auth";
import { compact, day, dateTime, num, price, signed } from "../lib/format";
import { useApi } from "../lib/hooks";

const rs = (x: number | null | undefined, d = 2) => price(x, "INR", d);
const tone = (x: number | null | undefined) => (x == null || x === 0 ? "text-ink" : x > 0 ? "text-up" : "text-down");
const pnlText = (x: number | null | undefined, d = 0) => (x == null ? "—" : `${signed(x, d)}`.replace(/^([+−]?)/, "$1₹"));
const KIND_NAMES: Record<TradeKind, string> = { CE: "Call (CE)", PE: "Put (PE)", FUT: "Futures", EQ: "Shares" };
const SEGMENTS = [
  { value: "ALL", label: "All" },
  { value: "EQ", label: "Equity" },
  { value: "FO", label: "F&O" },
  { value: "COM", label: "Commodity" },
  { value: "CD", label: "Currency" },
];
const NO_FILTERS: AnalysisFilters = { underlying: [], kind: [], expiry: [], direction: "", holding: "", result: "" };

const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function presetsFor(today: string): DayPreset[] {
  const y = +today.slice(0, 4);
  const fy = +today.slice(5, 7) >= 4 ? y : y - 1;
  return [
    { label: "Last 30 days", r: { from: addDays(today, -29), to: today } },
    { label: "Last 90 days", r: { from: addDays(today, -89), to: today } },
    { label: "Last 12 months", r: { from: addDays(today, -364), to: today } },
    { label: "This financial year", r: { from: `${fy}-04-01`, to: today } },
    { label: "Last financial year", r: { from: `${fy - 1}-04-01`, to: `${fy}-03-31` } },
    { label: `This year (${y})`, r: { from: `${y}-01-01`, to: today } },
    { label: "Last 3 financial years", r: { from: `${fy - 2}-04-01`, to: today } },
  ];
}

export default function RealTrades() {
  const me = useMe();
  if (me && me.role !== "admin") {
    return (
      <div className="space-y-6">
        <PageHeader title="Trades & P&L" subtitle="The owner's real account." />
        <Notice tone="neutral" icon={<ShieldAlert className="size-4" />}>
          Only the admin can see the real Upstox account.
        </Notice>
      </div>
    );
  }
  return <Owner />;
}

function Owner() {
  const today = todayIST();
  const presets = useMemo(() => presetsFor(today), [today]);
  const [range, setRange] = useState<DayRange>(presets[2].r);
  const [segment, setSegment] = useState("ALL");
  const [f, setF] = useState<AnalysisFilters>(NO_FILTERS);
  const fresh = useRef(false);
  const start = range.from ?? today;
  const end = range.to ?? range.from ?? today;
  const a = useApi(
    () => {
      const want = fresh.current;
      fresh.current = false;
      return account.analysis({ start, end, segment, ...f, fresh: want });
    },
    [start, end, segment, JSON.stringify(f)],
  );
  const d = a.data;
  const set = <K extends keyof AnalysisFilters>(k: K, v: AnalysisFilters[K]) => setF((x) => ({ ...x, [k]: v }));
  const refresh = () => {
    fresh.current = true;
    a.reload();
  };
  const anyFilter = JSON.stringify(f) !== JSON.stringify(NO_FILTERS);
  const notConnected = !!a.error && /connect upstox/i.test(a.error);

  return (
    <div className="space-y-6">
      <AccountTabs />
      <PageHeader
        title="Trades & P&L"
        subtitle="Every real trade at Upstox, matched into closed trades: profit and loss by day, month, underlying, option type and more."
        right={
          <div className="flex items-center gap-3">
            {d?.fetched_at && <span className="hidden text-xs text-ink-3 sm:inline">From Upstox {dateTime(d.fetched_at)}</span>}
            <Button icon={<RefreshCw className="size-4" />} onClick={refresh} busy={a.loading && !!d}>
              Refresh
            </Button>
          </div>
        }
      />

      {/* one filter row: it scopes every figure, chart and table below */}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <div className="text-[13px] font-medium text-ink-2">Dates</div>
          <DateRangePicker value={range} onChange={(r) => setRange(r.from ? r : presets[2].r)} max={today} presets={presets} />
        </div>
        <div>
          <div className="mb-1 text-[13px] font-medium text-ink-2">Segment</div>
          <Segmented value={segment} onChange={(v) => { setSegment(v); setF(NO_FILTERS); }} label="Segment" options={SEGMENTS} />
        </div>
        <MultiSelect label="Underlying" options={d?.options.underlyings ?? []} value={f.underlying} onChange={(v) => set("underlying", v)} allLabel="All underlyings" />
        <MultiSelect label="Type" options={d?.options.kinds ?? []} value={f.kind} onChange={(v) => set("kind", v as TradeKind[])} allLabel="All types" format={(k) => KIND_NAMES[k as TradeKind] ?? k} width="w-36" />
        <MultiSelect label="Expiry" options={d?.options.expiries ?? []} value={f.expiry} onChange={(v) => set("expiry", v)} allLabel="All expiries" format={(e) => day(e)} width="w-40" />
        <div>
          <div className="mb-1 text-[13px] font-medium text-ink-2">Side</div>
          <Segmented value={f.direction} onChange={(v) => set("direction", v)} label="Side" options={[{ value: "", label: "All" }, { value: "long", label: "Long" }, { value: "short", label: "Short" }]} />
        </div>
        <div>
          <div className="mb-1 text-[13px] font-medium text-ink-2">Held</div>
          <Segmented value={f.holding} onChange={(v) => set("holding", v)} label="Held" options={[{ value: "", label: "All" }, { value: "same_day", label: "Same day" }, { value: "carried", label: "Overnight" }]} />
        </div>
        <div>
          <div className="mb-1 text-[13px] font-medium text-ink-2">Result</div>
          <Segmented value={f.result} onChange={(v) => set("result", v)} label="Result" options={[{ value: "", label: "All" }, { value: "win", label: "Profit" }, { value: "loss", label: "Loss" }]} />
        </div>
        {anyFilter && (
          <Button variant="ghost" icon={<FilterX className="size-4" />} onClick={() => setF(NO_FILTERS)}>
            Clear filters
          </Button>
        )}
      </div>

      {a.error && (
        <div className="space-y-3">
          <ErrorNote message={a.error} onRetry={a.reload} />
          {notConnected && (
            <Link to="/account" className="inline-flex text-sm font-medium text-accent hover:underline">
              Open the Account tab and press Connect Upstox →
            </Link>
          )}
        </div>
      )}
      {!d && !a.error && <Loading label="Reading your trades from Upstox…" />}
      {d && (
        <div className={cx("space-y-6 transition-opacity", a.loading && "opacity-60")} aria-busy={a.loading}>
          <Notes d={d} />
          {!d.fills.length && !d.kpis.trades ? (
            <Empty title={d.filtered ? "No trades match these filters" : "No trades in these dates"}>
              {d.filtered ? "Clear a filter or two." : "Pick a longer range or another segment. Upstox keeps the last three financial years."}
            </Empty>
          ) : (
            <>
              <Figures d={d} />
              <Charts d={d} />
              <Lists d={d} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

// --- notes ----------------------------------------------------------------------------------------------------------------

function Notes({ d }: { d: Analysis }) {
  const k = d.kpis;
  return (
    <>
      {Object.entries(d.errors).map(([part, msg]) => (
        <Notice key={part} tone="warn" icon={<TriangleAlert className="size-4" />}>
          {part}: {msg}
        </Notice>
      ))}
      {d.truncated.length > 0 && (
        <Notice tone="warn" icon={<TriangleAlert className="size-4" />}>
          {d.truncated.join(", ")}: more trades than one request can read (30,000). The newest pages may be missing: pick a shorter range.
        </Notice>
      )}
      {k.ended_without_close > 0 && (
        <Notice tone="neutral" icon={<Info className="size-4" />}>
          {k.ended_without_close} bought option{k.ended_without_close === 1 ? "" : "s"} reached expiry with no closing trade ({rs(k.ended_without_close_value, 0)} paid). The
          exchange settles those at expiry, and a settlement is not a trade, so it is not in the P&L here: if they expired worthless that is{" "}
          {pnlText(-k.ended_without_close_value)} more. Upstox's P&L statement (below) includes settlements. See “Still open”.
        </Notice>
      )}
      {d.filtered && (
        <Notice tone="neutral" icon={<Info className="size-4" />}>
          The filters narrow every figure, chart and list. Charges and Upstox's P&L statement are for the whole range, so the net P&L shows once the filters are clear.
        </Notice>
      )}
    </>
  );
}

// --- figures ---------------------------------------------------------------------------------------------------------------

function Figures({ d }: { d: Analysis }) {
  const k = d.kpis;
  const ch = d.charges;
  const hero = d.net_pnl ?? k.realised_pnl;
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <Card className="flex flex-col justify-between gap-4">
        <div>
          <div className="text-[13px] text-ink-2">{d.net_pnl != null ? "Net P&L (after charges)" : "P&L of these trades"}</div>
          <div className={cx("mt-1 text-5xl font-semibold leading-tight", tone(hero))}>{pnlText(hero)}</div>
          <div className="mt-2 text-[13px] text-ink-2">
            {d.net_pnl != null && ch
              ? `Trades ${pnlText(k.realised_pnl)} − charges ${rs(ch.total, 0)}`
              : d.filtered
                ? "Before charges (charges are for the whole range)."
                : "Before charges (Upstox did not send the charges)."}
          </div>
        </div>
        <Split k={k} />
        <div className="space-y-0">
          <Row label="Closed trades' P&L">
            <span className={tone(k.realised_pnl)}>{pnlText(k.realised_pnl)}</span>
          </Row>
          <Row label="Charges" hint={d.filtered ? "whole range" : undefined}>
            {ch ? `−${rs(ch.total, 0)}` : "—"}
          </Row>
          <Row label="Net P&L">{d.net_pnl != null ? <span className={tone(d.net_pnl)}>{pnlText(d.net_pnl)}</span> : "—"}</Row>
          <Row label="Upstox's own statement" hint="whole range, with expiry settlements">
            <span className={tone(d.statement.pnl)}>{pnlText(d.statement.pnl)}</span>
          </Row>
        </div>
        <div className="text-[13px] text-ink-2">
          {day(d.range.start)} – {day(d.range.end)} · {SEGMENTS.find((s) => s.value === d.range.segment)?.label ?? d.range.segment}
          <br />
          {k.trades} closed trade{k.trades === 1 ? "" : "s"} from {k.fills} fill{k.fills === 1 ? "" : "s"} on {k.days_traded} day{k.days_traded === 1 ? "" : "s"}
        </div>
      </Card>
      <Card>
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          <Stat label="Trades' P&L" value={<span className={tone(k.realised_pnl)}>{pnlText(k.realised_pnl)}</span>} sub={`profit ${rs(k.gross_profit, 0)} · loss ${rs(k.gross_loss, 0)}`} />
          <Stat label="Charges" value={ch ? rs(ch.total, 0) : "—"} sub={ch ? `brokerage ${rs(ch.brokerage, 0)} · STT ${rs(ch.stt, 0)}` : "not sent by Upstox"} />
          <Stat label="Win rate" value={k.win_rate != null ? `${num(k.win_rate, 1)}%` : "—"} sub={`${k.wins} won · ${k.losses} lost${k.flat ? ` · ${k.flat} flat` : ""}`} />
          <Stat label="Profit factor" value={k.profit_factor != null ? num(k.profit_factor, 2) : "—"} sub="profit ÷ loss (above 1 = made money)" />
          <Stat label="Average win / loss" value={<span className="text-[17px]">{pnlText(k.avg_win)} / {pnlText(k.avg_loss)}</span>} sub={k.payoff != null ? `a win is ${num(k.payoff, 2)}× a loss` : undefined} />
          <Stat label="Per trade (expectancy)" value={<span className={tone(k.expectancy)}>{pnlText(k.expectancy)}</span>} sub="average P&L of a closed trade" />
          <Stat
            label="Deepest drawdown"
            value={<span className={k.max_drawdown < 0 ? "text-down" : "text-ink"}>{pnlText(k.max_drawdown)}</span>}
            sub={k.max_drawdown_day ? `${k.max_drawdown_from ? day(k.max_drawdown_from, false) : "the start"} → ${day(k.max_drawdown_day, false)}` : "never below its high"}
          />
          <Stat label="Best day" value={<span className={tone(k.best_day?.pnl)}>{pnlText(k.best_day?.pnl)}</span>} sub={k.best_day ? day(k.best_day.day) : undefined} />
          <Stat label="Worst day" value={<span className={tone(k.worst_day?.pnl)}>{pnlText(k.worst_day?.pnl)}</span>} sub={k.worst_day ? day(k.worst_day.day) : undefined} />
          <Stat label="Best trade" value={<span className={tone(k.best_trade?.pnl)}>{pnlText(k.best_trade?.pnl)}</span>} sub={k.best_trade?.contract} title={k.best_trade?.contract} />
          <Stat label="Worst trade" value={<span className={tone(k.worst_trade?.pnl)}>{pnlText(k.worst_trade?.pnl)}</span>} sub={k.worst_trade?.contract} title={k.worst_trade?.contract} />
          <Stat label="Days in profit / loss" value={`${k.green_days} / ${k.red_days}`} sub={`of ${k.days_closed} days with a closed trade`} />
          <Stat label="Longest streak" value={`${k.win_streak} / ${k.loss_streak}`} sub="wins / losses in a row" />
          <Stat label="Holding" value={k.avg_days_held != null ? `${num(k.avg_days_held, 1)} days` : "—"} sub={`${k.same_day_trades} same day · ${k.carried_trades} overnight`} />
          <Stat label="Money traded" value={`₹${compact(k.turnover)}`} sub={`bought ${rs(k.buy_value, 0)} · sold ${rs(k.sell_value, 0)}`} />
          <Stat label="Still open" value={String(k.open_lots)} sub={k.ended_without_close ? `${k.ended_without_close} reached expiry unclosed` : "no closing trade yet"} />
        </div>
      </Card>
    </div>
  );
}

/** Money won against money lost: a thin bar (8px, no text) with the figures beside it. */
function Split({ k }: { k: Analysis["kpis"] }) {
  const total = k.gross_profit + k.gross_loss;
  if (!total) return null;
  const won = (k.gross_profit / total) * 100;
  return (
    <div className="space-y-2">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`Won ${rs(k.gross_profit, 0)} on ${k.wins} trades, lost ${rs(k.gross_loss, 0)} on ${k.losses} trades`}>
        {k.gross_profit > 0 && <div className="h-full rounded-full" style={{ width: `${won}%`, background: GAIN }} />}
        {k.gross_loss > 0 && <div className="h-full flex-1 rounded-full" style={{ background: LOSS }} />}
      </div>
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: GAIN }} />
          Won <span className="num font-medium text-ink">{rs(k.gross_profit, 0)}</span> on {k.wins}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: LOSS }} />
          Lost <span className="num font-medium text-ink">{rs(k.gross_loss, 0)}</span> on {k.losses}
        </span>
      </div>
    </div>
  );
}

// --- charts ----------------------------------------------------------------------------------------------------------------

function ChartCard({ title, subtitle, legend, table, children, className }: {
  title: string; subtitle?: ReactNode; legend?: ReactNode; table: ReactNode; children: ReactNode; className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card className={cx("min-w-0", className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-3">
          {!asTable && legend}
          <Segmented size="sm" value={asTable ? "table" : "chart"} onChange={(v) => setAsTable(v === "table")} label={`${title}: chart or table`} options={[{ value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} />
        </div>
      </div>
      {asTable ? <div className="max-h-96 overflow-y-auto">{table}</div> : children}
    </Card>
  );
}

const groupTip = (g: GroupRow, title: string): TipContent => ({
  title,
  rows: [
    { label: "P&L", value: pnlText(g.pnl) },
    { label: `trade${g.trades === 1 ? "" : "s"}`, value: String(g.trades) },
    { label: "win rate", value: g.win_rate != null ? `${num(g.win_rate, 1)}%` : "—" },
    { label: "average per trade", value: pnlText(g.avg) },
  ],
});

function GroupTable({ rows, name = "Name", turnover = false }: { rows: GroupRow[]; name?: string; turnover?: boolean }) {
  return (
    <SimpleTable
      head={[name, "Trades", "Won", "Lost", "Win rate", "P&L", "Average", "Profit factor", ...(turnover ? ["Money traded"] : [])]}
      rows={rows.map((g) => [
        g.name,
        g.trades,
        g.wins,
        g.losses,
        g.win_rate != null ? `${num(g.win_rate, 1)}%` : "—",
        <span className={tone(g.pnl)}>{pnlText(g.pnl)}</span>,
        pnlText(g.avg),
        g.profit_factor != null ? num(g.profit_factor, 2) : "—",
        ...(turnover ? [rs(g.turnover ?? 0, 0)] : []),
      ])}
    />
  );
}

function Charts({ d }: { d: Analysis }) {
  const closedDays = d.daily.filter((x) => x.trades > 0);
  const curve = d.daily.map((x) => ({ t: x.day, v: x.cum }));
  const dd = d.daily.map((x) => ({ t: x.day, v: x.drawdown }));
  const dayTip = (i: number): TipContent => {
    const x = d.daily[i];
    return {
      title: day(x.day),
      rows: [
        { label: "total so far", value: pnlText(x.cum), color: "var(--series-1)" },
        { label: "that day", value: pnlText(x.pnl) },
        { label: "below the high", value: pnlText(x.drawdown) },
        { label: `closed trade${x.trades === 1 ? "" : "s"}`, value: String(x.trades) },
      ],
    };
  };
  const daily: Column[] = closedDays.map((x) => ({ key: x.day, label: x.day.slice(5).split("-").reverse().join("/"), v: x.pnl }));
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthName = (m: string) => `${MON[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
  const monthly: Column[] = d.monthly.map((m, i) => ({ key: m.name, label: i === 0 || m.name.endsWith("-01") ? `${MON[+m.name.slice(5, 7) - 1]} ’${m.name.slice(2, 4)}` : MON[+m.name.slice(5, 7) - 1], v: m.pnl }));
  const dist: Column[] = d.distribution.map((b) => ({ key: `${b.lo}`, label: money(b.lo), v: b.count, color: b.hi <= 0 ? LOSS : GAIN }));
  const topUnder = [...d.by_underlying].sort((x, y) => Math.abs(y.pnl) - Math.abs(x.pnl)).slice(0, 12).sort((x, y) => y.pnl - x.pnl);
  const small: { title: string; sub: string; rows: GroupRow[]; name?: (s: string) => string }[] = [
    { title: "By option type", sub: "Calls, puts, futures and shares", rows: d.by_kind, name: (k) => KIND_NAMES[k as TradeKind] ?? k },
    { title: "By weekday", sub: "the day each trade closed", rows: d.by_weekday },
    { title: "By days to expiry", sub: "from the day it was opened to its expiry (options and futures)", rows: d.by_dte },
    { title: "By holding time", sub: "from opening to closing", rows: d.by_holding },
    { title: "Long or short", sub: "bought first (long) or sold first (short)", rows: d.by_direction, name: (s) => (s === "long" ? "Long" : "Short") },
  ];
  return (
    <div className="space-y-4">
      {curve.length > 0 && (
        <ChartCard
          title="P&L over time"
          subtitle="The closed trades' P&L added up day by day (before charges), and below it how far that total fell from its last high."
          table={<SimpleTable head={["Day", "That day", "Total so far", "Below the high", "Closed trades", "Money traded"]} rows={[...d.daily].reverse().map((x) => [day(x.day), <span className={tone(x.pnl)}>{pnlText(x.pnl)}</span>, pnlText(x.cum), pnlText(x.drawdown), x.trades, rs(x.turnover, 0)])} />}
        >
          <LineChart points={curve} label="P&L added up" tip={dayTip} height={240} />
          <div className="mt-4 mb-1 text-xs font-medium text-ink-2">Drawdown (below the last high)</div>
          <LineChart points={dd} label="Drawdown" color={LOSS} tip={dayTip} height={120} />
        </ChartCard>
      )}
      {daily.length > 0 && (
        <ChartCard
          title="P&L by day"
          subtitle={`${closedDays.length} days with a closed trade`}
          legend={<GainLossLegend />}
          table={<SimpleTable head={["Day", "P&L", "Closed trades", "Won", "Lost", "Money traded"]} rows={[...closedDays].reverse().map((x) => [day(x.day), <span className={tone(x.pnl)}>{pnlText(x.pnl)}</span>, x.trades, x.wins, x.losses, rs(x.turnover, 0)])} />}
        >
          <ColumnChart
            bars={daily}
            label="P&L by day"
            tip={(i) => {
              const x = closedDays[i];
              return { title: day(x.day), rows: [{ label: "P&L", value: pnlText(x.pnl) }, { label: "closed trades", value: `${x.trades} (${x.wins} won, ${x.losses} lost)` }, { label: "money traded", value: rs(x.turnover, 0) }] };
            }}
          />
        </ChartCard>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {monthly.length > 0 && (
          <ChartCard title="P&L by month" subtitle="by the month each trade closed" legend={<GainLossLegend />} table={<GroupTable rows={d.monthly} name="Month" turnover />}>
            <ColumnChart bars={monthly} label="P&L by month" labels={monthly.length <= 14} maxLabels={14} tip={(i) => groupTip(d.monthly[i], monthName(d.monthly[i].name))} />
          </ChartCard>
        )}
        {dist.length > 0 && (
          <ChartCard
            title="How big the trades' P&L were"
            subtitle="closed trades counted by their P&L"
            legend={<GainLossLegend />}
            table={<SimpleTable head={["P&L from", "to", "Trades", "Their P&L"]} rows={d.distribution.map((b) => [pnlText(b.lo), pnlText(b.hi), b.count, pnlText(b.pnl)])} />}
          >
            <ColumnChart
              bars={dist}
              label="Closed trades by P&L"
              fmt={(v) => num(v, 0)}
              valueFmt={(v) => num(v, 0)}
              labels={dist.length <= 14}
              maxLabels={6}
              tip={(i) => {
                const b = d.distribution[i];
                return { title: `${pnlText(b.lo)} to ${pnlText(b.hi)}`, rows: [{ label: `trade${b.count === 1 ? "" : "s"}`, value: String(b.count) }, { label: "their P&L", value: pnlText(b.pnl) }] };
              }}
            />
          </ChartCard>
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {topUnder.length > 0 && (
          <ChartCard
            title="P&L by underlying"
            subtitle={d.by_underlying.length > topUnder.length ? `the ${topUnder.length} biggest of ${d.by_underlying.length}: the table has every one` : "every underlying traded"}
            legend={<GainLossLegend />}
            table={<GroupTable rows={d.by_underlying} name="Underlying" turnover />}
          >
            <HBarChart rows={topUnder.map((g) => ({ key: g.name, name: g.name, v: g.pnl }))} label="P&L by underlying" tip={(i) => groupTip(topUnder[i], topUnder[i].name)} />
          </ChartCard>
        )}
        {small.map(
          (c) =>
            c.rows.length > 0 && (
              <ChartCard key={c.title} title={c.title} subtitle={c.sub} legend={<GainLossLegend />} table={<GroupTable rows={c.rows.map((g) => ({ ...g, name: c.name ? c.name(g.name) : g.name }))} />}>
                <HBarChart rows={c.rows.map((g) => ({ key: g.name, name: c.name ? c.name(g.name) : g.name, v: g.pnl }))} label={c.title} tip={(i) => groupTip(c.rows[i], c.name ? c.name(c.rows[i].name) : c.rows[i].name)} />
              </ChartCard>
            ),
        )}
      </div>
    </div>
  );
}

// --- lists -------------------------------------------------------------------------------------------------------------------

type ListTab = "trips" | "fills" | "open" | "under" | "statement" | "charges";

function Lists({ d }: { d: Analysis }) {
  const [tab, setTab] = useState<ListTab>("trips");
  return (
    <Card>
      <Tabs<ListTab>
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "trips", label: `Closed trades (${d.trips.length})` },
          { value: "fills", label: `All fills (${d.fills.length})` },
          { value: "open", label: `Still open (${d.open.length})` },
          { value: "under", label: "By underlying" },
          { value: "statement", label: `Upstox P&L statement (${d.statement.count})` },
          { value: "charges", label: "Charges" },
        ]}
      />
      <div className="pt-4">
        {tab === "trips" && <TripsTable rows={d.trips} />}
        {tab === "fills" && <FillsTable rows={d.fills} />}
        {tab === "open" && <OpenTable rows={d.open} />}
        {tab === "under" && <GroupTable rows={d.by_underlying} name="Underlying" turnover />}
        {tab === "statement" && <Statement d={d} />}
        {tab === "charges" && <ChargesTable d={d} />}
      </div>
    </Card>
  );
}

type Col<T> = { label: string; right?: boolean; cell: (r: T) => ReactNode; sort?: (r: T) => number | string; csv?: (r: T) => string | number | null };

/** A list with sortable columns, a search box, pages of 50 and a CSV download. */
function DataTable<T>({ rows, cols, search, file, initial, empty }: {
  rows: T[]; cols: Col<T>[]; search?: (r: T) => string; file: string; initial?: { col: number; desc: boolean }; empty: string;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(initial ?? { col: -1, desc: true });
  const [page, setPage] = useState(0);
  const per = 50;
  const shown = useMemo(() => {
    let out = q && search ? rows.filter((r) => search(r).toLowerCase().includes(q.toLowerCase())) : rows;
    const c = cols[sort.col];
    if (c?.sort) {
      const key = c.sort;
      out = [...out].sort((x, y) => {
        const a = key(x);
        const b = key(y);
        const v = a < b ? -1 : a > b ? 1 : 0;
        return sort.desc ? -v : v;
      });
    }
    return out;
  }, [rows, q, sort, cols, search]);
  const pages = Math.max(1, Math.ceil(shown.length / per));
  const p = Math.min(page, pages - 1);
  const download = () => {
    const esc = (v: unknown) => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const body = [cols.map((c) => esc(c.label)).join(","), ...shown.map((r) => cols.map((c) => esc(c.csv ? c.csv(r) : "")).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([body], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = file;
    link.click();
    URL.revokeObjectURL(url);
  };
  if (!rows.length) return <div className="py-6 text-center text-sm text-ink-3">{empty}</div>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {search ? (
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search" aria-label="Search the list" className={cx(inputClass, "max-w-xs")} />
        ) : (
          <span />
        )}
        <Button size="sm" icon={<Download className="size-3.5" />} onClick={download}>
          CSV
        </Button>
      </div>
      <div className="table-wrap -mx-1">
        <table className="w-full text-sm" style={{ minWidth: Math.max(640, cols.length * 76) }}>
          <thead>
            <tr className="border-b border-line text-left text-xs text-ink-3">
              {cols.map((c, i) => (
                <th key={c.label} className={cx("px-2 py-2 font-medium", c.right && "text-right")} aria-sort={sort.col === i ? (sort.desc ? "descending" : "ascending") : undefined}>
                  {c.sort ? (
                    <button type="button" className="hover:text-ink" onClick={() => { setSort((s) => ({ col: i, desc: s.col === i ? !s.desc : true })); setPage(0); }}>
                      {c.label}
                      {sort.col === i ? (sort.desc ? " ↓" : " ↑") : ""}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.slice(p * per, p * per + per).map((r, k) => (
              <tr key={k} className="border-b border-line last:border-b-0">
                {cols.map((c) => (
                  <td key={c.label} className={cx("px-2 py-2.5", c.right && "num text-right")}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!shown.length && <div className="py-4 text-center text-sm text-ink-3">Nothing matches the search.</div>}
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs text-ink-2">
          <span>
            {p * per + 1}–{Math.min(shown.length, p * per + per)} of {shown.length}
          </span>
          <Button size="sm" disabled={p === 0} onClick={() => setPage(p - 1)}>
            Previous
          </Button>
          <Button size="sm" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

const KindBadge = ({ k }: { k: TradeKind }) => <Badge tone="neutral">{k}</Badge>;

function TripsTable({ rows }: { rows: ClosedTrade[] }) {
  const cols: Col<ClosedTrade>[] = [
    { label: "Closed", cell: (t) => <span className="num whitespace-nowrap text-xs text-ink-2">{day(t.exit_day)}</span>, sort: (t) => t.exit_day + t.entry_day, csv: (t) => t.exit_day },
    { label: "Contract", cell: (t) => <span className="font-medium text-ink">{t.contract}</span>, sort: (t) => t.contract, csv: (t) => t.contract },
    { label: "Type", cell: (t) => <KindBadge k={t.kind} />, sort: (t) => t.kind, csv: (t) => t.kind },
    { label: "Side", cell: (t) => (t.direction === "long" ? "Long" : "Short"), sort: (t) => t.direction, csv: (t) => t.direction },
    { label: "Qty", right: true, cell: (t) => num(t.qty, 0), sort: (t) => t.qty, csv: (t) => t.qty },
    { label: "Opened", cell: (t) => <span className="num whitespace-nowrap text-xs text-ink-2">{t.same_day ? "same day" : day(t.entry_day)}</span>, sort: (t) => t.entry_day, csv: (t) => t.entry_day },
    { label: "Entry", right: true, cell: (t) => rs(t.entry_price), sort: (t) => t.entry_price, csv: (t) => t.entry_price },
    { label: "Exit", right: true, cell: (t) => rs(t.exit_price), sort: (t) => t.exit_price, csv: (t) => t.exit_price },
    { label: "Held", right: true, cell: (t) => (t.same_day ? "0 d" : `${t.days_held} d`), sort: (t) => t.days_held, csv: (t) => t.days_held },
    { label: "P&L", right: true, cell: (t) => <span className={cx("font-medium", tone(t.pnl))}>{pnlText(t.pnl, 2)}</span>, sort: (t) => t.pnl, csv: (t) => t.pnl },
    { label: "P&L %", right: true, cell: (t) => <span className={tone(t.pnl_pct)}>{t.pnl_pct != null ? `${signed(t.pnl_pct, 1)}%` : "—"}</span>, sort: (t) => t.pnl_pct ?? 0, csv: (t) => t.pnl_pct },
  ];
  return (
    <div className="space-y-2">
      <p className="text-xs text-ink-3">
        Fills of the same contract on the same day are matched at that day's average prices (Upstox gives the day of a fill, not its time); what is left closes earlier days first in, first out.
      </p>
      <DataTable rows={rows} cols={cols} search={(t) => `${t.contract} ${t.underlying}`} file="closed-trades.csv" empty="No closed trades." />
    </div>
  );
}

function FillsTable({ rows }: { rows: Fill[] }) {
  const cols: Col<Fill>[] = [
    { label: "Day", cell: (x) => <span className="num whitespace-nowrap text-xs text-ink-2">{day(x.day)}</span>, sort: (x) => x.day + x.trade_id.padStart(20, "0"), csv: (x) => x.day },
    { label: "Side", cell: (x) => <span className={cx("font-medium", x.side === "buy" ? "text-up" : "text-down")}>{x.side === "buy" ? "BUY" : "SELL"}</span>, sort: (x) => x.side, csv: (x) => x.side },
    { label: "Contract", cell: (x) => <span className="font-medium text-ink">{x.contract}</span>, sort: (x) => x.contract, csv: (x) => x.contract },
    { label: "Type", cell: (x) => <KindBadge k={x.kind} />, sort: (x) => x.kind, csv: (x) => x.kind },
    { label: "Qty", right: true, cell: (x) => num(x.qty, 0), sort: (x) => x.qty, csv: (x) => x.qty },
    { label: "Price", right: true, cell: (x) => rs(x.price), sort: (x) => x.price, csv: (x) => x.price },
    { label: "Value", right: true, cell: (x) => rs(x.value, 0), sort: (x) => x.value, csv: (x) => x.value },
    { label: "Exchange", cell: (x) => <span className="text-xs text-ink-2">{x.exchange ?? "—"}</span>, sort: (x) => x.exchange ?? "", csv: (x) => x.exchange },
    { label: "Trade id", cell: (x) => <span className="num text-xs text-ink-3">{x.trade_id || "—"}</span>, csv: (x) => x.trade_id },
  ];
  return <DataTable rows={rows} cols={cols} search={(x) => `${x.contract} ${x.trade_id}`} file="fills.csv" empty="No fills." />;
}

function OpenTable({ rows }: { rows: OpenLot[] }) {
  const cols: Col<OpenLot>[] = [
    { label: "Contract", cell: (o) => <span className="font-medium text-ink">{o.contract}</span>, sort: (o) => o.contract, csv: (o) => o.contract },
    { label: "Side", cell: (o) => (o.direction === "long" ? "Bought" : "Sold"), sort: (o) => o.direction, csv: (o) => o.direction },
    { label: "Qty", right: true, cell: (o) => num(o.qty, 0), sort: (o) => o.qty, csv: (o) => o.qty },
    { label: "Average", right: true, cell: (o) => rs(o.price), sort: (o) => o.price, csv: (o) => o.price },
    { label: "Value", right: true, cell: (o) => rs(o.value, 0), sort: (o) => o.value, csv: (o) => o.value },
    { label: "Since", cell: (o) => <span className="num text-xs text-ink-2">{day(o.since)}</span>, sort: (o) => o.since, csv: (o) => o.since },
    { label: "Expiry", cell: (o) => (o.expiry ? <span className={cx("num text-xs", o.ended ? "text-warn" : "text-ink-2")}>{day(o.expiry)}{o.ended ? " (passed)" : ""}</span> : "—"), sort: (o) => o.expiry ?? "", csv: (o) => o.expiry },
    { label: "What it means", cell: (o) => <span className="text-xs text-ink-2">{o.note}</span>, csv: (o) => o.note },
  ];
  return <DataTable rows={rows} cols={cols} search={(o) => o.contract} file="still-open.csv" empty="Everything bought in this range was sold (and the other way round)." />;
}

function Statement({ d }: { d: Analysis }) {
  const s = d.statement;
  const cols: Col<StatementRow>[] = [
    { label: "Name", cell: (r) => <span className="font-medium text-ink">{r.name ?? "—"}</span>, sort: (r) => r.name ?? "", csv: (r) => r.name },
    { label: "Type", cell: (r) => <span className="text-xs text-ink-2">{r.type ?? "—"}</span>, sort: (r) => r.type ?? "", csv: (r) => r.type },
    { label: "Qty", right: true, cell: (r) => num(r.qty, 0), sort: (r) => r.qty ?? 0, csv: (r) => r.qty },
    { label: "Bought", cell: (r) => <span className="num text-xs text-ink-2">{day(r.buy_date)}</span>, sort: (r) => r.buy_date ?? "", csv: (r) => r.buy_date },
    { label: "Buy average", right: true, cell: (r) => rs(r.buy_avg), sort: (r) => r.buy_avg ?? 0, csv: (r) => r.buy_avg },
    { label: "Sold", cell: (r) => <span className="num text-xs text-ink-2">{day(r.sell_date)}</span>, sort: (r) => r.sell_date ?? "", csv: (r) => r.sell_date },
    { label: "Sell average", right: true, cell: (r) => rs(r.sell_avg), sort: (r) => r.sell_avg ?? 0, csv: (r) => r.sell_avg },
    { label: "P&L", right: true, cell: (r) => <span className={cx("font-medium", tone(r.pnl))}>{pnlText(r.pnl, 2)}</span>, sort: (r) => r.pnl ?? 0, csv: (r) => r.pnl },
  ];
  const diff = s.pnl != null ? Math.round((s.pnl - d.all_trades_pnl) * 100) / 100 : null;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Stat label="Upstox's statement" value={<span className={tone(s.pnl)}>{pnlText(s.pnl)}</span>} sub={`${s.count} line${s.count === 1 ? "" : "s"}, whole range`} />
        <Stat label="Closed trades here" value={<span className={tone(d.all_trades_pnl)}>{pnlText(d.all_trades_pnl)}</span>} sub="whole range, before charges" />
        <Stat label="Difference" value={diff == null ? "—" : pnlText(diff)} sub="settlements at expiry and how buys are paired" />
      </div>
      <DataTable rows={s.rows} cols={cols} search={(r) => `${r.name ?? ""} ${r.isin ?? ""}`} file="upstox-pnl-statement.csv" empty="Upstox sent no P&L statement for these dates (it may be a day behind)." />
    </div>
  );
}

function ChargesTable({ d }: { d: Analysis }) {
  const c = d.charges;
  if (!c) return <div className="py-6 text-center text-sm text-ink-3">Upstox did not send the charges for these dates.</div>;
  const rows: [string, number][] = [
    ["Brokerage", c.brokerage],
    ["STT (securities transaction tax)", c.stt],
    ["Exchange transaction charges", c.transaction],
    ["GST", c.gst],
    ["Stamp duty", c.stamp_duty],
    ["SEBI turnover fee", c.sebi_turnover],
    ["Clearing charges", c.clearing],
    ["Demat (DP) charges", c.demat_transaction],
    ["Other charges", c.others],
  ];
  return (
    <div className="max-w-xl">
      <SimpleTable head={["Charge", "Amount"]} rows={[...rows.map(([k, v]) => [k, rs(v)]), [<span className="font-semibold text-ink">Total</span>, <span className="font-semibold text-ink">{rs(c.total)}</span>]]} />
      <p className="mt-2 text-xs text-ink-3">For every trade in the range ({day(d.range.start)} – {day(d.range.end)}), as Upstox reports it.</p>
    </div>
  );
}

function SimpleTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="table-wrap -mx-1">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-ink-3">
            {head.map((h, i) => (
              <th key={h} className={cx("px-2 py-2 font-medium", i > 0 && "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, k) => (
            <tr key={k} className="border-b border-line last:border-b-0">
              {r.map((c, i) => (
                <td key={i} className={cx("px-2 py-2", i > 0 ? "num text-right" : "text-ink")}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
