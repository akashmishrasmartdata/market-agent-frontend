import { ChevronDown, ChevronRight, FlaskConical, Play, RotateCcw } from "lucide-react";
import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { useFeedback } from "../components/feedback";
import { Badge, Button, Card, CardHeader, ErrorNote, Loading, Notice, PageHeader, Switch, cx } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { num, price, signedPct } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import {
  trial,
  type TrialArchived,
  type TrialBook,
  type TrialOverview,
  type TrialRef,
  type TrialReference,
  type TrialRun,
  type TrialStrategy,
} from "../lib/trial";

// The strategy trial: eleven published strategies on their published rules, each in its own ₹10 lakh paper book, side by
// side for a week or more, to see which works best. Each one's switch is its strategy switch; the books step once a day
// after the close (the 5-minute one replays the day's bars).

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

export default function StrategyTrial() {
  const { toast, confirm } = useFeedback();
  const ov = useApi(() => trial.overview(), []);
  useEvery(ov.refresh, 60_000);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const d = ov.data;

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
        <div className="space-y-5">
          <Notice tone="accent" icon={<FlaskConical className="size-4" />}>
            <b>Paper only: no order is ever sent.</b> Each switched-on strategy has its own {rupees(d.rules.capital)} book and trades its source's rules: stop orders at the Parabolic SAR, the ADX and Ichimoku stops trailed by the SAR, the weekly Supertrend, the 5-minute
            Bollinger fade intraday (flat by 15:25), GEM in one US fund a month, the two NSE index methods at their reviews. Fills: {d.rules.fill_text || "a signal at a close is filled at the next session's open"}. Where:{" "}
            {d.rules.universe}. The rule strategies hold at most {d.rules.slots} positions of {rupees(d.rules.slot_rupees)}. It runs once a day after{" "}
            {d.rules.runs_after.replace(" on trading days", "")} on the day's finished bars, with charges and {d.rules.slippage_bps} bp slippage a side. New rules never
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
