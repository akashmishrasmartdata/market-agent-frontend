import { Activity, CalendarDays, ChevronDown, ChevronRight, Download, FlaskConical, History as HistoryIcon, Play, Radio, RotateCcw, X } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DateRangePicker, type DayRange } from "../components/DateRangePicker";
import { useFeedback } from "../components/feedback";
import { MultiSelect } from "../components/MultiSelect";
import { Badge, Button, Card, CardHeader, ErrorNote, Loading, Notice, PageHeader, Row, Segmented, Stat, Switch, Tabs, cx, inputClass } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { num, price, signedPct } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import {
  trial,
  type TrialArchived,
  type TrialBook,
  type TrialDayRow,
  type TrialEvent,
  type TrialItemStatus,
  type TrialLiveStatus,
  type TrialOpenRow,
  type TrialOverview,
  type TrialRef,
  type TrialReference,
  type TrialRun,
  type TrialStrategy,
  type TrialTrade,
} from "../lib/trial";

// The strategy trial: eleven published strategies on their published rules, each in its own ₹10 lakh paper book, side by
// side for a week or more, to see which works best. Each one's switch is its strategy switch. In market hours the books
// trade live (the open's orders, the stops, the SAR's buy stops, Bollinger's 5-minute bars); the evening run after 15:45
// decides the next session. Live: what each book holds and does now; History: every trade; Leaderboard: the books side by side.

const RULE_LABEL: Record<string, string> = {
  buy_when: "Buy when",
  sell_short_when: "Sell short when",
  exit_long_when: "Sell when",
  exit_short_when: "Cover a short when",
  entry: "In and out",
  hold: "Holding",
  stop: "Stop-loss",
  trailing: "Trailing stop",
  target: "Target",
  book: "Its book",
};

const VERIFIED: Record<string, { label: string; tone: "up" | "warn"; title: string }> = {
  verified: { label: "Rules verified", tone: "up", title: "Every rule was checked against its published source." },
  partly: { label: "Partly verified", tone: "warn", title: "Some rules could not be checked against the source: see the pending items." },
  pending: { label: "Source pending", tone: "warn", title: "The published rules could not be read in full: see the pending items." },
};

type PeriodKey = "10y" | "2016_20" | "2021_25" | "pre_selection" | "last_year" | "post_publication";
const PERIODS: { key: PeriodKey; label: string; title?: string }[] = [
  { key: "10y", label: "10 years" },
  { key: "2016_20", label: "2017–20" },
  { key: "2021_25", label: "2021–25" },
  { key: "pre_selection", label: "Before last year", title: "Dec 2016 – Dec 2025: the years before the one the eleven were chosen on" },
  { key: "last_year", label: "Last year", title: "15 Dec 2025 – 22 Dec 2026: the year the eleven were chosen on" },
  { key: "post_publication", label: "After its source", title: "From the source's own date: what it could not have seen" },
];

const QUALITY: Record<string, { label: string; tone: "neutral" | "warn" }> = {
  point_in_time: { label: "Point-in-time data", tone: "neutral" },
  complete: { label: "Complete data", tone: "neutral" },
  biased: { label: "Biased backtest", tone: "warn" },
  one_year: { label: "1 year of data", tone: "warn" },
};

const tone = (x: number | null | undefined) => (x == null ? "text-ink-2" : x > 0 ? "text-up" : x < 0 ? "text-down" : "text-ink");
const rupees = (x: number | null | undefined) => price(x, "INR", 0);
const dayText = (d?: string | null) => (d ? new Date(`${d}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const vsNifty = (ret?: number | null, nifty?: number | null) => (ret == null || nifty == null ? null : ret - nifty);

function runText(r: TrialRun | null): string {
  if (!r) return "No run yet: the first one is after 15:45 IST on the next trading day with a strategy switched on.";
  if (r.error) return `The last run failed (${r.error}). It tries again in 15 minutes.`;
  if (r.ran) return `Last run ${dayText(r.day)}: ${r.books} book(s) on ${r.stocks} stocks, ${r.bought} bought, ${r.sold} sold.`;
  return `Last check ${r.day ? dayText(r.day) : ""}: ${r.why || "did not run"}.`;
}

const refTitle = (r: TrialRef, index?: boolean) =>
  (index && r.index
    ? `${r.index.name}: ${signedPct(r.index.return_pct, 1)} (${signedPct(r.index.cagr_pct, 1)} a year). The trial's replication: ${signedPct(r.cagr_pct, 1)} a year, survivorship-biased. `
    : "") +
  `${dayText(r.from)} – ${dayText(r.to)}: ${r.closed} trades, won ${r.win_rate ?? "—"}%, profit factor ${r.profit_factor ?? "—"}, ` +
  `max drawdown ${num(r.max_drawdown_pct, 1)}%, Sharpe ${r.sharpe ?? "—"}; before costs ${signedPct(r.gross_cagr_pct ?? r.gross_return_pct, 1)}` +
  (r.benchmark ? `; ${r.benchmark.name} ${signedPct(cagrOr(r.benchmark), 1)}` : "");

const cagrOr = (b?: { cagr_pct?: number | null; return_pct?: number | null } | null) => (b ? (b.cagr_pct ?? b.return_pct ?? null) : null);

function Ref({ r, cagr, index }: { r?: TrialRef; cagr?: boolean; index?: boolean }) {
  if (!r) return <span className="text-ink-3">—</span>;
  const src = index && r.index ? r.index : r;
  const x = cagr ? src.cagr_pct : src.return_pct;
  const bm = index ? r.benchmark2 : r.benchmark;
  const bx = bm ? (cagr ? bm.cagr_pct : bm.return_pct) : null;
  return (
    <span title={refTitle(r, index)} className="whitespace-nowrap">
      <span className={tone(x)}>{x != null ? signedPct(x, 1) : "—"}</span>
      {cagr && x != null && <span className="text-ink-3"> /yr</span>}
      {index && r.index && (
        <span className="ml-1 rounded bg-warn-soft px-1 py-px text-[10px] font-medium text-warn" title="The official NSE index's own total return, not this trial's trades">
          NSE index
        </span>
      )}
      {bx != null && <span className="block text-[11px] text-ink-3">TRI {signedPct(bx, 1)}</span>}
    </span>
  );
}

function sortKey(s: TrialStrategy): number {
  if (s.book) return 1e6 + s.book.return_pct;
  return s.on ? 0 : -1e6 + (s.reference?.last_year?.return_pct ?? 0);
}

type View = "live" | "history" | "leaderboard";

export default function StrategyTrial() {
  const { toast, confirm } = useFeedback();
  const ov = useApi(() => trial.overview(), []);
  const marketOpen = ov.data?.live?.phase === "open" || ov.data?.live?.phase === "closing";
  useEvery(ov.refresh, marketOpen ? 10_000 : 60_000);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel | null>(null);
  const [params, setParams] = useSearchParams();
  const view: View = params.get("tab") === "history" ? "history" : params.get("tab") === "leaderboard" ? "leaderboard" : "live";
  const setView = (v: View) => setParams(v === "live" ? {} : { tab: v }, { replace: true });
  const d = ov.data;

  const exitOne = async (sid: string, name: string, symbol: string) => {
    const ok = await confirm({
      title: `Sell ${symbol.replace(".NS", "")} in ${name}?`,
      body: "A manual exit of this paper position: sold at the next live look (about 10 seconds) at the last price, less the trial's slippage, and marked as manual. Paper only: no order is sent.",
      confirmLabel: "Sell it",
      danger: true,
    });
    if (!ok) return;
    setBusy(`exit:${sid}:${symbol}`);
    try {
      await trial.exit(sid, symbol);
      toast(`${symbol.replace(".NS", "")} sells at the next live look (about 10 s), at the last price.`, "ok");
      ov.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const flip = async (s: TrialStrategy, on: boolean) => {
    setBusy(s.id);
    try {
      await api.switchStrategy(s.id, on);
      toast(
        on
          ? `${s.name} is on: its ₹10 lakh paper book starts at the next run after 15:45 IST.`
          : `${s.name} is off: it buys nothing new; what it holds still leaves on its own rules.`,
        "ok",
      );
      ov.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const allOn = async () => {
    if (!d) return;
    const off = d.strategies.filter((s) => !s.on);
    if (!off.length) return;
    const ok = await confirm({
      title: `Switch on all ${off.length} remaining trial strategies?`,
      body: "Each gets its own ₹10 lakh paper book, from the next run after 15:45 IST. Paper only: no order is ever sent.",
      confirmLabel: "Switch all on",
    });
    if (!ok) return;
    setBusy("all");
    try {
      for (const s of off) await api.switchStrategy(s.id, true);
      toast(`All ${d.strategies.length} trial strategies are on.`, "ok");
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
      ov.refresh();
    }
  };

  const runNow = async () => {
    setBusy("run");
    try {
      const r = await trial.run();
      toast(r.ran ? `Run done: ${r.bought} bought, ${r.sold} sold across ${r.books} book(s).` : r.why || "It did not run.", r.ran ? "ok" : "info");
      ov.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const reset = async (s: TrialStrategy) => {
    const ok = await confirm({
      title: `Start ${s.name} in a new book?`,
      body: "Its book so far is archived with every trade (kept, shown under the book) and a new ₹10 lakh book starts at the next run.",
      confirmLabel: "Archive and start a new book",
    });
    if (!ok) return;
    setBusy(s.id);
    try {
      await trial.reset(s.id);
      toast(`${s.name}'s book is archived; a new ₹10 lakh book starts at the next run.`, "ok");
      ov.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const rows = d ? [...d.strategies].sort((a, b) => sortKey(b) - sortKey(a)) : [];
  const onCount = d?.strategies.filter((s) => s.on).length ?? 0;

  return (
    <div>
      <PageHeader
        title="Strategy trial"
        subtitle="Eleven published strategies on their published rules, each in its own ₹10 lakh paper book, side by side: which one works best."
        right={
          d && (
            <div className="flex flex-wrap items-center gap-2">
              {onCount < d.strategies.length && (
                <Button onClick={allOn} busy={busy === "all"} disabled={!!busy}>
                  Switch all on
                </Button>
              )}
              <Button icon={<Play className="size-4" />} onClick={runNow} busy={busy === "run"} disabled={!!busy} title="Only after 15:45 IST on a trading day, once a day">
                Run today's check
              </Button>
            </div>
          )
        }
      />
      {ov.loading && !d && <Loading />}
      {ov.error && !d && <ErrorNote message={ov.error} onRetry={ov.refresh} />}
      {d && (
        <div className="mb-4">
          <Tabs<View>
            value={view}
            onChange={setView}
            tabs={[
              { value: "live", label: "Live" },
              { value: "history", label: "History" },
              { value: "leaderboard", label: "Leaderboard" },
            ]}
          />
        </div>
      )}
      {d && view === "live" && <LiveView d={d} busy={busy} onExit={exitOne} onOpen={setSel} />}
      {d && view === "history" && <HistoryView d={d} onOpen={setSel} />}
      {sel && d && <TradeDrawer sel={sel} d={d} onClose={() => setSel(null)} onExit={exitOne} busy={busy} />}
      {d && view === "leaderboard" && (
        <div className="space-y-5">
          <Notice tone="accent" icon={<FlaskConical className="size-4" />}>
            <b>Paper only: no order is ever sent.</b> Each switched-on strategy has its own {rupees(d.rules.capital)} book and trades its source's rules: stop orders at the Parabolic SAR, the ADX and Ichimoku stops trailed by the SAR, the weekly Supertrend, the 5-minute
            Bollinger fade intraday (flat by 15:25), GEM in one US fund a month, the two NSE index methods at their reviews. Fills: {d.rules.fill_text || "a signal at a close is filled at the next session's open"}. Where:{" "}
            {d.rules.universe}. The rule strategies hold at most {d.rules.slots} positions of {rupees(d.rules.slot_rupees)}.{" "}
            {d.live?.running ? "In market hours the books trade live on the session's quotes; the" : "The"} evening run after{" "}
            {d.rules.runs_after.replace(" on trading days", "")} reads the day's finished bars, with charges and {d.rules.slippage_bps} bp slippage a side. New rules never
            trade on an old switch: a strategy whose rules change is switched off, and its book is archived, never dropped. The auto trader never trades these. {runText(d.last)}
            {!d.running && " (This server's scheduler is off: use Run today's check.)"}
          </Notice>

          <Card pad={false}>
            <div className="px-5 pt-5">
              <CardHeader
                title="Leaderboard"
                subtitle={
                  d.since
                    ? `Since ${dayText(d.since)}. Return and drawdown on each ₹10 lakh book; "vs Nifty" is the return less the Nifty 50's over the same days.`
                    : d.strategies.some((s) => s.archiving)
                      ? "No book of the current rules yet. The earlier books (another engine or rules) are kept: the next run archives them, and each strategy's detail lists them. Switch strategies on: their new books start at the next run after 15:45 IST."
                      : "No book has started yet. Switch strategies on: their books start at the next run after 15:45 IST."
                }
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] text-[13px] tabular-nums">
                <thead>
                  <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                    <th className="py-2 pl-5 pr-2 font-medium">On</th>
                    <th className="py-2 pr-3 font-medium">Strategy</th>
                    <th className="py-2 pr-3 text-right font-medium">Value</th>
                    <th className="py-2 pr-3 text-right font-medium">Return</th>
                    <th className="py-2 pr-3 text-right font-medium">vs Nifty</th>
                    <th className="py-2 pr-3 text-right font-medium">Max drawdown</th>
                    <th className="py-2 pr-3 text-right font-medium">Open</th>
                    <th className="py-2 pr-3 text-right font-medium">Closed</th>
                    <th className="py-2 pr-3 text-right font-medium">Won</th>
                    <th className="py-2 pr-3 text-right font-medium">Payoff</th>
                    <th className="py-2 pr-3 text-right font-medium" title="The same rules before the trial, filled at the next open: 15 Dec 2025 – 22 Dec 2026, against the total-return benchmark">
                      Last year*
                    </th>
                    <th className="py-2 pr-5 text-right font-medium" title="The same rules before the trial, filled at the next open: Dec 2016 – Dec 2026, a year on average, against the total-return benchmark">
                      10 years*
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s, k) => {
                    const b = s.book;
                    const isOpen = open === s.id;
                    return (
                      <Fragment key={s.id}>
                        <tr className={cx("border-b border-line", isOpen && "bg-surface-2/60")}>
                          <td className="py-2 pl-5 pr-2">
                            <Switch on={s.on} onChange={(v) => flip(s, v)} disabled={!!busy} label={s.on ? `Switch ${s.name} off` : `Switch ${s.name} on`} />
                          </td>
                          <td className="py-2 pr-3">
                            <button type="button" onClick={() => setOpen(isOpen ? null : s.id)} className="flex items-center gap-1.5 text-left font-medium text-ink hover:text-accent">
                              {isOpen ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
                              {b && <span className="w-5 text-ink-3">{k + 1}.</span>}
                              {s.name}
                            </button>
                            <div className="ml-6 mt-0.5 flex flex-wrap gap-1.5">
                              <Badge>{s.category_label}</Badge>
                              {s.verified && VERIFIED[s.verified] && (
                                <Badge tone={VERIFIED[s.verified].tone} title={VERIFIED[s.verified].title}>
                                  {VERIFIED[s.verified].label}
                                </Badge>
                              )}
                              {s.reference?.data_quality && QUALITY[s.reference.data_quality.status] && (
                                <Badge tone={QUALITY[s.reference.data_quality.status].tone} title={s.reference.data_quality.text}>
                                  {QUALITY[s.reference.data_quality.status].label}
                                </Badge>
                              )}
                              {s.reference?.result_basis === "index" && (
                                <Badge
                                  tone="warn"
                                  title="Its backtest figures are the official NSE index's total return. The trial's own replication of the index is survivorship-biased, so it is not shown as this strategy's result and is not a validated result of the trading engine."
                                >
                                  Index figures, not our trades
                                </Badge>
                              )}
                              {b && <span className="text-xs text-ink-3">since {dayText(b.started_day)}</span>}
                              {!b && s.on && <span className="text-xs text-ink-3">starts at the next run</span>}
                              {s.archiving && (
                                <span className="text-xs text-ink-3" title={`Kept, not dropped: ${s.archiving}`}>
                                  earlier book: archived at the next run
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 pr-3 text-right">{b ? rupees(b.value) : "—"}</td>
                          <td className={cx("py-2 pr-3 text-right font-medium", tone(b?.return_pct))}>{b ? signedPct(b.return_pct, 2) : "—"}</td>
                          <td className={cx("py-2 pr-3 text-right", tone(vsNifty(b?.return_pct, b?.nifty_change_pct)))}>
                            {b ? signedPct(vsNifty(b.return_pct, b.nifty_change_pct), 2) : "—"}
                          </td>
                          <td className="py-2 pr-3 text-right">{b ? `${num(b.max_drawdown_pct, 1)}%` : "—"}</td>
                          <td className="py-2 pr-3 text-right">{b ? b.open : "—"}</td>
                          <td className="py-2 pr-3 text-right">{b ? b.closed : "—"}</td>
                          <td className="py-2 pr-3 text-right">{b?.win_rate != null ? `${num(b.win_rate, 0)}%` : "—"}</td>
                          <td className="py-2 pr-3 text-right">{b?.payoff != null ? num(b.payoff, 2) : "—"}</td>
                          <td className="py-2 pr-3 text-right">
                            <Ref r={s.reference?.last_year} index={s.reference?.result_basis === "index"} />
                          </td>
                          <td className="py-2 pr-5 text-right">
                            <Ref r={s.reference?.["10y"]} cagr index={s.reference?.result_basis === "index"} />
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="border-b border-line bg-surface-2/60">
                            <td colSpan={12} className="px-5 pb-5 pt-1">
                              <Detail s={s} onReset={() => reset(s)} busy={busy === s.id} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="px-5 py-3 text-xs text-ink-3">
              * {d.reference_note || "Backtests of the same rules before the trial."} "TRI": the total-return benchmark over the same days. Hover a figure for its trades,
              win rate and drawdown; open a strategy for every period, the published fill, its years and the earlier figures.
            </p>
          </Card>

          <Compare d={d} />
          <Runs runs={d.runs} />
        </div>
      )}
    </div>
  );
}

function Detail({ s, onReset, busy }: { s: TrialStrategy; onReset: () => void; busy: boolean }) {
  const detail = useApi(() => trial.book(s.id), [s.id, s.book?.last_day]);
  const b: TrialBook | null = s.book;
  const closed = detail.data?.closed || [];
  const hasWeight = !!b && b.positions.length > 1 && !b.positions.every((p) => p.stop != null) && s.category === "allocation";
  const hasStop = !!b && b.positions.some((p) => p.stop != null);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="min-w-0 space-y-3">
        <p className="text-[13px] leading-5 text-ink-2">{s.description}</p>
        {s.pending.length > 0 && (
          <div className="rounded-lg border border-warn/30 bg-warn-soft/40 px-3 py-2 text-[13px] text-ink-2">
            <div className="mb-1 text-[12px] font-medium uppercase tracking-wide text-warn">Not verified</div>
            <ul className="list-disc space-y-0.5 pl-4">
              {s.pending.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        )}
        {s.rules && (
          <dl className="divide-y divide-line rounded-lg border border-line bg-surface">
            {Object.entries(RULE_LABEL).map(([k, label]) =>
              s.rules?.[k] ? (
                <div key={k} className="grid gap-1 px-3 py-2 sm:grid-cols-[110px_1fr]">
                  <dt className="text-[12px] text-ink-3">{label}</dt>
                  <dd className="text-[13px] text-ink">{s.rules[k]}</dd>
                </div>
              ) : null,
            )}
          </dl>
        )}
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <Link to={`/strategies?open=${s.id}`} className="text-accent underline">
            Open on the Strategies page
          </Link>
          {b && (
            <Button size="sm" variant="ghost" icon={<RotateCcw className="size-4" />} onClick={onReset} busy={busy} title="Its book is archived with every trade, not dropped">
              New book
            </Button>
          )}
        </div>
      </div>
      <div className="min-w-0 space-y-4">
        {!b ? (
          <p className="text-[13px] text-ink-2">{s.on ? "Its book starts at the next run after 15:45 IST." : "Off: switch it on to start its ₹10 lakh paper book."}</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3 text-[13px]">
              <div>
                <div className="text-ink-3">Cash</div>
                <div className="font-medium text-ink">{rupees(b.cash)}</div>
              </div>
              <div>
                <div className="text-ink-3">Charges + slippage</div>
                <div className="font-medium text-ink">{rupees(b.charges + (b.slippage || 0))}</div>
              </div>
              <div>
                <div className="text-ink-3">Avg win / loss</div>
                <div className="font-medium text-ink">
                  {b.avg_win_pct != null ? signedPct(b.avg_win_pct, 2) : "—"} / {b.avg_loss_pct != null ? signedPct(b.avg_loss_pct, 2) : "—"}
                </div>
              </div>
            </div>
            {b.last_actions && (
              <div className="text-[13px] text-ink-2">
                <b className="text-ink">{dayText(b.last_actions.day)}:</b>{" "}
                {b.last_actions.trades ? (
                  `${b.last_actions.trades.length} intraday trade(s), net ${rupees(b.last_actions.trades.reduce((a, t) => a + t.net, 0))}`
                ) : (
                  <>
                    {b.last_actions.bought.length ? `bought ${b.last_actions.bought.map((x) => x.symbol.replace(".NS", "")).join(", ")}` : "bought nothing"}
                    {"; "}
                    {b.last_actions.sold.length ? `sold ${b.last_actions.sold.map((x) => x.symbol.replace(".NS", "")).join(", ")}` : "sold nothing"}
                  </>
                )}
                {b.last_actions.note && !(b.last_actions.trades && /^\d+ trade\(s\)$/.test(b.last_actions.note)) ? ` (${b.last_actions.note})` : ""}.
              </div>
            )}
            {b.review && (
              <div className="text-[13px] text-ink-2">
                <b className="text-ink">Holds the {b.review} review</b>
                {b.review_why ? `: ${b.review_why}` : ""}.
              </div>
            )}
            <div className="text-[12px] text-ink-3">
              {b.fill === "close" ? "Filled at the signal's close (as published)." : "Filled at the next session's open (a signal at a close is an order for the next open)."}
              {b.rules_version != null ? ` Rules version ${b.rules_version}.` : ""}
            </div>
            {!!b.orders?.length && (
              <div className="text-[13px] text-ink-2">
                <b className="text-ink">Orders for the next open:</b>{" "}
                {b.orders.map((o) => `${o.side === "buy" ? "buy" : "sell"} ${o.symbol.replace(".NS", "")}${o.init_stop != null ? ` (stop ${price(o.init_stop, "INR")})` : ""}`).join(", ")}.
              </div>
            )}
            <div>
              <div className="mb-1 text-[12px] font-medium uppercase tracking-wide text-ink-3">Holding ({b.positions.length})</div>
              {b.positions.length ? (
                <table className="w-full text-[13px] tabular-nums">
                  <thead>
                    <tr className="text-left text-ink-3">
                      <th className="py-1 pr-2 font-medium">Stock</th>
                      <th className="py-1 pr-2 font-medium">Since</th>
                      <th className="py-1 pr-2 text-right font-medium">Qty</th>
                      <th className="py-1 pr-2 text-right font-medium">Bought at</th>
                      <th className="py-1 pr-2 text-right font-medium">Last close</th>
                      {hasWeight && <th className="py-1 pr-2 text-right font-medium">Weight</th>}
                      {hasStop && (
                        <th className="py-1 pr-2 text-right font-medium" title="The stop for the next session">
                          Stop
                        </th>
                      )}
                      <th className="py-1 text-right font-medium">P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.positions.map((p) => (
                      <tr key={p.symbol} className="border-t border-line">
                        <td className="py-1 pr-2 text-ink">{p.symbol.replace(".NS", "")}</td>
                        <td className="py-1 pr-2 text-ink-2">{dayText(p.day)}</td>
                        <td className="py-1 pr-2 text-right">{p.qty}</td>
                        <td className="py-1 pr-2 text-right">{price(p.entry, "INR")}</td>
                        <td className="py-1 pr-2 text-right">{price(p.last, "INR")}</td>
                        {hasWeight && <td className="py-1 pr-2 text-right">{p.weight_pct != null ? `${num(p.weight_pct, 1)}%` : "—"}</td>}
                        {hasStop && <td className="py-1 pr-2 text-right">{p.stop != null ? price(p.stop, "INR") : "—"}</td>}
                        <td className={cx("py-1 text-right", tone(p.pnl))}>{p.pnl != null ? rupees(p.pnl) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-[13px] text-ink-2">Nothing held now.</p>
              )}
            </div>
            <div>
              <div className="mb-1 text-[12px] font-medium uppercase tracking-wide text-ink-3">Closed trades ({b.closed})</div>
              {detail.loading && !detail.data ? (
                <Loading className="min-h-[60px]" />
              ) : closed.length ? (
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-[13px] tabular-nums">
                    <thead>
                      <tr className="text-left text-ink-3">
                        <th className="py-1 pr-2 font-medium">Stock</th>
                        <th className="py-1 pr-2 font-medium">In – out</th>
                        <th className="py-1 pr-2 text-right font-medium">Return</th>
                        <th className="py-1 pr-2 text-right font-medium">Net</th>
                        <th className="py-1 font-medium">Why out</th>
                      </tr>
                    </thead>
                    <tbody>
                      {closed.map((c, i) => (
                        <tr key={`${c.symbol}-${c.exit_day}-${i}`} className="border-t border-line">
                          <td className="py-1 pr-2 text-ink">
                            {c.symbol.replace(".NS", "")}
                            {c.side === "short" && <span className="ml-1 text-xs text-down">short</span>}
                            {c.full === false && (
                              <span className="ml-1 text-xs text-ink-3" title="A part sold back to its weight: one trade with the position's last sale">
                                part
                              </span>
                            )}
                          </td>
                          <td className="py-1 pr-2 text-ink-2">
                            {c.entry_time ? `${dayText(c.entry_day)} ${c.entry_time}–${c.exit_time}` : `${dayText(c.entry_day)} – ${dayText(c.exit_day)}`}
                          </td>
                          <td className={cx("py-1 pr-2 text-right", tone(c.ret_pct))}>{signedPct(c.ret_pct, 2)}</td>
                          <td className={cx("py-1 pr-2 text-right", tone(c.net))}>{rupees(c.net)}</td>
                          <td className="py-1 text-ink-2">{c.why}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-[13px] text-ink-2">None yet.</p>
              )}
            </div>
          </>
        )}
        <Archived books={detail.data?.archived || []} />
      </div>
      <div className="min-w-0 space-y-3 lg:col-span-2">
        <RefTable r={s.reference} />
        <RefMore r={s.reference} />
      </div>
    </div>
  );
}

function Archived({ books }: { books: TrialArchived[] }) {
  if (!books.length) return null;
  return (
    <div>
      <div className="mb-1 text-[12px] font-medium uppercase tracking-wide text-ink-3">Archived books ({books.length})</div>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface text-[13px]">
        {books.map((a) => (
          <li key={a.key ?? "waiting"} className="px-3 py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-ink">
                {dayText(a.started_day)} – {dayText(a.last_day || a.archived_day)}
                {a.rules_version != null ? ` · rules v${a.rules_version}` : ""}
              </span>
              <span className={cx("tabular-nums", tone(a.return_pct))}>
                {rupees(a.value)} ({signedPct(a.return_pct, 2)})
              </span>
            </div>
            <div className="text-[12px] text-ink-3">
              {a.waiting ? "Archived at the next run" : `Archived ${dayText(a.archived_day)}`}: {a.why}. {a.closed} trade(s), {a.open} held
              {a.waiting ? "" : " when archived"}, won {a.win_rate != null ? `${num(a.win_rate, 0)}%` : "—"}.
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RefTable({ r }: { r: TrialReference | null }) {
  if (!r) return null;
  const rows = PERIODS.filter((p) => r[p.key]);
  const pub = r.published;
  const index = r.result_basis === "index";
  const hasPub = rows.some((p) => r[p.key]?.published_fill);
  if (!rows.length && !pub) return null;
  return (
    <div className="space-y-2">
      <div className="text-[12px] font-medium uppercase tracking-wide text-ink-3">Backtests of these rules*</div>
      {index && (
        <p className="text-[13px] text-ink-2">
          <b className="text-ink">The result is the official NSE index's own total-return series, not a result of this trial's trading engine.</b> The trial's
          replication reads today's index list for every past review, so it is survivorship-biased: shown as a method check only, with its gap to the index. Only
          this strategy's own paper book, from the day it is switched on, shows what the engine does.
        </p>
      )}
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[640px] text-[13px] tabular-nums">
            <thead>
              <tr className="text-left text-ink-3">
                <th className="py-1.5 pl-3 pr-2 font-medium">Period</th>
                {index ? (
                  <>
                    <th className="py-1.5 pr-2 text-right font-medium" title="The index's total return index (NSE)">
                      Index TRI
                    </th>
                    <th className="py-1.5 pr-2 text-right font-medium" title="Its parent index's total return index">
                      Parent TRI
                    </th>
                    <th className="py-1.5 pr-2 text-right font-medium" title="The trial's replication (survivorship-biased)">
                      Replication
                    </th>
                    <th className="py-1.5 pr-2 text-right font-medium">Gap</th>
                    <th className="py-1.5 pr-3 text-right font-medium">Index max fall</th>
                  </>
                ) : (
                  <>
                    <th className="py-1.5 pr-2 text-right font-medium">Return</th>
                    <th className="py-1.5 pr-2 text-right font-medium" title="Filled at the next session's open, after charges and slippage">
                      A year
                    </th>
                    <th className="py-1.5 pr-2 text-right font-medium" title="Charges and slippage added back">
                      Before costs
                    </th>
                    {hasPub && (
                      <th className="py-1.5 pr-2 text-right font-medium" title="The same rules filled at the signal's own close, as the source publishes them">
                        At the close
                      </th>
                    )}
                    <th className="py-1.5 pr-2 text-right font-medium" title="The total-return benchmark over the same days, a year">
                      Benchmark
                    </th>
                    <th className="py-1.5 pr-2 text-right font-medium">Max fall</th>
                    <th className="py-1.5 pr-2 text-right font-medium" title="Finished positions (a portfolio's trims are part of one)">
                      Trades
                    </th>
                    <th className="py-1.5 pr-2 text-right font-medium">Won</th>
                    <th className="py-1.5 pr-2 text-right font-medium" title="Gross profit over gross loss, by trade">
                      PF
                    </th>
                    <th className="py-1.5 pr-3 text-right font-medium">Sharpe</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ key, label, title }) => {
                const x = r[key] as TrialRef;
                const a = (v?: number | null, d = 1) => (v != null ? signedPct(v, d) : "—");
                const yr = (x.years ?? 0) >= 0.9;
                return (
                  <tr key={key} className="border-t border-line" title={`${title ? `${title}. ` : ""}${dayText(x.from)} – ${dayText(x.to)}${x.why ? ` (${x.why})` : ""}`}>
                    <td className="py-1.5 pl-3 pr-2 text-ink">{label}</td>
                    {index ? (
                      <>
                        <td className={cx("py-1.5 pr-2 text-right font-medium", tone(x.index?.cagr_pct ?? x.index?.return_pct))}>
                          {a(yr ? x.index?.cagr_pct : x.index?.return_pct)}
                          {yr && <span className="text-ink-3"> /yr</span>}
                        </td>
                        <td className="py-1.5 pr-2 text-right">{a(yr ? x.benchmark2?.cagr_pct : x.benchmark2?.return_pct)}</td>
                        <td className="py-1.5 pr-2 text-right text-ink-3">{a(yr ? x.cagr_pct : x.return_pct)}</td>
                        <td className="py-1.5 pr-2 text-right text-ink-3">{x.tracking_gap_cagr_pct != null && yr ? a(x.tracking_gap_cagr_pct) : "—"}</td>
                        <td className="py-1.5 pr-3 text-right">{x.index?.max_drawdown_pct != null ? `${num(x.index.max_drawdown_pct, 1)}%` : "—"}</td>
                      </>
                    ) : (
                      <>
                        <td className={cx("py-1.5 pr-2 text-right", tone(x.return_pct))}>{a(x.return_pct)}</td>
                        <td className={cx("py-1.5 pr-2 text-right font-medium", tone(x.cagr_pct))}>{yr ? a(x.cagr_pct) : "—"}</td>
                        <td className="py-1.5 pr-2 text-right">{yr ? a(x.gross_cagr_pct) : a(x.gross_return_pct)}</td>
                        {hasPub && <td className="py-1.5 pr-2 text-right">{x.published_fill ? (yr ? a(x.published_fill.cagr_pct) : a(x.published_fill.return_pct)) : "—"}</td>}
                        <td className="py-1.5 pr-2 text-right" title={x.benchmark?.name}>
                          {x.benchmark ? (yr ? a(x.benchmark.cagr_pct) : a(x.benchmark.return_pct)) : "—"}
                        </td>
                        <td className="py-1.5 pr-2 text-right">{num(x.max_drawdown_pct, 1)}%</td>
                        <td className="py-1.5 pr-2 text-right">{x.closed}</td>
                        <td className="py-1.5 pr-2 text-right">{x.win_rate != null ? `${num(x.win_rate, 0)}%` : "—"}</td>
                        <td className="py-1.5 pr-2 text-right">{x.profit_factor != null ? num(x.profit_factor, 2) : "—"}</td>
                        <td className="py-1.5 pr-3 text-right">{x.sharpe != null ? num(x.sharpe, 2) : "—"}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!index && rows.length > 0 && (
        <p className="text-[12px] text-ink-3">
          A year: filled at the next session's open, after charges and slippage.{hasPub ? " At the close: as the source publishes it." : ""} Under a year: the
          period's return. Benchmark: {(r["10y"] || r.last_year)?.benchmark?.name || "—"}.
        </p>
      )}
      {pub && (
        <p className="text-[13px] text-ink-2">
          <b className="text-ink">The index's factsheet</b> ({pub.source}
          {pub.as_of ? `, ${dayText(pub.as_of)}` : ""}, total returns): 1 year {pub.one_year_pct != null ? signedPct(pub.one_year_pct, 2) : "—"}, 5 years{" "}
          {pub.five_years_pct_a_year != null ? `${signedPct(pub.five_years_pct_a_year, 2)} a year` : "—"}, since {pub.since || "launch"}{" "}
          {pub.since_launch_pct_a_year != null ? `${signedPct(pub.since_launch_pct_a_year, 2)} a year` : "—"}.{pub.note ? ` ${pub.note}` : ""}
        </p>
      )}
    </div>
  );
}

function RefMore({ r }: { r: TrialReference | null }) {
  if (!r) return null;
  const years = Object.entries(r.yearly || {});
  const prev = r.previous?.["10y"] || r.previous?.last_year;
  const now = r["10y"] || r.last_year;
  const dd = r.drawdown?.worst;
  const acc = r.accounting;
  const index = r.result_basis === "index";
  return (
    <div className="space-y-2 text-[13px] text-ink-2">
      {r.data_quality && (
        <div className={cx("rounded-lg border px-3 py-2", r.data_quality.status === "biased" || r.data_quality.status === "one_year" ? "border-warn/30 bg-warn-soft/40" : "border-line bg-surface")}>
          <div className={cx("mb-0.5 text-[12px] font-medium uppercase tracking-wide", r.data_quality.status === "biased" ? "text-warn" : "text-ink-3")}>
            Data: {r.data_quality.label}
          </div>
          {r.data_quality.text}
        </div>
      )}
      {years.length > 1 && (
        <div>
          <div className="mb-1 text-[12px] font-medium uppercase tracking-wide text-ink-3">
            {index ? "The replication by year (the index's TRI beside it)" : "By year (the 10-year book, next-open fills), against the benchmark"}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {years.map(([y, v]) => (
              <div key={y} className="rounded border border-line bg-surface px-2 py-1 tabular-nums" title={v.partial ? "A part of the year" : undefined}>
                <div className="text-[11px] text-ink-3">
                  {y}
                  {v.partial ? "*" : ""}
                </div>
                <div className={cx("font-medium", tone(v.book_pct))}>{signedPct(v.book_pct, 1)}</div>
                {v.benchmark_pct != null && <div className="text-[11px] text-ink-3">{signedPct(v.benchmark_pct, 1)}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
      {(r.rolling?.["1y"] || dd) && (
        <p>
          {r.rolling?.["1y"] && (
            <>
              Rolling 1-year returns: {signedPct(r.rolling["1y"].min_pct, 1)} to {signedPct(r.rolling["1y"].max_pct, 1)} (median {signedPct(r.rolling["1y"].median_pct, 1)}),
              positive {num(r.rolling["1y"].positive_share_pct, 0)}% of the time.{" "}
            </>
          )}
          {r.rolling?.["3y"] && <>Rolling 3 years: {signedPct(r.rolling["3y"].min_pct, 1)} to {signedPct(r.rolling["3y"].max_pct, 1)} a year. </>}
          {dd && (
            <>
              Worst fall {num(dd.max_drawdown_pct, 1)}% ({dayText(dd.peak)} – {dayText(dd.trough)}),{" "}
              {dd.recovered ? `back to its peak on ${dayText(dd.recovered)} (${dd.days_to_recover} days)` : "not recovered by the end"}; longest under water{" "}
              {r.drawdown?.longest_under_water_days} days.
            </>
          )}
        </p>
      )}
      {prev && now && (
        <p>
          <b className="text-ink">Earlier figures</b> ({r.previous?.how}): {r.previous?.["10y"] ? "10 years" : "last year"}{" "}
          {r.previous?.["10y"] ? `${signedPct(prev.cagr_pct, 1)} a year` : signedPct(prev.return_pct, 1)}, won {prev.win_rate ?? "—"}%, PF {prev.profit_factor ?? "—"}. Now:{" "}
          {index && now.index
            ? `the index's own ${signedPct(r.previous?.["10y"] ? now.index.cagr_pct : now.index.return_pct, 1)}${r.previous?.["10y"] ? " a year" : ""}`
            : `${r.previous?.["10y"] ? `${signedPct(now.cagr_pct, 1)} a year` : signedPct(now.return_pct, 1)}, won ${now.win_rate ?? "—"}%, PF ${now.profit_factor ?? "—"}`}
          .{r.today_list?.["10y"] ? ` On today's Nifty 50 list for every past day (survivorship bias) the same fills made ${signedPct(r.today_list["10y"].cagr_pct, 1)} a year.` : ""}
        </p>
      )}
      {acc && (
        <p className="text-[12px] text-ink-3">
          Accounting {acc.ok ? "checked" : "FAILED its check"} a second way in {acc.runs_checked} run(s): cash and positions, realised and open P&amp;L, trades and the
          recomputed CAGR, drawdown and Sharpe.
          {acc.partial_sells > 0
            ? ` ${acc.partial_sells} of its ${acc.sells} sales were trims back to a weight: by position it is ${acc.round_trips} trade(s); counted by sale it would show a ${acc.sells_win_rate}% win rate and a profit factor of ${acc.sells_profit_factor}.`
            : ""}
        </p>
      )}
    </div>
  );
}

function Compare({ d }: { d: TrialOverview }) {
  if (!d.since) return null;
  return (
    <Card>
      <CardHeader
        title="Your other strategies over the same days"
        subtitle={`ATPS and NIFTY Options 5-Layer in the auto trader since ${dayText(d.since)}: their closed paper trades. Their sizes and risk rules are their own, so compare the direction, not the rupees.`}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        {d.compare.map((c) => (
          <div key={c.id} className="rounded-lg border border-line p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="truncate text-[13px] font-medium text-ink">{c.name}</div>
              <Badge tone={c.on ? "up" : "neutral"}>{c.on ? "On" : "Off"}</Badge>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-[13px] tabular-nums">
              <div>
                <div className="text-ink-3">Trades</div>
                <div className="font-medium text-ink">{c.trades}</div>
              </div>
              <div>
                <div className="text-ink-3">Net</div>
                <div className={cx("font-medium", tone(c.net))}>{rupees(c.net)}</div>
              </div>
              <div>
                <div className="text-ink-3">Won</div>
                <div className="font-medium text-ink">{c.win_rate != null ? `${num(c.win_rate, 0)}%` : "—"}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Runs({ runs }: { runs: TrialRun[] }) {
  if (!runs.length) return null;
  return (
    <Card>
      <CardHeader title="Daily runs" subtitle="Once a day after 15:45 IST on the day's finished bars; the newest first." />
      <ul className="divide-y divide-line text-[13px]">
        {runs.map((r, i) => (
          <li key={`${r.day}-${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
            <span className="w-28 font-medium text-ink">{dayText(r.day)}</span>
            <span className="text-ink-2">
              {r.ran ? `${r.books} book(s), ${r.stocks} stocks: ${r.bought} bought, ${r.sold} sold` : r.why}
              {r.problems?.length ? ` · ${r.problems.length} stock(s) left out (${r.problems.slice(0, 3).join("; ")})` : ""}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// --- live: what every book holds and does now --------------------------------------------------------------------------------

type Sel = { sid: string; name: string; open?: TrialOpenRow; trade?: TrialTrade };

const rs2 = (x: number | null | undefined) => price(x, "INR", 2);
const sym = (s: string) => s.replace(/\.(NS|BO)$/, "");
const cap = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const time = (t?: number | null) =>
  t ? new Date(t * 1000).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "—";
const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const heldText = (r: { held_days?: number | null; held_min?: number | null; intraday?: boolean; entry_at?: number | null }, now?: number) => {
  if (r.held_min != null) return r.held_min < 60 ? `${num(r.held_min, 0)} min` : `${num(r.held_min / 60, 1)} h`;
  if (r.intraday && r.entry_at && now) return `${num(Math.max(0, now - r.entry_at) / 60, 0)} min`;
  if (r.held_days == null) return "—";
  return r.held_days === 0 ? "today" : `${r.held_days} day${r.held_days === 1 ? "" : "s"}`;
};

const STATE_TONE: Record<TrialItemStatus["state"], "up" | "accent" | "warn" | "neutral"> = {
  in_trade: "up",
  orders: "accent",
  watching: "accent",
  waiting: "neutral",
  off: "neutral",
};

const EVENT_TONE: Record<string, string> = {
  fill: "text-accent",
  entry: "text-accent",
  stop: "text-down",
  exit: "text-ink-2",
  manual: "text-warn",
  order: "text-ink-3",
  note: "text-ink-3",
};

function phaseOf(live?: TrialLiveStatus): { label: string; tone: "up" | "warn" | "neutral" | "accent" } {
  if (!live || !live.running) return { label: live?.enabled ? "Live runner not running" : "Evening run only", tone: "warn" };
  switch (live.phase) {
    case "open":
      return { label: "Market open: trading live", tone: "up" };
    case "closing":
      return { label: "Market closed: last look", tone: "accent" };
    case "pre_open":
      return { label: "Before the open", tone: "neutral" };
    case "after":
      return { label: "Market closed", tone: "neutral" };
    case "closed":
      return { label: "Market holiday", tone: "neutral" };
    case "standby":
      return { label: "Standby (another server runs it)", tone: "warn" };
    default:
      return { label: "Starting", tone: "neutral" };
  }
}

function LiveView({ d, busy, onExit, onOpen }: { d: TrialOverview; busy: string | null; onExit: (sid: string, name: string, symbol: string) => void; onOpen: (s: Sel) => void }) {
  const live = d.live;
  const ph = phaseOf(live);
  const rows = d.open || [];
  const canExit = !!live?.running && live.phase === "open";
  const openPnl = rows.reduce((a, r) => a + (r.pnl ?? 0), 0);
  const books = d.strategies.filter((s) => s.book);
  const onCount = d.strategies.filter((s) => s.on).length;
  const value = books.reduce((a, s) => a + (s.live?.value ?? s.book?.value ?? 0), 0);
  const capital = books.length * d.rules.capital;
  const pending = live?.pending_exits || {};
  return (
    <div className="space-y-5">
      <Notice tone={ph.tone === "up" ? "up" : ph.tone === "warn" ? "warn" : "accent"} icon={<Radio className="size-4" />}>
        <b>{ph.label}.</b>{" "}
        {live?.running ? (
          <>
            {cap(live.text)}
            {live.last_look ? `; last look ${time(live.last_look)}` : ""}
            {live.bb_bar ? `; Bollinger read to the ${live.bb_bar} bar` : ""}.{" "}
          </>
        ) : (
          <>{cap(live?.text || "Trades are taken at the evening run only")}.{" "}</>
        )}
        The orders placed at a close fill at the next open, the ADX / Ichimoku / SAR stops sell when touched, the SAR's buy stops buy when touched (first touched first), and
        Bollinger trades its 5-minute bars; the evening run after 15:45 decides the next session. <b>Paper only: no order is ever sent.</b>
        {live?.error && live.error_at && <span className="block text-xs text-warn">Last problem {time(live.error_at)}: {live.error}</span>}
      </Notice>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Open positions" value={rows.length} sub={`${books.filter((s) => (s.live?.open.length ?? 0) > 0).length} book(s) in a trade`} />
        <Stat label="Open P&L" value={<span className={tone(openPnl)}>{rupees(openPnl)}</span>} sub={live?.marks_at ? `at ${time(live.marks_at)}` : "at the last close"} />
        <Stat label="Books' value" value={books.length ? rupees(value) : "—"} sub={books.length ? `${signedPct(((value - capital) / capital) * 100, 2)} on ${rupees(capital)}` : "no book yet"} />
        <Stat label="Strategies on" value={`${onCount} of ${d.strategies.length}`} sub={`${books.length} book(s) running`} />
      </div>

      <Card pad={false}>
        <div className="px-5 pt-5">
          <CardHeader
            icon={<Activity className="size-4" />}
            title="Live paper trades"
            subtitle="Every open position of every book, at the last price (in market hours) or the last close. Click a row for its details. Paper only."
          />
        </div>
        {rows.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-ink-3">Nothing held now.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-[13px] tabular-nums">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                  <th className="py-2 pl-5 pr-3 font-medium">Strategy</th>
                  <th className="py-2 pr-3 font-medium">Stock</th>
                  <th className="py-2 pr-3 text-right font-medium">Qty</th>
                  <th className="py-2 pr-3 text-right font-medium">Entry</th>
                  <th className="py-2 pr-3 text-right font-medium">LTP</th>
                  <th className="py-2 pr-3 text-right font-medium" title="The stop for this session (ADX, Ichimoku, SAR); Bollinger: its stop and target">
                    Stop loss
                  </th>
                  <th className="py-2 pr-3 text-right font-medium">P&amp;L</th>
                  <th className="py-2 pr-3 text-right font-medium">Since</th>
                  <th className="py-2 pr-5 text-right font-medium" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const asked = (pending[r.sid] || []).includes(r.symbol);
                  return (
                    <tr key={`${r.sid}-${r.symbol}`} className="cursor-pointer border-b border-line hover:bg-surface-2/60" onClick={() => onOpen({ sid: r.sid, name: r.name, open: r })}>
                      <td className="py-2 pl-5 pr-3 text-ink">{r.name}</td>
                      <td className="py-2 pr-3">
                        <span className="font-medium text-ink">{sym(r.symbol)}</span>
                        {r.side === "short" && <span className="ml-1 text-xs text-down">short</span>}
                        {r.intraday && <Badge className="ml-2">Intraday</Badge>}
                        {asked && (
                          <Badge tone="warn" className="ml-2">
                            Exit asked
                          </Badge>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right">{r.qty}</td>
                      <td className="py-2 pr-3 text-right">{rs2(r.entry)}</td>
                      <td className="py-2 pr-3 text-right">
                        {r.ltp != null ? rs2(r.ltp) : "—"}
                        {r.change_pct != null && <div className={cx("text-[11px]", tone(r.change_pct))}>{signedPct(r.change_pct, 2)} today</div>}
                        {r.ltp != null && r.live_price === false && <div className="text-[11px] text-ink-3">last close</div>}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {r.stop != null ? rs2(r.stop) : "—"}
                        {r.target != null && <div className="text-[11px] text-ink-3">target {rs2(r.target)}</div>}
                      </td>
                      <td className={cx("py-2 pr-3 text-right font-medium", tone(r.pnl))}>
                        {r.pnl != null ? rs2(r.pnl) : "—"}
                        {r.pnl_pct != null && <div className="text-[11px]">{signedPct(r.pnl_pct, 2)}</div>}
                      </td>
                      <td className="py-2 pr-3 text-right text-ink-2">
                        {r.intraday ? r.entry_time : dayText(r.day)}
                        <div className="text-[11px] text-ink-3">{heldText(r, live?.last_look ?? undefined)}</div>
                      </td>
                      <td className="py-2 pr-5 text-right" onClick={(e) => e.stopPropagation()}>
                        {r.exitable && (
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={!canExit || asked || !!busy}
                            busy={busy === `exit:${r.sid}:${r.symbol}`}
                            title={canExit ? "Sell at the next live look, at the last price (paper)" : "A manual exit is made in market hours, with the live trial running"}
                            onClick={() => onExit(r.sid, r.name, r.symbol)}
                          >
                            Exit
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Watching d={d} />
        <ActivityFeed events={d.events || []} />
      </div>

      <CapitalByStrategy d={d} />
      <DailySummary onOpen={onOpen} />
    </div>
  );
}

function Watching({ d }: { d: TrialOverview }) {
  const withOrders = d.strategies.filter((s) => s.live?.orders.length);
  const withStops = d.strategies.filter((s) => s.live?.stop_orders_count);
  const bb = d.strategies.filter((s) => s.live?.intraday_pending.length);
  return (
    <Card>
      <CardHeader title="Orders and buy stops" subtitle="What fills at the next open, and the Parabolic SAR's buy stops resting for the session (bought when the high touches them)." />
      {!withOrders.length && !withStops.length && !bb.length ? (
        <p className="text-sm text-ink-3">No order or buy stop is waiting.</p>
      ) : (
        <div className="space-y-3 text-[13px]">
          {withOrders.map((s) => (
            <div key={s.id}>
              <div className="font-medium text-ink">{s.name}: for the next open</div>
              <ul className="mt-1 space-y-0.5 text-ink-2">
                {s.live!.orders.map((o) => (
                  <li key={`${o.side}-${o.symbol}`}>
                    <span className={o.side === "buy" ? "text-accent" : "text-down"}>{o.side === "buy" ? "Buy" : "Sell"}</span> {sym(o.symbol)}{" "}
                    <span className="text-ink-3">
                      ({o.why}
                      {o.stop != null ? `; stop ${rs2(o.stop)}` : o.init_stop != null ? `; stop ${rs2(o.init_stop)}` : ""}; placed {dayText(o.placed)})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {withStops.map((s) => (
            <div key={`${s.id}-stops`}>
              <div className="font-medium text-ink">
                {s.name}: {s.live!.stop_orders_count} buy stop(s)
                {s.live!.today?.refused.length ? <span className="font-normal text-ink-3"> · {s.live!.today.refused.length} touched with no free position</span> : null}
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {s.live!.stop_orders.map((o) => (
                  <span key={o.symbol} className="rounded border border-line bg-surface px-1.5 py-0.5 tabular-nums text-ink-2" title={`Bought when the high touches ${rs2(o.level)}`}>
                    {sym(o.symbol)} {num(o.level, 2)}
                  </span>
                ))}
                {s.live!.stop_orders_count > s.live!.stop_orders.length && <span className="text-ink-3">+{s.live!.stop_orders_count - s.live!.stop_orders.length} more</span>}
              </div>
            </div>
          ))}
          {bb.map((s) => (
            <div key={`${s.id}-bb`} className="text-ink-2">
              <span className="font-medium text-ink">{s.name}:</span> signals waiting for the next bar's open: {s.live!.intraday_pending.map(sym).join(", ")}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function ActivityFeed({ events }: { events: TrialEvent[] }) {
  return (
    <Card>
      <CardHeader title="Activity" subtitle="The books' latest fills, stops, orders and notes, newest first (live in the session, then the evening run)." />
      {events.length === 0 ? (
        <p className="text-sm text-ink-3">Nothing yet: the first fills come at the next open, or at the evening run.</p>
      ) : (
        <ol className="max-h-80 space-y-1.5 overflow-y-auto text-[13px]">
          {events.map((e, i) => (
            <li key={`${e.at}-${i}`} className="grid grid-cols-[92px_58px_1fr] gap-2">
              <span className="tabular-nums text-ink-3" title={e.by === "evening" ? "the evening run" : "live in the session"}>
                {e.day !== istToday() ? `${dayText(e.day).slice(0, 6)} ` : ""}
                {e.time.slice(0, 5)}
              </span>
              <span className={cx("text-xs font-medium uppercase", EVENT_TONE[e.kind] || "text-ink-3")}>{e.kind}</span>
              <span className="text-ink-2">
                {e.name && <span className="text-ink">{e.name}: </span>}
                {e.text}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function CapitalByStrategy({ d }: { d: TrialOverview }) {
  const rows = [...d.strategies].sort((a, b) => (b.live?.value ?? b.book?.value ?? -1) - (a.live?.value ?? a.book?.value ?? -1));
  return (
    <Card pad={false}>
      <div className="px-5 pt-5">
        <CardHeader title="Capital by strategy" subtitle={`Each book's ${rupees(d.rules.capital)}: what it is worth now, its cash, its open P&L and what it is doing.`} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-[13px] tabular-nums">
          <thead>
            <tr className="whitespace-nowrap border-y border-line bg-surface-2 text-left text-ink-3">
              <th className="py-2 pl-5 pr-3 font-medium">Strategy</th>
              <th className="py-2 pr-3 font-medium">Now</th>
              <th className="py-2 pr-3 text-right font-medium">Value</th>
              <th className="py-2 pr-3 text-right font-medium">Return</th>
              <th className="py-2 pr-3 text-right font-medium">Cash</th>
              <th className="py-2 pr-3 text-right font-medium">Invested</th>
              <th className="py-2 pr-5 text-right font-medium">Open P&amp;L</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const b = s.book;
              const v = s.live?.value ?? b?.value ?? null;
              const ret = v != null ? ((v - d.rules.capital) / d.rules.capital) * 100 : null;
              return (
                <tr key={s.id} className="border-b border-line">
                  <td className="py-2 pl-5 pr-3 text-ink">{s.name}</td>
                  <td className="py-2 pr-3">
                    {s.status ? (
                      <span title={s.status.text}>
                        <Badge tone={STATE_TONE[s.status.state]}>{s.status.label}</Badge> <span className="text-xs text-ink-3">{s.status.text}</span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-2 pr-3 text-right">{v != null ? rupees(v) : "—"}</td>
                  <td className={cx("py-2 pr-3 text-right", tone(ret))}>{ret != null ? signedPct(ret, 2) : "—"}</td>
                  <td className="py-2 pr-3 text-right">{b ? rupees(b.cash) : "—"}</td>
                  <td className="py-2 pr-3 text-right">{s.live ? rupees(s.live.open.reduce((a, o) => a + o.qty * (o.ltp ?? o.entry), 0)) : "—"}</td>
                  <td className={cx("py-2 pr-5 text-right", tone(s.live?.open_pnl))}>{s.live?.open_pnl != null ? rupees(s.live.open_pnl) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function DailySummary({ onOpen }: { onOpen: (s: Sel) => void }) {
  const [day, setDay] = useState<string | undefined>(undefined);
  const r = useApi(() => trial.daily(day), [day]);
  useEvery(r.refresh, 30_000);
  const [open, setOpen] = useState<string | null>(null);
  const x = r.data;
  const days = x ? Array.from(new Set([x.day, ...x.days])).sort().reverse() : [];
  return (
    <Card pad={false}>
      <div className="px-5 pt-5">
        <CardHeader
          icon={<CalendarDays className="size-4" />}
          title="Daily summary"
          subtitle="One day of every book: the trades it closed (entry, exit, stop loss, gross P&L, charges, net P&L, holding time), what it bought, its value change and why signals were left. One day never picks the best strategy."
          right={
            x && (
              <select className={cx(inputClass, "w-40")} value={x.day} onChange={(e) => setDay(e.target.value)} aria-label="Day">
                {days.map((d0) => (
                  <option key={d0} value={d0}>
                    {dayText(d0)}
                  </option>
                ))}
              </select>
            )
          }
        />
      </div>
      {r.loading && !x && <Loading className="px-5 pb-5" />}
      {r.error && !x && <ErrorNote message={r.error} onRetry={r.refresh} className="mx-5 mb-5" />}
      {x && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-[13px] tabular-nums">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                  <th className="py-2 pl-5 pr-3 font-medium">Strategy</th>
                  <th className="py-2 pr-3 text-right font-medium">Closed</th>
                  <th className="py-2 pr-3 text-right font-medium">Bought</th>
                  <th className="py-2 pr-3 text-right font-medium">Win rate</th>
                  <th className="py-2 pr-3 text-right font-medium">Gross</th>
                  <th className="py-2 pr-3 text-right font-medium">Charges</th>
                  <th className="py-2 pr-3 text-right font-medium">Net</th>
                  <th className="py-2 pr-3 text-right font-medium" title="The book's value change that day (closed and open positions)">
                    Day change
                  </th>
                  <th className="py-2 pr-5 font-medium">Note</th>
                </tr>
              </thead>
              <tbody>
                {x.strategies.map((row) => (
                  <DayLine key={row.id} row={row} open={open === row.id} onToggle={() => setOpen(open === row.id ? null : row.id)} onOpen={onOpen} />
                ))}
                <tr className="border-t-2 border-line font-medium">
                  <td className="py-2 pl-5 pr-3">All eleven ({rupees(x.capital_each)} each, paper)</td>
                  <td className="py-2 pr-3 text-right">{x.total.count}</td>
                  <td className="py-2 pr-3 text-right">{x.strategies.reduce((a, s) => a + s.opened.length, 0)}</td>
                  <td className="py-2 pr-3 text-right">{x.total.win_rate != null ? `${num(x.total.win_rate, 0)}%` : "—"}</td>
                  <td className={cx("py-2 pr-3 text-right", tone(x.total.gross))}>{rupees(x.total.gross)}</td>
                  <td className="py-2 pr-3 text-right">{rupees(x.total.charges)}</td>
                  <td className={cx("py-2 pr-3 text-right", tone(x.total.net))}>{rupees(x.total.net)}</td>
                  <td className={cx("py-2 pr-3 text-right", tone(x.total.change))}>{rupees(x.total.change)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
          <p className="px-5 py-3 text-xs text-ink-3">{x.note} Times are IST; today's change is at the last prices.</p>
        </>
      )}
    </Card>
  );
}

function DayLine({ row, open, onToggle, onOpen }: { row: TrialDayRow; open: boolean; onToggle: () => void; onOpen: (s: Sel) => void }) {
  return (
    <>
      <tr className={cx("border-b border-line align-top", open && "bg-surface-2/60")}>
        <td className="py-2 pl-5 pr-3">
          <button type="button" onClick={onToggle} className="flex items-center gap-1.5 text-left font-medium text-ink hover:text-accent" disabled={!row.started}>
            {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
            {row.name}
          </button>
          {!row.on && <div className="ml-6 text-xs text-ink-3">off</div>}
        </td>
        <td className="py-2 pr-3 text-right">{row.started ? row.count : "—"}</td>
        <td className="py-2 pr-3 text-right">{row.started ? row.opened.length : "—"}</td>
        <td className="py-2 pr-3 text-right">{row.win_rate != null ? `${num(row.win_rate, 0)}%` : "—"}</td>
        <td className={cx("py-2 pr-3 text-right", tone(row.started ? row.gross : null))}>{row.started ? rupees(row.gross) : "—"}</td>
        <td className="py-2 pr-3 text-right">{row.started ? rupees(row.charges) : "—"}</td>
        <td className={cx("py-2 pr-3 text-right font-medium", tone(row.started ? row.net : null))}>{row.started ? rupees(row.net) : "—"}</td>
        <td className={cx("py-2 pr-3 text-right", tone(row.change))}>{row.change != null ? rupees(row.change) : "—"}</td>
        <td className="max-w-[320px] py-2 pr-5 text-xs text-ink-3">{!row.started ? "no book" : row.note || "—"}</td>
      </tr>
      {open && (
        <tr className="border-b border-line bg-surface-2/60">
          <td colSpan={9} className="px-5 pb-4 pt-1">
            {row.trades.length === 0 ? (
              <p className="text-sm text-ink-3">No trade closed this day.</p>
            ) : (
              <TradesTable trades={row.trades} onOpen={onOpen} compact />
            )}
            {row.opened.length > 0 && (
              <div className="mt-3">
                <h4 className="mb-1 text-xs font-semibold text-ink">Bought this day</h4>
                <ul className="space-y-0.5 text-xs text-ink-2">
                  {row.opened.map((o, i) => (
                    <li key={`${o.symbol}-${i}`}>
                      {sym(o.symbol)} ×{o.qty} at {rs2(o.entry)}
                      {o.entry_time ? ` (${o.entry_time})` : ""}
                      {o.closed ? " · closed the same day" : o.stop != null ? ` · stop ${rs2(o.stop)}` : ""}
                      {o.why || o.entry_why ? <span className="text-ink-3"> · {o.why || o.entry_why}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {row.events.length > 0 && (
              <div className="mt-3">
                <h4 className="mb-1 text-xs font-semibold text-ink">Activity</h4>
                <ul className="space-y-0.5 text-xs text-ink-2">
                  {row.events.map((e, i) => (
                    <li key={`${e.at}-${i}`}>
                      <span className="tabular-nums text-ink-3">{e.time.slice(0, 5)}</span> <span className={cx("uppercase", EVENT_TONE[e.kind])}>{e.kind}</span> {e.text}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function TradesTable({ trades, onOpen, compact }: { trades: TrialTrade[]; onOpen: (s: Sel) => void; compact?: boolean }) {
  const th = "py-1.5 pr-3 font-medium";
  return (
    <div className="overflow-x-auto">
      <table className={cx("w-full text-[13px] tabular-nums", compact ? "min-w-[1080px]" : "min-w-[1240px]")}>
        <thead>
          <tr className={cx("whitespace-nowrap text-left text-ink-3", compact ? "border-b border-line" : "border-y border-line bg-surface-2")}>
            {!compact && <th className={cx(th, "pl-5")}>Strategy</th>}
            <th className={cx(th, compact && "pl-0")}>Stock</th>
            <th className={th}>Entry → exit</th>
            <th className={cx(th, "text-right")}>Qty</th>
            <th className={cx(th, "text-right")}>Entry</th>
            <th className={cx(th, "text-right")}>Exit</th>
            <th className={cx(th, "text-right")}>Stop loss</th>
            <th className={cx(th, "text-right")}>Gross</th>
            <th className={cx(th, "text-right")}>Charges</th>
            <th className={cx(th, "text-right")}>Net</th>
            <th className={cx(th, "text-right")}>Held</th>
            <th className={cx(th, !compact && "pr-5")}>Why out</th>
          </tr>
        </thead>
        <tbody>
          {trades.map((t, i) => (
            <tr key={`${t.sid}-${t.symbol}-${t.exit_day}-${t.exit_time}-${i}`} className="cursor-pointer border-b border-line/60 align-top hover:bg-surface-2/60" onClick={() => onOpen({ sid: t.sid, name: t.name, trade: t })}>
              {!compact && <td className="min-w-[180px] py-1.5 pl-5 pr-3 text-ink">{t.name}</td>}
              <td className="whitespace-nowrap py-1.5 pr-3">
                <span className="font-medium text-ink">{sym(t.symbol)}</span>
                {t.side === "short" && <span className="ml-1 text-xs text-down">short</span>}
                {!t.full && <span className="ml-1 text-xs text-ink-3" title="A part sold back to its weight">part</span>}
                {t.manual && <Badge tone="warn" className="ml-1">Manual</Badge>}
              </td>
              <td className="whitespace-nowrap py-1.5 pr-3 text-ink-2">
                {t.entry_day === t.exit_day ? `${dayText(t.exit_day)} ${t.entry_time ?? ""}${t.entry_time ? "–" : ""}${t.exit_time ?? ""}` : `${dayText(t.entry_day)} → ${dayText(t.exit_day)}${t.exit_time ? ` ${t.exit_time}` : ""}`}
              </td>
              <td className="whitespace-nowrap py-1.5 pr-3 text-right">{t.qty}</td>
              <td className="whitespace-nowrap py-1.5 pr-3 text-right">{rs2(t.entry)}</td>
              <td className="whitespace-nowrap py-1.5 pr-3 text-right">{rs2(t.exit)}</td>
              <td className="whitespace-nowrap py-1.5 pr-3 text-right">{t.stop != null ? rs2(t.stop) : "—"}</td>
              <td className={cx("whitespace-nowrap py-1.5 pr-3 text-right", tone(t.gross))}>{rs2(t.gross)}</td>
              <td className="whitespace-nowrap py-1.5 pr-3 text-right">{rs2(t.charges)}</td>
              <td className={cx("whitespace-nowrap py-1.5 pr-3 text-right font-medium", tone(t.net))}>
                {rs2(t.net)}
                {t.ret_pct != null && <div className="text-[11px]">{signedPct(t.ret_pct, 2)}</div>}
              </td>
              <td className="whitespace-nowrap py-1.5 pr-3 text-right">{heldText(t)}</td>
              <td className={cx("min-w-[200px] max-w-[280px] py-1.5 pr-3 text-xs text-ink-2", !compact && "pr-5")}>{t.why || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- history: every closed trade ------------------------------------------------------------------------------------------

function HistoryView({ d, onOpen }: { d: TrialOverview; onOpen: (s: Sel) => void }) {
  const [range, setRange] = useState<DayRange>({ from: null, to: null });
  const [sids, setSids] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [result, setResult] = useState<"all" | "win" | "loss">("all");
  const r = useApi(() => trial.trades({ start: range.from, end: range.to ?? range.from, sid: sids }), [range.from, range.to, sids.join(",")]);
  useEvery(r.refresh, 60_000);
  const names: Record<string, string> = Object.fromEntries(d.strategies.map((s) => [s.id, s.name]));
  const all = r.data?.trades || [];
  const shown = all
    .filter((t) => !q || sym(t.symbol).toLowerCase().includes(q.trim().toLowerCase()))
    .filter((t) => (result === "all" ? true : result === "win" ? t.net > 0 : t.net <= 0));
  const full = shown.filter((t) => t.full);
  const wins = full.filter((t) => t.net > 0);
  const losses = full.filter((t) => t.net <= 0);
  const sum = (f: (t: TrialTrade) => number) => shown.reduce((a, t) => a + f(t), 0);
  const avg = (xs: TrialTrade[]) => (xs.length ? xs.reduce((a, t) => a + t.net, 0) / xs.length : null);
  const tradeDays = new Set(all.map((t) => t.exit_day || ""));

  const download = () => {
    const head = ["strategy", "stock", "side", "qty", "entry_day", "entry_time", "entry", "exit_day", "exit_time", "exit", "stop", "gross", "charges", "net", "return_pct", "held", "why_in", "why_out", "manual"];
    const cell = (v: unknown) => {
      const t = v == null ? "" : String(v);
      return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const lines = shown.map((t) =>
      [t.name, sym(t.symbol), t.side, t.qty, t.entry_day, t.entry_time, t.entry, t.exit_day, t.exit_time, t.exit, t.stop, t.gross, t.charges, t.net, t.ret_pct, heldText(t), t.entry_why, t.why, t.manual ? "yes" : ""]
        .map(cell)
        .join(","),
    );
    const blob = new Blob(["\ufeff" + [head.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `strategy-trial-trades${range.from ? `-${range.from}${range.to && range.to !== range.from ? `-to-${range.to}` : ""}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <Card pad={false}>
        <div className="px-5 pt-5">
          <CardHeader
            icon={<HistoryIcon className="size-4" />}
            title="Trade history"
            subtitle="Every closed trade of every paper book, newest first: entry, exit, stop loss, gross P&L, charges, net P&L, holding time and why it closed. Click a trade for its details. Paper only."
            right={
              <Button size="sm" icon={<Download className="size-4" />} disabled={!shown.length} onClick={download}>
                CSV
              </Button>
            }
          />
          <div className="flex flex-wrap items-end gap-3 pb-3">
            <div className="text-xs text-ink-3">
              Exit dates
              <DateRangePicker value={range} onChange={setRange} max={d.today ?? istToday()} marked={tradeDays} label="Dates" />
            </div>
            <MultiSelect label="Strategy" options={d.strategies.map((s) => s.id)} value={sids} onChange={setSids} allLabel="All strategies" format={(s) => names[s] || s} width="w-56" />
            <label className="text-xs text-ink-3">
              Stock
              <input className={cx(inputClass, "mt-1 w-36")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. RELIANCE" />
            </label>
            <Segmented<"all" | "win" | "loss">
              label="Result"
              value={result}
              onChange={setResult}
              options={[
                { value: "all", label: "All" },
                { value: "win", label: "Profit" },
                { value: "loss", label: "Loss" },
              ]}
            />
          </div>
        </div>
        {r.loading && !r.data && <Loading className="px-5 pb-5" />}
        {r.error && !r.data && <ErrorNote message={r.error} onRetry={r.refresh} className="mx-5 mb-5" />}
        {r.data && (
          <>
            <div className="grid grid-cols-2 gap-3 px-5 pb-4 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Closed trades" value={full.length} sub={shown.length !== full.length ? `${shown.length - full.length} part sale(s) too` : undefined} />
              <Stat label="Win rate" value={full.length ? `${num((100 * wins.length) / full.length, 0)}%` : "—"} sub={`${wins.length} won · ${losses.length} lost`} />
              <Stat label="Gross" value={<span className={tone(sum((t) => t.gross))}>{rupees(sum((t) => t.gross))}</span>} />
              <Stat label="Charges" value={rupees(sum((t) => t.charges))} />
              <Stat label="Net" value={<span className={tone(sum((t) => t.net))}>{rupees(sum((t) => t.net))}</span>} />
              <Stat label="Avg win / loss" value={`${avg(wins) != null ? rupees(avg(wins)) : "—"} / ${avg(losses) != null ? rupees(avg(losses)) : "—"}`} />
            </div>
            {shown.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-ink-3">{all.length ? "No trade matches these filters." : "No trade has closed yet."}</p>
            ) : (
              <TradesTable trades={shown} onOpen={onOpen} />
            )}
            <p className="px-5 py-3 text-xs text-ink-3">Paper results of unvalidated strategies: a few weeks never pick the best strategy. Times are IST.</p>
          </>
        )}
      </Card>
    </div>
  );
}

// --- one trade's details --------------------------------------------------------------------------------------------------

function TradeDrawer({ sel, d, onClose, onExit, busy }: { sel: Sel; d: TrialOverview; onClose: () => void; onExit: (sid: string, name: string, symbol: string) => void; busy: string | null }) {
  const det = useApi(() => trial.book(sel.sid), [sel.sid]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const o = sel.open;
  const t = sel.trade;
  const symbol = (o || t)!.symbol;
  const live = d.live;
  const canExit = !!o?.exitable && !!live?.running && live.phase === "open";
  const asked = (live?.pending_exits?.[sel.sid] || []).includes(symbol);
  const fromDay = o?.day || t?.entry_day || "";
  const toDay = t?.exit_day || "9999-12-31";
  const events = (det.data?.events || []).filter((e) => e.symbol === symbol && e.day >= fromDay && e.day <= toDay);
  const s = d.strategies.find((x) => x.id === sel.sid);
  const net = o ? o.pnl : t?.net;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`${sel.name} ${sym(symbol)}`} className="h-full w-full max-w-2xl overflow-y-auto border-l border-line bg-surface shadow-xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-ink">
                {sym(symbol)} <span className="font-normal text-ink-2">· {sel.name}</span>
              </h2>
              {o ? <Badge tone="up">Open</Badge> : <Badge>Closed</Badge>}
              {(o?.side || t?.side) === "short" && <Badge tone="down">Short</Badge>}
              {o?.intraday && <Badge>Intraday</Badge>}
              {t?.manual && <Badge tone="warn">Manual exit</Badge>}
              {asked && <Badge tone="warn">Exit asked</Badge>}
              <Badge>Paper only</Badge>
            </div>
            <p className="mt-1 text-xs text-ink-3">
              Bought {dayText(fromDay)}
              {o?.entry_time || t?.entry_time ? ` ${o?.entry_time || t?.entry_time}` : ""}
              {t ? ` · sold ${dayText(t.exit_day)}${t.exit_time ? ` ${t.exit_time}` : ""}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <div className="text-right">
              <div className={cx("text-lg font-semibold tabular-nums", tone(net))}>{net != null ? rs2(net) : "—"}</div>
              <div className="text-xs text-ink-3">{o ? "open P&L at the last price" : "net, after every charge"}</div>
            </div>
            {o?.exitable && (
              <Button size="sm" variant="danger" busy={busy === `exit:${sel.sid}:${symbol}`} disabled={!canExit || asked || !!busy} onClick={() => onExit(sel.sid, sel.name, symbol)}>
                Exit
              </Button>
            )}
            <button onClick={onClose} className="rounded-md p-1 text-ink-2 hover:bg-surface-2" aria-label="Close">
              <X className="size-5" />
            </button>
          </div>
        </div>

        <section className="px-5 py-4">
          <h3 className="mb-2 text-sm font-semibold text-ink">Trade</h3>
          <div className="grid gap-x-8 sm:grid-cols-2">
            <div>
              <Row label="Quantity">{o?.qty ?? t?.qty}</Row>
              <Row label="Entry price">{rs2(o?.entry ?? t?.entry)}</Row>
              <Row label={o ? "Last price" : "Exit price"}>{o ? (o.ltp != null ? rs2(o.ltp) : "—") : rs2(t?.exit)}</Row>
              <Row label="Held">{o ? heldText(o, live?.last_look ?? undefined) : t ? heldText(t) : "—"}</Row>
            </div>
            <div>
              <Row label={o ? "Stop loss now" : "Stop loss"}>{(o?.stop ?? t?.stop) != null ? rs2(o?.stop ?? t?.stop) : "—"}</Row>
              <Row label="First stop">{(o?.init_stop ?? t?.init_stop) != null ? rs2(o?.init_stop ?? t?.init_stop) : "—"}</Row>
              <Row label="Target">{(o?.target ?? t?.target) != null ? rs2(o?.target ?? t?.target) : "—"}</Row>
              <Row label="Invested">{rupees((o?.qty ?? t?.qty ?? 0) * (o?.entry ?? t?.entry ?? 0))}</Row>
            </div>
          </div>
          {(o?.why || t?.entry_why) && (
            <p className="mt-3 text-[13px] text-ink-2">
              <span className="text-ink-3">Why it bought: </span>
              {o?.why || t?.entry_why}
            </p>
          )}
          {t?.why && (
            <p className="mt-1 text-[13px] text-ink-2">
              <span className="text-ink-3">Why it sold: </span>
              {t.why}
            </p>
          )}
          {s?.rules && (
            <p className="mt-1 text-[13px] text-ink-2">
              <span className="text-ink-3">Its exit rule: </span>
              {s.rules.stop || s.rules.trailing || s.rules.exit_long_when || s.rules.entry || "—"}
            </p>
          )}
        </section>

        {t && (
          <section className="border-t border-line px-5 py-4">
            <h3 className="mb-2 text-sm font-semibold text-ink">Profit / loss</h3>
            <div className="grid gap-x-8 sm:grid-cols-2">
              <div>
                <Row label="Gross">
                  <span className={tone(t.gross)}>{rs2(t.gross)}</span>
                </Row>
                <Row label="Charges" hint="brokerage, STT, exchange and SEBI fees, stamp duty, GST (both sides)">
                  {rs2(t.charges)}
                </Row>
              </div>
              <div>
                <Row label="Net">
                  <span className={tone(t.net)}>{rs2(t.net)}</span>
                </Row>
                <Row label="Return">{t.ret_pct != null ? signedPct(t.ret_pct, 2) : "—"}</Row>
              </div>
            </div>
            <p className="mt-2 text-xs text-ink-3">Prices include the trial's {d.rules.slippage_bps} bp slippage a side.</p>
          </section>
        )}

        <section className="border-t border-line px-5 py-4">
          <h3 className="mb-2 text-sm font-semibold text-ink">What happened</h3>
          {events.length === 0 ? (
            <p className="text-sm text-ink-3">{det.loading && !det.data ? "Loading…" : "No activity was logged for this trade (it was made before the activity log)."}</p>
          ) : (
            <ol className="space-y-1.5 text-[13px]">
              {events.map((e, i) => (
                <li key={`${e.at}-${i}`} className="grid grid-cols-[110px_58px_1fr] gap-2">
                  <span className="tabular-nums text-ink-3">
                    {dayText(e.day).slice(0, 6)} {e.time.slice(0, 5)}
                  </span>
                  <span className={cx("text-xs font-medium uppercase", EVENT_TONE[e.kind] || "text-ink-3")}>{e.kind}</span>
                  <span className="text-ink-2">{e.text}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
