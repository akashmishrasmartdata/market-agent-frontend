import { BookOpen, CalendarDays, ChevronDown, ChevronRight, Download, ExternalLink, FlaskConical, History as HistoryIcon, RotateCcw, TriangleAlert, X } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useFeedback } from "../components/feedback";
import { DateRangePicker, inRange, rangeLabel, type DayRange } from "../components/DateRangePicker";
import { TradeIntel, istToday } from "../components/tradeIntel";
import { Badge, Button, Card, CardHeader, ErrorNote, Loading, Notice, PageHeader, Row, Segmented, Stat, Switch, Tabs, cx, inputClass } from "../components/ui";
import { friendlyError } from "../lib/api";
import { num, price } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import {
  optTrial,
  type OptArchived,
  type OptBook,
  type OptCompare,
  type OptDayRow,
  type OptDaily,
  type OptDayTrade,
  type OptDetail,
  type OptEvent,
  type OptLeg,
  type OptMarginBasis,
  type OptMode,
  type OptOverview,
  type OptPosition,
  type OptStrategy,
  type OptTrade,
  type OptUpstoxMargin,
  type OptVerified,
} from "../lib/optTrial";

// The NIFTY options trial: sixteen NIFTY options configurations (fifteen strategies; the 9:20 straddle with a 25% and a
// 40% stop), each in its own paper book, one lot a leg, traded live in market hours on Upstox's quotes. All start
// switched off. Paper only: no order is ever sent, and the auto trader never reads these books.

const CLASS: Record<OptVerified, { label: string; tone: "up" | "warn" | "neutral"; title: string }> = {
  verified: { label: "Verified", tone: "up", title: "Every material rule was read from its published source." },
  partly: { label: "Partially verified", tone: "warn", title: "Published rules, coded as published; what the source does not show is listed as SOURCE VERIFICATION PENDING." },
  experimental: { label: "Experimental", tone: "neutral", title: "No published rules were found: the trial's own rules, never presented as a published strategy." },
};

const STATE_TONE: Record<string, "neutral" | "accent" | "up" | "warn"> = {
  off: "neutral", waiting: "accent", in_trade: "up", exiting: "warn", blocked: "warn", done: "neutral", skipped: "warn",
};

const rupees = (x: number | null | undefined) => price(x, "INR", 0);
const rs2 = (x: number | null | undefined) => price(x, "INR", 2);
const tone = (x: number | null | undefined) => (x == null ? "text-ink-2" : x > 0 ? "text-up" : x < 0 ? "text-down" : "text-ink");
const time = (t?: number | null) => (t ? new Date(t * 1000).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "—");
const dayTime = (t?: number | null) =>
  t ? new Date(t * 1000).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "—";
const dayText = (d?: string | null) => (d ? new Date(`${d}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const legText = (l: OptLeg) => `${l.side === "buy" ? "BUY" : "SELL"} ${l.strike} ${l.type}`;

function Classification({ s }: { s: Pick<OptStrategy, "verified" | "source_status" | "pending"> }) {
  const c = CLASS[s.verified];
  return (
    <>
      <Badge tone={c.tone} title={c.title}>
        {c.label}
      </Badge>
      {s.source_status === "SOURCE VERIFICATION PENDING" && (
        <Badge tone="warn" title={s.pending.join("\n")}>
          Source verification pending
        </Badge>
      )}
    </>
  );
}

/** The strategies in SHADOW mode: their hypothetical books, apart from the paper books above. */
function ShadowBooks() {
  const sh = useApi(() => optTrial.shadow(), []);
  useEvery(sh.refresh, 15_000);
  const rows = (sh.data?.strategies ?? []).filter((s) => s.on || s.position || (s.book && s.book.trades > 0));
  return (
    <Card pad={false}>
      <div className="px-5 pt-5">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              Shadow mode <Badge tone="warn">Hypothetical</Badge>
            </span>
          }
          subtitle="What each strategy's own rules would have done on the live quotes, with the same simulated fills and charges, in a separate shadow book. No paper trade was made: none of this is in a paper book's or any P&L."
        />
      </div>
      {sh.loading && !sh.data && <Loading />}
      {sh.error && !sh.data && <ErrorNote message={sh.error} onRetry={sh.refresh} className="mx-5 mb-5" />}
      {sh.data && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-[13px] tabular-nums">
            <thead>
              <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                <th className="py-2 pl-5 pr-3 font-medium">Strategy</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 text-right font-medium">Hypothetical trades</th>
                <th className="py-2 pr-3 text-right font-medium">Wins</th>
                <th className="py-2 pr-3 text-right font-medium">Win rate</th>
                <th className="py-2 pr-3 font-medium">Last trade</th>
                <th className="py-2 pr-5 text-right font-medium">Hypothetical net</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const last = s.trades[0];
                return (
                  <tr key={s.id} className="border-b border-line align-top">
                    <td className="py-2 pl-5 pr-3 font-medium text-ink">{s.name}</td>
                    <td className="py-2 pr-3">
                      <Badge tone={STATE_TONE[s.status.state]}>{s.status.label}</Badge>
                      <div className="mt-0.5 max-w-[260px] text-xs text-ink-3">{s.status.text}</div>
                    </td>
                    <td className="py-2 pr-3 text-right">{s.book?.trades ?? 0}</td>
                    <td className="py-2 pr-3 text-right">{s.book?.wins ?? 0}</td>
                    <td className="py-2 pr-3 text-right">{s.book?.win_rate != null ? `${num(s.book.win_rate, 0)}%` : "—"}</td>
                    <td className="py-2 pr-3 text-xs text-ink-2">{last ? `${dayText(last.day)} · ${last.exit_reason}` : "—"}</td>
                    <td className={cx("py-2 pr-5 text-right font-medium", tone(s.book ? s.book.net : null))}>{s.book ? rupees(s.book.net) : "—"}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-4 text-sm text-ink-3">
                    No strategy is in shadow mode yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="px-5 py-3 text-xs text-ink-3">
            {sh.data.note} {sh.data.warning}
          </p>
        </div>
      )}
    </Card>
  );
}

export default function OptionsTrial() {
  const { toast, confirm } = useFeedback();
  const ov = useApi(() => optTrial.overview(), []);
  useEvery(ov.refresh, 10_000);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const view: "live" | "history" = params.get("tab") === "history" ? "history" : "live";
  const setView = (v: "live" | "history") => setParams(v === "history" ? { tab: "history" } : {}, { replace: true });
  const d = ov.data;

  const flip = async (s: OptStrategy, on: boolean) => {
    if (on) {
      const ok = await confirm({
        title: `Switch on ${s.name}?`,
        body: (
          <>
            Its own paper book of {rupees(d?.capital)} starts trading its rules in market hours, one lot a leg, on live quotes. Paper only: no order is ever sent.
            {s.verified === "experimental" && " This one is Experimental: the trial's own rules, not a published strategy."}
            {s.kind === "sell" && " It sells options: large losses are possible on a big move (paper)."}
          </>
        ),
        confirmLabel: "Switch on",
      });
      if (!ok) return;
    }
    setBusy(s.id);
    try {
      const r = await optTrial.switch(s.id, on);
      toast(r.why || (on ? `${s.name} is on: it trades its rules from the next market look.` : `${s.name} is off: no new entries; an open position still leaves on its own rules.`), "ok");
      ov.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const setMode = async (s: OptStrategy, mode: OptMode) => {
    if (mode === s.mode) return;
    if (mode !== "off") {
      const ok = await confirm({
        title: mode === "paper" ? `Paper trade ${s.name}?` : `Put ${s.name} in shadow mode?`,
        body:
          mode === "paper" ? (
            <>
              Its own paper book of {rupees(d?.capital)} starts trading its rules in market hours, one lot a leg, on live quotes. Paper only: no order is ever sent.
              {s.verified === "experimental" && " This one is Experimental: the trial's own rules, not a published strategy."}
              {s.kind === "sell" && " It sells options: large losses are possible on a big move (paper)."}
              {s.mode === "shadow" && " Its shadow mode stops first."}
            </>
          ) : (
            <>
              Its rules are evaluated on the live quotes, with the same simulated fills and charges, in a separate shadow book. The outcomes are <b>hypothetical</b>: no paper
              trade is made and they never count in its paper book or any P&amp;L.
              {s.mode === "paper" && " Its paper trading stops first (an open position still leaves on its own rules)."}
            </>
          ),
        confirmLabel: mode === "paper" ? "Start paper trading" : "Start shadow mode",
      });
      if (!ok) return;
    }
    setBusy(s.id);
    try {
      const r = await optTrial.setMode(s.id, mode);
      toast(
        r.mode === "paper"
          ? `${s.name} is paper trading from the next market look.`
          : r.mode === "shadow"
            ? `${s.name} is in shadow mode: hypothetical outcomes only, kept apart from its paper book.`
            : `${s.name} is off: no new entries; an open position still leaves on its own rules.`,
        "ok",
      );
      ov.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const all = async (on: boolean) => {
    if (!d) return;
    const ok = await confirm({
      title: on ? `Switch on all ${d.strategies.length} configurations?` : "Switch every configuration off?",
      body: on
        ? `Each gets its own ${rupees(d.capital)} paper book and trades its rules in market hours, one lot a leg. Seven of them are Experimental. Paper only: no order is ever sent.`
        : "No new entries anywhere; open positions still leave on their own rules.",
      confirmLabel: on ? "Switch all on" : "Switch all off",
      danger: !on,
    });
    if (!ok) return;
    setBusy("all");
    try {
      await optTrial.switchAll(on);
      toast(on ? "All sixteen are on." : "All sixteen are off.", "ok");
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
      ov.refresh();
    }
  };

  const reset = async (s: OptStrategy) => {
    const ok = await confirm({
      title: `Start ${s.name} in a new book?`,
      body: `Its book so far is archived with every trade (kept, listed under the book) and a new ${rupees(d?.capital)} book starts. Not possible while it holds a position.`,
      confirmLabel: "Archive and start a new book",
    });
    if (!ok) return;
    setBusy(s.id);
    try {
      await optTrial.reset(s.id);
      toast(`${s.name}'s book is archived; a new book has started.`, "ok");
      ov.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const st = d?.status;
  const allOn = d ? d.on === d.strategies.length : false;
  const hasModes = !!d && d.strategies.some((s) => s.mode !== undefined);
  const shadowOn = !!d && d.strategies.some((s) => s.mode === "shadow");

  return (
    <div>
      <PageHeader
        title="NIFTY options trial"
        subtitle="Fifteen NIFTY options strategies (sixteen configurations), each in its own paper book, one lot a leg, traded live on the market's quotes."
        right={
          d && (
            <div className="flex flex-wrap items-center gap-2">
              {!allOn && (
                <Button onClick={() => all(true)} busy={busy === "all"} disabled={!!busy}>
                  Switch all on
                </Button>
              )}
              {d.on > 0 && (
                <Button onClick={() => all(false)} busy={busy === "all"} disabled={!!busy}>
                  Switch all off
                </Button>
              )}
            </div>
          )
        }
      />
      {ov.loading && !d && <Loading />}
      {ov.error && !d && <ErrorNote message={ov.error} onRetry={ov.refresh} />}
      {d && (
        <div className="mb-4">
          <Tabs<"live" | "history">
            value={view}
            onChange={setView}
            tabs={[
              { value: "live", label: "Live" },
              { value: "history", label: "History" },
            ]}
          />
        </div>
      )}
      {d && view === "history" && <History d={d} />}
      {d && st && view === "live" && (
        <div className="space-y-5">
          <LiveTrades d={d} onChanged={ov.refresh} />
          <Notice tone="accent" icon={<FlaskConical className="size-4" />}>
            <b>Paper only: no order is ever sent</b>, and the auto trader never trades these books. Each switched-on configuration has its own {rupees(d.capital)} book and
            trades its own rules on NIFTY's front-month futures, in market hours: the option bought or sold at the order book's live bid and offer (an entry the 5 levels
            cannot fill is not made, a quote over 30 s old is never traded), {d.lots_per_leg} lot a leg with the lot size from the contract list, brokerage and every
            statutory charge counted,{" "}
            {"margin" in st ? (
              <>
                the margin checked against the book from <b>Upstox's margin calculator</b> for a trade with a sold leg (all its legs together; the trial's estimate when
                Upstox does not answer), a bought option its premium.
              </>
            ) : (
              <>
                an <b>estimated</b> margin (not Upstox's figure) checked against the book.
              </>
            )}{" "}
            A structure's legs go one by one, hedges first; if one
            cannot fill, the filled ones are closed at once. An exit is always at the book's next executable price: with no bid or offer it waits (never a made-up price), and
            a stop crossed while prices were not read is caught on the 1-minute bars. All start switched off.{" "}
            {d.running ? (
              <>
                {st.calendar?.text || "The exchange's calendar is read at the first market look."}
                {st.future && ` · ${st.future}${st.fut_age_s != null ? `, last trade ${num(st.fut_age_s, 0)} s ago` : ""}`}
                {st.note && ` · ${st.note}`}
              </>
            ) : (
              <b>This server is not running the trial (its scheduler is off): switches are kept, nothing trades here.</b>
            )}
          </Notice>
          <Notice tone="warn" icon={<TriangleAlert className="size-4" />}>
            {d.warning} Partially verified: published rules with items their source does not show (SOURCE VERIFICATION PENDING). Experimental: no published rules were found;
            the trial's own rules.
          </Notice>

          <Card pad={false}>
            <div className="px-5 pt-5">
              <CardHeader title="Side by side" subtitle="Every book since it started (net of every charge, open positions at what closing them would get). Open a row for its rules, position, trades and days." />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1020px] text-[13px] tabular-nums">
                <thead>
                  <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                    <th className="py-2 pl-5 pr-2 font-medium">{hasModes ? "Mode" : "On"}</th>
                    <th className="py-2 pr-3 font-medium">Strategy</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 text-right font-medium">Lots</th>
                    <th className="py-2 pr-3 text-right font-medium">Trades</th>
                    <th className="py-2 pr-3 text-right font-medium">Wins</th>
                    <th className="py-2 pr-3 text-right font-medium">Losses</th>
                    <th className="py-2 pr-3 text-right font-medium">Win rate</th>
                    <th className="py-2 pr-5 text-right font-medium">Net P&amp;L</th>
                  </tr>
                </thead>
                <tbody>
                  {d.strategies.map((s) => {
                    const c = d.comparison.find((x) => x.id === s.id) as OptCompare;
                    const isOpen = open === s.id;
                    return (
                      <Fragment key={s.id}>
                        <tr className={cx("border-b border-line align-top", isOpen && "bg-surface-2/60")}>
                          <td className="py-2 pl-5 pr-2">
                            {s.mode !== undefined ? (
                              <Segmented<OptMode>
                                size="sm"
                                label={`${s.name}'s mode`}
                                value={s.mode}
                                onChange={(m) => !busy && setMode(s, m)}
                                options={[
                                  { value: "off", label: "Off", title: "Nothing evaluated, nothing traded" },
                                  { value: "shadow", label: "Shadow", title: "Signals evaluated, hypothetical outcomes recorded apart; no paper trade" },
                                  { value: "paper", label: "Paper", title: "Live-market paper trades in its own book" },
                                ]}
                              />
                            ) : (
                              <Switch on={s.on} onChange={(v) => flip(s, v)} disabled={!!busy} label={s.on ? `Switch ${s.name} off` : `Switch ${s.name} on`} />
                            )}
                          </td>
                          <td className="py-2 pr-3">
                            <button type="button" onClick={() => setOpen(isOpen ? null : s.id)} className="flex items-center gap-1.5 text-left font-medium text-ink hover:text-accent">
                              {isOpen ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
                              {s.name}
                            </button>
                            <div className="ml-6 mt-0.5 flex flex-wrap gap-1.5">
                              <Badge>{s.category}</Badge>
                              <Classification s={s} />
                              {s.book && <span className="text-xs text-ink-3">since {dayText(s.book.started_day)}</span>}
                            </div>
                          </td>
                          <td className="py-2 pr-3">
                            {s.mode === "shadow" && !s.position ? (
                              <>
                                <Badge tone="warn">Shadow</Badge>
                                <div className="mt-0.5 max-w-[260px] text-xs text-ink-3">no paper trades; its rules run in shadow mode (hypothetical, below)</div>
                              </>
                            ) : (
                              <>
                                <Badge tone={STATE_TONE[s.status.state]}>{s.status.label}</Badge>
                                <div className="mt-0.5 max-w-[260px] text-xs text-ink-3">{s.status.text}</div>
                              </>
                            )}
                          </td>
                          <td className="py-2 pr-3 text-right">{c.lots}</td>
                          <td className="py-2 pr-3 text-right">{c.trades}</td>
                          <td className="py-2 pr-3 text-right">{c.wins}</td>
                          <td className="py-2 pr-3 text-right">{c.losses}</td>
                          <td className="py-2 pr-3 text-right">{c.win_rate != null ? `${num(c.win_rate, 0)}%` : "—"}</td>
                          <td className={cx("py-2 pr-5 text-right font-medium", tone(s.book ? c.net : null))}>{s.book ? rupees(c.net) : "—"}</td>
                        </tr>
                        {isOpen && (
                          <tr className="border-b border-line bg-surface-2/60">
                            <td colSpan={9} className="px-5 pb-5 pt-1">
                              <Detail s={s} onReset={() => reset(s)} busy={busy === s.id} capital={d.capital} />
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
              Lots: lots a leg (a spread or a straddle trades one lot on each of its legs). Net P&amp;L: realised plus open, after brokerage and statutory charges. A book is
              never reset by itself: a reset or a change of rules archives it (kept).
            </p>
          </Card>
          {shadowOn && <ShadowBooks />}
          <DailySummary />
          <IntelLink />
        </div>
      )}
    </div>
  );
}

// --- live trades, as a broker's positions screen: one line a contract (entry, LTP, target, SL, P&L) -----------------

type PosLine = {
  key: string; sid: string; tradeId: string; strategy: string; hover: string; net: number | null; first: boolean; span: number; open: boolean;
  timeExit: string | null; asked: boolean; manual: boolean; margin: number | null;
  symbol: string; side: "buy" | "sell"; qty: number; entry: number; exit: number | null; ltp: number | null; pnl: number | null; pending: string | null;
  target: string; sl: string;
};

const lineGross = (side: "buy" | "sell", qty: number, entry: number, px: number | null | undefined) =>
  px == null ? null : (side === "buy" ? px - entry : entry - px) * qty;

const hoverOf = (t: OptDayTrade | undefined, why: string) =>
  t
    ? [t.why, `entered ${t.entry_time}${t.exit_time ? ` · out ${t.exit_time}` : ""}`, t.plan && `plan: ${t.plan}`, t.exit_reason && `exit: ${t.exit_reason}`,
        t.incomplete && `entry not completed: ${t.incomplete}`]
        .filter(Boolean)
        .join("\n")
    : why;

// The trade's own stop / target (not a leg's), short: "Fut 25,399.15", "−₹2,381", "premium −40%", "trailing 1R (…)".
const short = (txt?: string | null) =>
  (txt || "")
    .split("; ")
    .filter((p) => p && !p.startsWith("leg stops"))
    .map((p) =>
      p
        .replace(/^NIFTY futures /, "Fut ")
        .replace(/^Rs ([\d,]+) lost$/, "−₹$1")
        .replace(/^Rs ([\d,]+) gained$/, "+₹$1")
        .replace(/^premium -/, "premium −"),
    )
    .join(" · ");

const tradeStop = (p: Pick<OptPosition, "under_stop" | "stop_rs">, t?: OptDayTrade) =>
  t ? short(t.stop_loss) : [p.under_stop != null && `Fut ${num(p.under_stop, 2)}`, p.stop_rs != null && `−${rupees(p.stop_rs)}`].filter(Boolean).join(" · ");
const tradeTarget = (p: Pick<OptPosition, "under_target" | "target_rs">, t?: OptDayTrade) =>
  t ? short(t.target) : [p.under_target != null && `Fut ${num(p.under_target, 2)}`, p.target_rs != null && `+${rupees(p.target_rs)}`].filter(Boolean).join(" · ");

const timeExitOf = (p: OptPosition) => {
  if (!p.max_hold_min) return p.exit_time;
  const by = time(p.opened_at + p.max_hold_min * 60).slice(0, 5);
  return by < p.exit_time ? by : p.exit_time;
};

/** A strategy's paper book now: its capital and what its closed trades booked (net); a book not started yet, the capital. */
const bookCapital = (s: OptStrategy, capital: number) => (s.book ? s.book.capital + s.book.realized : capital);
const pctOf = (x: number, of: number) => (of > 0 ? `${num((100 * x) / of, x > 0 && (100 * x) / of < 1 ? 2 : 1)}%` : "—");

function LiveTrades({ d, onChanged }: { d: OptOverview; onChanged: () => void }) {
  const { toast, confirm } = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  const [sel, setSel] = useState<{ sid: string; id: string } | null>(null);
  const [byStrategy, setByStrategy] = useState(false);
  const r = useApi(() => optTrial.daily(), []);
  useEvery(r.refresh, 10_000);
  const x = r.data;
  const st = d.status;
  const dayRows = x?.strategies ?? [];
  const tradeOf = (sid: string, id: string): OptDayTrade | undefined => dayRows.find((r0) => r0.id === sid)?.trades.find((t) => t.id === id);

  const lines: PosLine[] = [];
  const open = d.strategies.filter((s) => s.position);
  for (const s of open) {
    const p = s.position as OptPosition;
    const t = tradeOf(s.id, p.id);
    const tStop = tradeStop(p, t);
    const tTarget = tradeTarget(p, t);
    p.legs.forEach((l, i) =>
      lines.push({
        key: `${p.id}:${i}`, sid: s.id, tradeId: p.id, strategy: s.short || s.name, hover: hoverOf(t, p.why), net: p.pnl, first: i === 0, span: p.legs.length, open: true,
        timeExit: timeExitOf(p), asked: !!p.manual_exit, manual: false, margin: p.margin ?? null,
        symbol: l.symbol, side: l.side, qty: l.exit != null ? 0 : l.qty, entry: l.entry, exit: l.exit ?? null, ltp: l.ltp ?? null,
        pnl: lineGross(l.side, l.qty, l.entry, l.exit ?? l.ltp), pending: l.exit == null ? l.closing ?? null : null,
        sl: l.stop != null ? num(l.stop, 2) : i === 0 ? tStop || "—" : "",
        target: i === 0 ? tTarget || "No target" : "",
      }),
    );
  }
  const closed = dayRows
    .flatMap((row) => row.trades.filter((t) => !t.open).map((t) => ({ row, t })))
    .sort((a, b) => (b.t.exit_at ?? 0) - (a.t.exit_at ?? 0));
  for (const { row, t } of closed) {
    const tStop = short(t.stop_loss);
    const tTarget = short(t.target);
    t.legs.forEach((l, i) =>
      lines.push({
        key: `${t.id}:${i}`, sid: row.id, tradeId: t.id, strategy: row.short || row.name, hover: hoverOf(t, t.why || ""), net: t.net, first: i === 0, span: t.legs.length,
        open: false, timeExit: null, asked: false, manual: !!t.manual, margin: t.margin ?? null,
        symbol: l.symbol, side: l.side, qty: 0, entry: l.entry, exit: l.exit ?? null, ltp: null, pnl: lineGross(l.side, l.qty, l.entry, l.exit), pending: null,
        sl: l.stop != null ? num(l.stop, 2) : i === 0 ? tStop || "—" : "",
        target: i === 0 ? tTarget || "No target" : "",
      }),
    );
  }

  const exitNow = async (sid: string, name: string) => {
    const ok = await confirm({
      title: `Exit ${name} now?`,
      body: (
        <>
          Paper only: no order is sent. Every open leg of this trade closes at the next look (within about 5 s) at its live bid / offer; a leg with no bid / offer waits
          until it has one. The trade is marked <b>Manual exit</b>, so it does not count as the strategy's own exit. The strategy stays switched on (switch it off below to
          stop new entries).
        </>
      ),
      confirmLabel: "Exit now",
      danger: true,
    });
    if (!ok) return;
    setBusy(sid);
    try {
      await optTrial.exit(sid);
      toast(`${name}: exit asked. It closes at the next look at the live bid / offer.`, "ok");
      onChanged();
      r.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const openPnl = open.reduce((n, s) => n + ((s.position as OptPosition).pnl ?? 0), 0);
  const booked = x?.total.net ?? 0;
  const openToday = open.filter((s) => (s.position as OptPosition).day === x?.day).length;
  const charges = (x?.total.charges ?? 0) + open.reduce((n, s) => n + (s.position as OptPosition).legs.reduce((m, l) => m + (l.charges || 0), 0), 0);
  const margin = open.reduce((n, s) => n + ((s.position as OptPosition).margin || 0), 0);
  // capital: each strategy's own paper book; what is free = its capital and what it booked, less what its open trade blocks
  const given = d.capital * d.strategies.length;
  const bases = new Set(open.map((s) => (s.position as OptPosition).margin_basis || "estimated"));
  const marginNote = !open.length ? "" : bases.has("estimated") ? (bases.size > 1 ? "partly estimated" : "estimated") : bases.has("upstox") ? "Upstox's margin" : "premiums";
  const freeNow = d.strategies.reduce((n, s) => n + bookCapital(s, d.capital) - (s.position?.margin || 0), 0);
  const books = d.strategies.filter((s) => s.book);
  const sinceStart = d.comparison.filter((c) => books.some((s) => s.id === c.id)).reduce((n, c) => n + (c.net || 0), 0);
  const grossLines = lines.reduce((n, l) => n + (l.pnl ?? 0), 0);
  const barsOld = st.bars_age_s != null && st.bars_age_s > 150;
  const istMin = Math.floor(((d.as_of + 19800) % 86400) / 60); // minutes since midnight, IST
  const inSession = !!st.calendar?.open && st.calendar.from != null && st.calendar.to != null && istMin >= st.calendar.from && istMin <= st.calendar.to;
  const futOld = d.running && inSession && (st.fut_age_s == null || st.fut_age_s > 30);
  const th = "py-2 pr-4 font-medium";
  const trades = open.length + closed.length;
  const groups: PosLine[][] = [];
  for (const l of lines) {
    if (l.first || !groups.length) groups.push([l]);
    else groups[groups.length - 1].push(l);
  }
  const selRow = sel ? dayRows.find((r0) => r0.id === sel.sid) : undefined;

  return (
    <Card pad={false}>
      <div className="px-5 pt-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold text-ink">Live paper trades</h2>
          {d.running ? <Badge tone="up">Running</Badge> : <Badge tone="warn">Not running here</Badge>}
          <Badge>Paper only</Badge>
          <Badge tone={barsOld ? "warn" : "up"}>{barsOld ? "1-min bars delayed" : "Live prices"}</Badge>
          <span className="text-xs text-ink-3">updated {time(d.as_of)} IST</span>
        </div>
        {st.last_error && (barsOld || futOld) && (
          <Notice tone="down" className="mt-3">
            Market data problem: {st.last_error}
          </Notice>
        )}
        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
          <Stat label="Capital given" value={rupees(given)} sub={`${d.strategies.length} strategies × ${rupees(d.capital)} each`} />
          <Stat
            label="In use now"
            value={rupees(margin)}
            sub={`${pctOf(margin, given)} · ${open.length} open trade${open.length === 1 ? "" : "s"}${marginNote ? ` · ${marginNote}` : ""}`}
            title="What the open trades block: Upstox's margin calculator for a trade with a sold leg (all its legs together), the premium for a bought option, the trial's estimate when Upstox's figure was not read."
          />
          <Stat label="Free now" value={rupees(freeNow)} sub="capital + profit / loss booked − in use" />
          <Stat label="Since start (net)" value={<span className={tone(sinceStart)}>{rupees(sinceStart)}</span>} sub={`${books.length} books, after every charge`} />
        </div>
        <button
          type="button"
          onClick={() => setByStrategy(!byStrategy)}
          className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
          aria-expanded={byStrategy}
        >
          {byStrategy ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          Capital by strategy ({d.strategies.length})
        </button>
        {byStrategy && <CapitalByStrategy d={d} onOpen={(sid, id) => setSel({ sid, id })} />}
        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
          <Stat
            label="Today (net)"
            value={x ? <span className={tone(booked + openPnl)}>{rupees(booked + openPnl)}</span> : "…"}
            sub={x ? `booked ${rupees(booked)} · open ${rupees(openPnl)}` : `open ${rupees(openPnl)} · today's closed trades loading`}
          />
          <Stat label="Trades today" value={x ? x.total.count + openToday : "…"} sub={x ? `${open.length} open · ${x.total.count} closed` : `${open.length} open`} />
          <Stat label="Won / lost" value={x ? `${x.total.wins} / ${x.total.losses}` : "…"} sub={x?.total.win_rate != null ? `win rate ${num(x.total.win_rate, 0)}%` : undefined} />
          <Stat label="Charges today" value={x ? rupees(charges) : "…"} />
        </div>
        <p
          className={cx("mt-3 text-xs", barsOld ? "text-warn" : "text-ink-3")}
          title="A signal on a candle close waits while the 1-minute bars are over 150 s old (never taken on an old bar); open positions' stops are still watched on the live bid and offer."
        >
          Futures last trade {st.fut_age_s != null ? `${num(Math.max(0, st.fut_age_s), 0)} s ago` : "—"} · 1-min bars {st.bars_age_s != null ? `${num(st.bars_age_s, 0)} s old` : "—"}
          {barsOld && " (bar signals wait)"}
          {st.margin && (
            <span className={st.margin.source === "upstox" ? "" : "text-warn"} title={st.margin.why || undefined}>
              {" "}
              · margin {st.margin.source === "upstox" ? `from Upstox (${time(st.margin.at)})` : `estimated at ${time(st.margin.at)}: Upstox's figure was not read`}
            </span>
          )}
        </p>
      </div>

      <div className="mt-3 px-5 pb-2">
        <h3 className="text-sm font-semibold text-ink">
          Positions{" "}
          <span className="font-normal text-ink-3">
            {x
              ? `(${trades} trades: ${open.length} open · ${closed.length} closed today · ${lines.length} contract lines, a spread or fly being one trade of several legs)`
              : `(${open.length} open; today's closed trades are loading)`}
          </span>
        </h3>
      </div>
      {lines.length === 0 ? (
        <p className="px-5 pb-4 text-sm text-ink-3">{d.on ? "No trade yet today: each switched-on strategy waits for its own signal." : "Every strategy is switched off."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-[13px] tabular-nums">
            <thead>
              <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                <th className={cx(th, "pl-5")}>Strategy</th>
                <th className={th}>Instrument</th>
                <th className={cx(th, "text-right")}>Qty</th>
                <th className={cx(th, "text-right")} title="The price it was bought or sold at">Entry</th>
                <th className={cx(th, "text-right")} title="Last traded price now; for a closed line, the price it was closed at">LTP / exit</th>
                <th className={th} title="Fut = NIFTY futures price; +₹ = the trade's gain">Target</th>
                <th className={th} title="A leg's own stop (its premium), or the trade's: Fut = NIFTY futures price, −₹ = the trade's loss">SL</th>
                <th className={cx(th, "pr-5 text-right")}>P&amp;L</th>
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody
                key={g[0].key}
                className="cursor-pointer border-t border-line hover:bg-surface-2/50"
                onClick={() => setSel({ sid: g[0].sid, id: g[0].tradeId })}
                title="Open this trade's details"
              >
              {g.map((l) => {
                const done = l.qty === 0;
                return (
                  <tr key={l.key} className={cx("align-top", done && "text-ink-3")}>
                    {l.first && (
                      <td rowSpan={l.span} className="py-2 pl-5 pr-4" title={l.hover}>
                        <button
                          type="button"
                          className="text-left font-medium text-ink hover:text-accent hover:underline"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSel({ sid: l.sid, id: l.tradeId });
                          }}
                        >
                          {l.strategy}
                        </button>
                        <div className="text-xs text-ink-3">{l.span > 1 ? `1 trade · ${l.span} legs` : "1 trade · 1 leg"}</div>
                        <div className={cx("text-xs", tone(l.net))}>{l.net != null ? `${rs2(l.net)} net` : "—"}</div>
                        <div className="whitespace-nowrap text-xs text-ink-2" title="What this trade blocks of its strategy's capital: Upstox's margin, its premium, or the trial's estimate (click for how)">
                          capital used {l.margin != null ? rupees(l.margin) : "—"}
                        </div>
                        {l.open && l.timeExit && <div className="text-xs text-ink-3">time exit {l.timeExit}</div>}
                        {l.manual && <Badge tone="warn">Manual exit</Badge>}
                        {l.open && l.asked && <Badge tone="warn">Exit asked</Badge>}
                        {l.open && !l.asked && d.can_exit && (
                          <Button
                            size="sm"
                            variant="danger"
                            className="mt-1.5"
                            busy={busy === l.sid}
                            disabled={!!busy}
                            onClick={(e) => {
                              e.stopPropagation();
                              exitNow(l.sid, l.strategy);
                            }}
                          >
                            Exit
                          </Button>
                        )}
                      </td>
                    )}
                    <td className="py-2 pr-4">
                      <span className={cx("mr-1.5 inline-block w-4 text-center text-[11px] font-semibold", l.side === "buy" ? "text-accent" : "text-down")}>{l.side === "buy" ? "B" : "S"}</span>
                      <span className={done ? "" : "text-ink"}>{l.symbol}</span>
                      {l.pending && (
                        <Badge tone="warn" className="ml-2" title={`${l.pending}: waits for a bid / offer; tried again at every look`}>
                          Exit pending
                        </Badge>
                      )}
                    </td>
                    <td className={cx("py-2 pr-4 text-right", !done && (l.side === "buy" ? "text-accent" : "text-down"))}>{done ? 0 : l.side === "buy" ? l.qty : -l.qty}</td>
                    <td className="py-2 pr-4 text-right">{num(l.entry, 2)}</td>
                    <td className="py-2 pr-4 text-right">{done && l.exit != null ? <span title="closed at">{num(l.exit, 2)} (exit)</span> : l.ltp != null ? num(l.ltp, 2) : "—"}</td>
                    <td className="max-w-[160px] py-2 pr-4 text-xs">{l.target}</td>
                    <td className="max-w-[180px] py-2 pr-4 text-xs">{l.sl}</td>
                    <td className={cx("whitespace-nowrap py-2 pr-5 text-right font-medium", tone(l.pnl))}>{l.pnl != null ? rs2(l.pnl) : "—"}</td>
                  </tr>
                );
              })}
              </tbody>
            ))}
            <tbody>
              <tr className="border-t-2 border-line font-medium">
                <td className="py-2 pl-5 pr-4" colSpan={7}>
                  Total{" "}
                  {x && (
                    <span className="font-normal text-ink-3">
                      (after charges: <span className={tone(booked + openPnl)}>{rs2(booked + openPnl)}</span>)
                    </span>
                  )}
                </td>
                <td className={cx("whitespace-nowrap py-2 pr-5 text-right", tone(grossLines))}>{rs2(grossLines)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <p className="px-5 py-3 text-xs text-ink-3">
        P&amp;L per line at LTP, before charges (as a broker shows it). Target / SL: Fut = the NIFTY futures price, ₹ = the whole trade's gain or loss, a plain number =
        that leg's own premium stop. Every trade also closes at its time exit. Capital used: what the trade blocks of its strategy's capital (Upstox's margin for a
        trade with a sold leg, else its premium; the trial's estimate when Upstox's figure was not read). Click a trade for its full details.
        {!d.can_exit && " The Exit button comes with the next backend update."}
      </p>
      {sel && (
        <TradeDetails
          sid={sel.sid}
          id={sel.id}
          d={d}
          dayTrade={selRow?.trades.find((t) => t.id === sel.id)}
          onClose={() => setSel(null)}
          onExit={exitNow}
          busy={busy === sel.sid}
        />
      )}
    </Card>
  );
}

/** Every strategy's own paper capital: given, booked so far, blocked by its open trade, free. */
function CapitalByStrategy({ d, onOpen }: { d: OptOverview; onOpen: (sid: string, id: string) => void }) {
  const rows = d.strategies
    .map((s, i) => ({ s, i, book: bookCapital(s, d.capital), used: s.position?.margin || 0 }))
    .sort((a, b) => b.used - a.used || a.i - b.i);
  const th = "py-1.5 pr-4 font-medium";
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((n, r) => n + f(r), 0);
  return (
    <div className="mt-2 overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[720px] text-[13px] tabular-nums">
        <thead>
          <tr className="border-b border-line bg-surface-2 text-left text-ink-3">
            <th className={cx(th, "pl-3")}>Strategy</th>
            <th className={cx(th, "text-right")}>Capital given</th>
            <th className={cx(th, "text-right")} title="Its closed trades, after every charge">Booked so far</th>
            <th className={cx(th, "text-right")} title="What its open trade blocks (estimated margin)">In use now</th>
            <th className={cx(th, "pr-3 text-right")}>Free now</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ s, book, used }) => {
            const p = s.position;
            return (
              <tr
                key={s.id}
                className={cx("border-b border-line last:border-b-0", p && "cursor-pointer hover:bg-surface-2/60")}
                onClick={p ? () => onOpen(s.id, p.id) : undefined}
                title={p ? "Open this trade's details" : undefined}
              >
                <td className="py-1.5 pl-3 pr-4">
                  <span className={p ? "font-medium text-ink" : "text-ink-2"}>{s.short || s.name}</span>
                  {p && <span className="ml-2 text-xs text-ink-3">1 trade open</span>}
                </td>
                <td className="py-1.5 pr-4 text-right">{rupees(d.capital)}</td>
                <td className={cx("py-1.5 pr-4 text-right", tone(s.book ? s.book.realized : null))}>{s.book ? rupees(s.book.realized) : "—"}</td>
                <td className="py-1.5 pr-4 text-right">{used ? `${rupees(used)} (${pctOf(used, book)})` : "—"}</td>
                <td className="py-1.5 pr-3 text-right">{rupees(book - used)}</td>
              </tr>
            );
          })}
          <tr className="border-t-2 border-line font-medium">
            <td className="py-1.5 pl-3 pr-4">Total</td>
            <td className="py-1.5 pr-4 text-right">{rupees(d.capital * rows.length)}</td>
            <td className={cx("py-1.5 pr-4 text-right", tone(sum((r) => (r.s.book ? r.s.book.realized : 0))))}>{rupees(sum((r) => (r.s.book ? r.s.book.realized : 0)))}</td>
            <td className="py-1.5 pr-4 text-right">{rupees(sum((r) => r.used))}</td>
            <td className="py-1.5 pr-3 text-right">{rupees(sum((r) => r.book - r.used))}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// --- one trade in full (a side panel): capital used, prices, target / SL, legs, charges, what happened -----------------

type ViewLeg = {
  symbol: string; type: "CE" | "PE"; strike: number | null; side: "buy" | "sell"; qty: number; entry: number; entryAt: number | null; bid: number | null; ask: number | null; ltp: number | null;
  exit: number | null; exitAt: number | null; exitReason: string | null; stop: number | null; charges: number; pending: string | null;
};

type TradeView = {
  open: boolean; openedAt: number; closedAt: number | null; why: string; plan: string | null; expiry: string | null; lot: string;
  underEntry: number | null; target: string; sl: string; timeExit: string | null; margin: number | null; marginHow: string; legs: ViewLeg[];
  gross: number | null; charges: number; brokerage: number | null; net: number | null; exitReason: string | null; manual: boolean; asked: boolean;
  incomplete: string | null; basis: OptMarginBasis | "estimated"; upstox: OptUpstoxMargin | null;
};

const legType = (symbol: string, type?: string): "CE" | "PE" => (type === "CE" || type === "PE" ? type : symbol.trim().endsWith("CE") ? "CE" : "PE");
// "NIFTY 29 DEC 26 25500 CE" -> 25500 (a closed trade's daily row keeps the symbol, not the strike)
const strikeOf = (symbol: string) => {
  const parts = symbol.trim().split(/\s+/);
  const k = Number(parts[parts.length - 2]);
  return Number.isFinite(k) ? k : null;
};

// The same reading as the backend's margin_for (opt_trial.py), for a closed trade whose record keeps the figure but not its basis.
const marginHowOf = (legs: { symbol: string; side: "buy" | "sell"; qty: number; type?: string }[]) => {
  if (!legs.some((l) => l.side === "sell")) return "the premium paid";
  const net = (t: string) => legs.filter((l) => legType(l.symbol, l.type) === t).reduce((n, l) => n + (l.side === "buy" ? l.qty : -l.qty), 0);
  return net("CE") >= 0 && net("PE") >= 0 ? "the structure's largest loss at expiry" : "about NSE's margin for an option sold without a hedge";
};

const hhmmOf = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const timeExitAt = (openedAt: number, exitMin?: number | null, maxHold?: number | null) => {
  let m = exitMin || 15 * 60 + 15;
  if (maxHold) m = Math.min(m, Math.floor(((openedAt + maxHold * 60 + 19800) % 86400) / 60));
  return hhmmOf(m);
};

const viewLeg = (l: Partial<OptLeg> & { symbol: string; side: "buy" | "sell"; qty: number; entry: number; charges: number }): ViewLeg => ({
  symbol: l.symbol, type: legType(l.symbol, l.type), strike: l.strike ?? strikeOf(l.symbol), side: l.side, qty: l.qty, entry: l.entry, entryAt: l.entry_at ?? null, bid: l.entry_bid ?? null, ask: l.entry_ask ?? null, ltp: l.ltp ?? null,
  exit: l.exit ?? null, exitAt: l.exit_at ?? null, exitReason: l.exit_reason ?? null, stop: l.stop ?? null, charges: l.charges || 0,
  pending: l.exit == null ? l.closing ?? null : null,
});

const fromPosition = (p: OptPosition, t?: OptDayTrade): TradeView => {
  const legs = p.legs.map(viewLeg);
  return {
    open: true, openedAt: p.opened_at, closedAt: null, why: p.why, plan: p.plan || null, expiry: p.expiry, lot: `${p.lot_size} × ${p.lots} lot a leg`,
    underEntry: p.under_entry, target: tradeTarget(p, t) || "No target", sl: tradeStop(p, t) || "—", timeExit: timeExitOf(p), margin: p.margin,
    marginHow: (p.margin_how || marginHowOf(p.legs)).replace(/^estimated: /, ""), legs,
    gross: legs.reduce((n, l) => n + (lineGross(l.side, l.qty, l.entry, l.exit ?? l.ltp) ?? 0), 0), charges: legs.reduce((n, l) => n + l.charges, 0),
    brokerage: p.legs.reduce((n, l) => n + (l.brokerage || 0), 0), net: p.pnl, exitReason: null, manual: false, asked: !!p.manual_exit, incomplete: p.incomplete ?? null,
    basis: p.margin_basis || "estimated", upstox: p.upstox_margin ?? null,
  };
};

const fromTrade = (x: OptTrade, t?: OptDayTrade): TradeView => ({
  open: false, openedAt: x.opened_at, closedAt: x.closed_at, why: x.why, plan: x.plan || null, expiry: x.expiry, lot: `${x.lot_size} × ${x.lots ?? 1} lot a leg`,
  underEntry: x.under_entry, target: (t ? short(t.target) : tradeTarget(x)) || "No target",
  sl: (t ? short(t.stop_loss) : [tradeStop(x), x.prem_stop_pct ? `premium −${num(100 * x.prem_stop_pct, 0)}%` : ""].filter(Boolean).join(" · ")) || "—",
  timeExit: timeExitAt(x.opened_at, x.exit_min, x.max_hold_min), margin: x.margin, marginHow: (x.margin_how || marginHowOf(x.legs)).replace(/^estimated: /, ""),
  legs: x.legs.map(viewLeg), gross: x.gross, charges: x.charges, brokerage: x.brokerage ?? null, net: x.net, exitReason: x.exit_reason,
  manual: !!(x.manual || t?.manual), asked: false, incomplete: x.incomplete ?? null, basis: x.margin_basis || "estimated", upstox: x.upstox_margin ?? null,
});

const fromDayTrade = (t: OptDayTrade): TradeView => ({
  open: t.open, openedAt: t.entry_at, closedAt: t.exit_at, why: t.why || "", plan: t.plan, expiry: t.expiry, lot: "—", underEntry: t.under_entry,
  target: short(t.target) || "No target", sl: short(t.stop_loss) || "—", timeExit: t.time_exit ?? null, margin: t.margin,
  marginHow: (t.margin_how || marginHowOf(t.legs)).replace(/^estimated: /, ""), legs: t.legs.map(viewLeg), gross: t.gross, charges: t.charges ?? 0,
  brokerage: t.brokerage, net: t.net, exitReason: t.exit_reason, manual: !!t.manual, asked: false, incomplete: t.incomplete,
  basis: (t.margin_basis as OptMarginBasis) || "estimated", upstox: t.upstox_margin ?? null,
});

// --- how much a trade uses: each leg's premium, the sold legs' margin without a hedge, what the hedge saves -----------

const MARGIN_PCT = 0.09; // the backend's own estimate (opt_trial.py MARGIN_PCT): NSE's margin for a NIFTY option sold without a hedge, about

type Amounts = {
  paid: number; received: number;
  /** Each sold leg's margin if it were sold alone (estimated), by leg index. */
  alone: Record<number, number>;
  /** The sold legs' margin with no bought leg against them (estimated; a straddle's second side at its premium). */
  unhedged: number | null;
  /** The largest loss at expiry and where NIFTY would be (only when no sold leg is left unhedged). */
  loss: { value: number; where: string } | null;
};

function amountsOf(v: TradeView): Amounts {
  const legs = v.legs;
  const paid = legs.filter((l) => l.side === "buy").reduce((n, l) => n + l.entry * l.qty, 0);
  const received = legs.filter((l) => l.side === "sell").reduce((n, l) => n + l.entry * l.qty, 0);
  const fut = v.underEntry;
  const alone: Record<number, number> = {};
  let unhedged: number | null = null;
  if (fut && received > 0) {
    const qty = { CE: 0, PE: 0 };
    const prem = { CE: 0, PE: 0 };
    legs.forEach((l, i) => {
      if (l.side !== "sell") return;
      alone[i] = MARGIN_PCT * fut * l.qty;
      qty[l.type] += l.qty;
      prem[l.type] += l.entry * l.qty;
    });
    unhedged = MARGIN_PCT * fut * Math.max(qty.CE, qty.PE) + (qty.CE > 0 && qty.PE > 0 ? Math.min(prem.CE, prem.PE) : 0);
  }
  const net = (t: "CE" | "PE") => legs.filter((l) => l.type === t).reduce((n, l) => n + (l.side === "buy" ? l.qty : -l.qty), 0);
  const ks = [...new Set(legs.map((l) => l.strike).filter((k): k is number => k != null))].sort((a, b) => a - b);
  let loss: Amounts["loss"] = null;
  if (ks.length && ks.length === new Set(legs.map((l) => l.strike)).size && net("CE") >= 0 && net("PE") >= 0) {
    const pts = [0, ...ks, ks[ks.length - 1] * 2];
    const pay = (x: number) =>
      legs.reduce((n, l) => n + (l.side === "buy" ? 1 : -1) * l.qty * (Math.max(0, l.type === "CE" ? x - (l.strike as number) : (l.strike as number) - x) - l.entry), 0);
    const vals = pts.map(pay);
    const worst = Math.min(...vals);
    if (worst < 0) {
      const at = vals.map((x) => x <= worst + 1);
      const ranges: string[] = [];
      for (let i = 0; i < pts.length; i++) {
        if (!at[i] || (i > 0 && at[i - 1])) continue;
        let j = i;
        while (j + 1 < pts.length && at[j + 1]) j++;
        const k = (x: number) => num(x, 0);
        ranges.push(i === 0 && j === pts.length - 1 ? "anywhere" : i === 0 ? `at or below ${k(pts[j])}` : j === pts.length - 1 ? `at or above ${k(pts[i])}` : i === j ? `at ${k(pts[i])}` : `between ${k(pts[i])} and ${k(pts[j])}`);
      }
      loss = { value: -worst, where: `NIFTY ${ranges.join(" or ")} at expiry` };
    }
  }
  return { paid, received, alone, unhedged, loss };
}

function CapitalUsed({ v, capital, book }: { v: TradeView; capital: number; book: number }) {
  const a = amountsOf(v);
  const up = v.basis === "upstox" ? v.upstox : null;
  const upLegs = up && up.legs.length === v.legs.length ? up.legs : null;
  const netPrem = a.paid - a.received;
  const both = v.legs.some((l) => l.side === "sell" && l.type === "CE") && v.legs.some((l) => l.side === "sell" && l.type === "PE");
  const hedged = a.paid > 0 && a.received > 0 && a.loss != null && a.unhedged != null && v.margin != null;
  const notRead = v.basis === "estimated" ? v.marginHow.match(/\((Upstox[^]*)\)$/)?.[1] ?? null : null;
  const basis =
    a.received === 0
      ? "the premium paid: the most a bought option can lose"
      : a.loss
        ? `the largest loss at expiry (${a.loss.where})`
        : "about NSE's margin for the sold legs, which have no hedge";
  const aloneCol = !!upLegs || a.received > 0;
  return (
    <section className="px-5 py-4">
      <h3 className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
        Capital <span className="font-normal text-ink-3">(at entry)</span>
        {up ? <Badge tone="up">Upstox's margin</Badge> : v.basis === "premium" || a.received === 0 ? <Badge>Premium</Badge> : <Badge tone="warn">Estimated</Badge>}
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-[13px] tabular-nums">
          <thead>
            <tr className="border-b border-line text-left text-ink-3">
              <th className="py-1.5 pr-3 font-medium">Leg</th>
              <th className="py-1.5 pr-3 text-right font-medium">Qty × entry</th>
              <th className="py-1.5 pr-3 text-right font-medium">Premium</th>
              {aloneCol && (
                <th
                  className="py-1.5 text-right font-medium"
                  title={
                    upLegs
                      ? "Upstox's figure for the leg on its own: SPAN + exposure for a sold leg, the premium for a bought one"
                      : "Estimated: 9% of the NIFTY futures' value of the quantity sold (not Upstox's figure)"
                  }
                >
                  {upLegs ? "Upstox margin alone" : "Margin if sold alone"}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {v.legs.map((l, i) => (
              <tr key={i} className="border-b border-line last:border-b-0">
                <td className="whitespace-nowrap py-1.5 pr-3">
                  <span className={cx("mr-1.5 inline-block w-4 text-center text-[11px] font-semibold", l.side === "buy" ? "text-accent" : "text-down")}>{l.side === "buy" ? "B" : "S"}</span>
                  <span className="text-ink">{l.symbol}</span>
                </td>
                <td className="whitespace-nowrap py-1.5 pr-3 text-right text-ink-2">
                  {l.qty} × {num(l.entry, 2)}
                </td>
                <td className="whitespace-nowrap py-1.5 pr-3 text-right">
                  <span className="text-ink">{rs2(l.entry * l.qty)}</span> <span className="text-xs text-ink-3">{l.side === "buy" ? "paid" : "received"}</span>
                </td>
                {aloneCol && (
                  <td className="whitespace-nowrap py-1.5 text-right">
                    {upLegs ? (
                      <span title={`SPAN ${rupees(upLegs[i].span)} · exposure ${rupees(upLegs[i].exposure)} · premium ${rupees(upLegs[i].premium)}`}>{rupees(upLegs[i].total)}</span>
                    ) : a.alone[i] != null ? (
                      `~${rupees(a.alone[i])}`
                    ) : (
                      <span className="text-ink-3">—</span>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 grid gap-x-8 sm:grid-cols-2">
        <div>
          {a.paid > 0 && <Row label="Paid for the bought legs">{rs2(a.paid)}</Row>}
          {a.received > 0 && <Row label="Received for the sold legs">{rs2(a.received)}</Row>}
          {a.paid > 0 && a.received > 0 && <Row label={netPrem >= 0 ? "Net premium paid" : "Net premium received"}>{rs2(Math.abs(netPrem))}</Row>}
          {up ? (
            <>
              {up.required != null && (
                <Row label="Every leg alone, added up" hint="Upstox's required margin">
                  {rupees(up.required)}
                </Row>
              )}
              {up.required != null && up.required > up.final && (
                <Row label="Saved by the hedge" hint="Upstox counts the legs together">
                  {rupees(up.required - up.final)}
                </Row>
              )}
              <Row label={<span className="font-semibold text-ink">Amount used by this trade</span>} hint="Upstox's final margin: SPAN + exposure for all the legs together (the hedge counted), intraday">
                <span className="text-base font-semibold">{rupees(up.final)}</span>
              </Row>
            </>
          ) : (
            <>
              {a.unhedged != null && (
                <Row
                  label="Sold legs' margin with no hedge"
                  hint={
                    both
                      ? "estimated: a sold CE and PE are counted together, one side's margin plus the other side's premium"
                      : "estimated: what selling it alone would block"
                  }
                >
                  ~{rupees(a.unhedged)}
                </Row>
              )}
              {hedged && (
                <Row label="Saved by the hedge" hint="the bought legs cap the loss, so far less is blocked">
                  ~{rupees((a.unhedged as number) - (v.margin as number))}
                </Row>
              )}
              <Row
                label={<span className="font-semibold text-ink">Amount used by this trade</span>}
                hint={a.received === 0 ? "the premium paid: what a bought option blocks" : `estimated: ${basis}`}
              >
                <span className="text-base font-semibold">{v.margin != null ? rupees(v.margin) : "—"}</span>
              </Row>
            </>
          )}
        </div>
        <div>
          <Row label="Its strategy's capital">{rupees(capital)}</Row>
          <Row label="Share of that capital">{v.margin != null ? pctOf(v.margin, capital) : "—"}</Row>
          <Row label={v.open ? "Free in its book now" : "Its book now"} hint={v.open ? "capital + booked − this trade" : "capital + booked, this trade's amount released"}>
            {rupees(v.open ? book - (v.margin || 0) : book)}
          </Row>
        </div>
      </div>
      <p className="mt-2 text-xs text-ink-3">
        {up
          ? "From Upstox's margin calculator when the trade was entered (asked only: nothing is placed). The capital check used this figure."
          : a.received === 0
            ? "A bought option blocks its premium."
            : notRead
              ? `Upstox's margin could not be read for this trade (${notRead}), so the trial's estimate was used. Upstox's own figure for sold legs can be higher.`
              : "This trade did not get Upstox's figure (entered before the trial asked Upstox's margin calculator): the trial's estimate. Upstox's own figure for sold legs can be higher."}
      </p>
    </section>
  );
}

/** A trade whose only stops are its legs' own (a fly, a straddle): its SL row says so. */
const withLegStops = (v: TradeView): TradeView =>
  v.sl === "—" && v.legs.some((l) => l.stop != null) ? { ...v, sl: "each sold leg's own stop (in Legs)" } : v;

function TradeDetails({
  sid, id, d, dayTrade, onClose, onExit, busy,
}: { sid: string; id: string; d: OptOverview; dayTrade?: OptDayTrade; onClose: () => void; onExit?: (sid: string, name: string) => void; busy: boolean }) {
  const det = useApi(() => optTrial.detail(sid), [sid]);
  useEvery(det.refresh, 10_000);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const s = d.strategies.find((x) => x.id === sid);
  const x = det.data;
  const pos = x ? x.position : s?.position;
  const closedRec = x?.trades.find((t) => t.id === id);
  const raw: TradeView | null =
    pos && pos.id === id ? fromPosition(pos, dayTrade) : closedRec ? fromTrade(closedRec, dayTrade) : dayTrade ? fromDayTrade(dayTrade) : null;
  const v = raw && withLegStops(raw);
  const name = s?.short || s?.name || sid;
  const capital = d.capital;
  const book = s ? bookCapital(s, capital) : capital;
  const until = v?.closedAt ?? d.as_of;
  const events = (x?.events ?? []).filter((e) => v && e.at >= v.openedAt - 2 && e.at <= until + 2 && e.kind !== "skip" && e.kind !== "wait").reverse();
  const held = v ? (v.closedAt ?? d.as_of) - v.openedAt : 0;
  const th = "py-1.5 pr-3 font-medium";

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`${name} trade`} className="h-full w-full max-w-3xl overflow-y-auto border-l border-line bg-surface shadow-xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-ink">{s?.name || name}</h2>
              {v && (v.open ? <Badge tone="up">Open</Badge> : <Badge>Closed</Badge>)}
              {v?.manual && <Badge tone="warn">Manual exit</Badge>}
              {v?.asked && <Badge tone="warn">Exit asked</Badge>}
              <Badge>Paper only</Badge>
              {s && <Classification s={s} />}
            </div>
            {v && (
              <p className="mt-1 text-xs text-ink-3">
                Entered {dayTime(v.openedAt)}
                {v.closedAt ? ` · out ${time(v.closedAt)}` : ` · time exit ${v.timeExit ?? "—"}`}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {v && (
              <div className="text-right">
                <div className={cx("text-lg font-semibold tabular-nums", tone(v.net))}>{v.net != null ? rs2(v.net) : "—"}</div>
                <div className="text-xs text-ink-3">{v.open ? "now, after charges so far" : "net, after every charge"}</div>
              </div>
            )}
            {onExit && v?.open && !v.asked && d.can_exit && (
              <Button size="sm" variant="danger" busy={busy} disabled={busy} onClick={() => onExit(sid, name)}>
                Exit
              </Button>
            )}
            <button onClick={onClose} className="rounded-md p-1 text-ink-2 hover:bg-surface-2" aria-label="Close">
              <X className="size-5" />
            </button>
          </div>
        </div>

        {!v && det.error && (
          <div className="p-5">
            <ErrorNote message={det.error} onRetry={det.refresh} />
          </div>
        )}
        {!v && !det.error && (det.loading ? <Loading className="py-16" /> : <p className="p-5 text-sm text-ink-3">This trade is no longer in its book (the book was archived).</p>)}
        {v && (
          <>
            <CapitalUsed v={v} capital={capital} book={book} />

            <section className="border-t border-line px-5 py-4">
              <h3 className="mb-2 text-sm font-semibold text-ink">Trade</h3>
              <div className="grid gap-x-8 sm:grid-cols-2">
                <div>
                  <Row label="Entered">{time(v.openedAt)}</Row>
                  <Row label={v.open ? "Exit" : "Exited"} hint={v.exitReason || undefined}>
                    <span className="whitespace-nowrap">{v.closedAt ? time(v.closedAt) : `open · time exit ${v.timeExit ?? "—"}`}</span>
                  </Row>
                  <Row label="Held">{held <= 0 ? "—" : held < 60 ? `${num(held, 0)} s` : `${num(held / 60, 0)} min`}</Row>
                  <Row label="Expiry">{dayText(v.expiry)}</Row>
                  <Row label="Lot">{v.lot}</Row>
                </div>
                <div>
                  <Row label="NIFTY futures at entry">{v.underEntry != null ? num(v.underEntry, 2) : "—"}</Row>
                  <Row label="Target">{v.target}</Row>
                  <Row label="SL">{v.sl}</Row>
                  <Row label="Time exit">{v.timeExit ?? "—"}</Row>
                </div>
              </div>
              {v.why && <p className="mt-3 text-[13px] text-ink-2"><span className="text-ink-3">Why it entered: </span>{v.why}</p>}
              {v.plan && <p className="mt-1 text-[13px] text-ink-2"><span className="text-ink-3">Plan: </span>{v.plan}</p>}
              {v.incomplete && <p className="mt-2 text-xs text-warn"><Badge tone="warn">Entry not completed</Badge> {v.incomplete}</p>}
            </section>

            <section className="border-t border-line py-4">
              <h3 className="mb-2 px-5 text-sm font-semibold text-ink">Legs</h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-[13px] tabular-nums">
                  <thead>
                    <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                      <th className={cx(th, "pl-5")}>Instrument</th>
                      <th className={cx(th, "text-right")}>Qty</th>
                      <th className={cx(th, "text-right")}>Entry</th>
                      <th className={cx(th, "text-right")}>{v.open ? "LTP / exit" : "Exit"}</th>
                      <th className={cx(th, "whitespace-nowrap text-right")}>Leg SL</th>
                      <th className={cx(th, "text-right")}>Charges</th>
                      <th className={cx(th, "pr-5 text-right")}>P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.legs.map((l, i) => {
                      const px = l.exit ?? l.ltp;
                      return (
                        <tr key={i} className="border-b border-line align-top last:border-b-0">
                          <td className="whitespace-nowrap py-2 pl-5 pr-3">
                            <span className={cx("mr-1.5 inline-block w-4 text-center text-[11px] font-semibold", l.side === "buy" ? "text-accent" : "text-down")}>
                              {l.side === "buy" ? "B" : "S"}
                            </span>
                            <span className="text-ink">{l.symbol}</span>
                            {l.pending && <Badge tone="warn" className="ml-2">Exit pending</Badge>}
                          </td>
                          <td className={cx("py-2 pr-3 text-right", l.side === "buy" ? "text-accent" : "text-down")}>{l.side === "buy" ? l.qty : -l.qty}</td>
                          <td className="py-2 pr-3 text-right">
                            <div className="text-ink">{num(l.entry, 2)}</div>
                            {l.entryAt && <div className="whitespace-nowrap text-xs text-ink-3">{time(l.entryAt)}</div>}
                            {l.bid != null && l.ask != null && (
                              <div className="whitespace-nowrap text-xs text-ink-3" title="The order book when it was entered">
                                bid {num(l.bid, 2)} / ask {num(l.ask, 2)}
                              </div>
                            )}
                          </td>
                          <td className="max-w-[230px] py-2 pr-3 text-right">
                            <div className="text-ink">{px != null ? num(px, 2) : "—"}{l.exit != null && v.open ? " (exit)" : ""}</div>
                            {l.exit != null && (
                              <div className="text-xs text-ink-3">
                                {l.exitAt ? time(l.exitAt) : ""}
                                {l.exitReason && l.exitReason !== v.exitReason ? ` · ${l.exitReason}` : ""}
                              </div>
                            )}
                          </td>
                          <td className="py-2 pr-3 text-right">{l.stop != null ? num(l.stop, 2) : "—"}</td>
                          <td className="py-2 pr-3 text-right">{rs2(l.charges)}</td>
                          <td className={cx("whitespace-nowrap py-2 pr-5 text-right font-medium", tone(lineGross(l.side, l.qty, l.entry, px)))}>
                            {lineGross(l.side, l.qty, l.entry, px) != null ? rs2(lineGross(l.side, l.qty, l.entry, px)) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="px-5 pt-2 text-xs text-ink-3">P&amp;L per leg before charges{v.open ? ", at LTP" : ""}.</p>
            </section>

            <section className="border-t border-line px-5 py-4">
              <h3 className="mb-2 text-sm font-semibold text-ink">Profit / loss</h3>
              <div className="grid gap-x-8 sm:grid-cols-2">
                <div>
                  <Row label={v.open ? "Gross at LTP" : "Gross"}>
                    <span className={tone(v.gross)}>{v.gross != null ? rs2(v.gross) : "—"}</span>
                  </Row>
                  <Row label={v.open ? "Charges so far" : "Charges"} hint={v.brokerage != null ? `brokerage ${rs2(v.brokerage)} · statutory ${rs2(v.charges - v.brokerage)}` : undefined}>
                    {rs2(v.charges)}
                  </Row>
                </div>
                <div>
                  <Row label={v.open ? "If closed now" : "Net"} hint={v.open ? "at the live bid / offer, after the charges so far (the exit's own charges come at the exit)" : "after every charge"}>
                    <span className={tone(v.net)}>{v.net != null ? rs2(v.net) : "—"}</span>
                  </Row>
                  <Row label="On the capital used">{v.net != null && v.margin ? `${v.net > 0 ? "+" : v.net < 0 ? "−" : ""}${num(Math.abs((100 * v.net) / v.margin), 1)}%` : "—"}</Row>
                </div>
              </div>
            </section>

            <section className="border-t border-line px-5 py-4">
              <h3 className="mb-2 text-sm font-semibold text-ink">Market</h3>
              <TradeIntel id={id} open={v.open} />
            </section>

            <section className="border-t border-line px-5 py-4">
              <h3 className="mb-2 text-sm font-semibold text-ink">What happened</h3>
              {events.length === 0 ? (
                <p className="text-sm text-ink-3">{det.loading && !x ? "Loading…" : "No entry or exit was logged for this trade."}</p>
              ) : (
                <ol className="space-y-1.5 text-[13px]">
                  {events.map((e, i) => (
                    <li key={i} className="grid grid-cols-[70px_60px_1fr] gap-2">
                      <span className="tabular-nums text-ink-3">{time(e.at)}</span>
                      <span className={cx("text-xs font-medium uppercase", e.kind === "entry" ? "text-accent" : e.kind === "exit" ? "text-ink-2" : e.kind === "error" ? "text-down" : "text-warn")}>
                        {e.kind}
                      </span>
                      <span className="text-ink-2">{e.text}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <p className="border-t border-line px-5 py-3 text-xs text-ink-3">Trade {id}</p>
          </>
        )}
      </div>
    </div>
  );
}

function Detail({ s, onReset, busy, capital }: { s: OptStrategy; onReset: () => void; busy: boolean; capital: number }) {
  const det = useApi(() => optTrial.detail(s.id), [s.id]);
  useEvery(det.refresh, 10_000);
  const x: OptDetail | undefined = det.data;
  const b = x?.book ?? s.book;
  const pos = x?.position ?? s.position;
  return (
    <div className="space-y-4 pt-2">
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
            <Classification s={s} />
            {s.source && <span>{s.source}</span>}
            {s.source_url && (
              <a href={s.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent underline">
                its page <ExternalLink className="size-3" />
              </a>
            )}
            <span>· rules version {s.version} · at most {s.max_trades} a day · out by {s.exit_time}</span>
          </div>
          <dl className="space-y-1.5 text-[13px]">
            {Object.entries(s.rules).map(([k, v]) => (
              <div key={k} className="grid grid-cols-[150px_1fr] gap-2">
                <dt className="text-ink-3">{k}</dt>
                <dd className="text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {s.pending.length > 0 && (
            <div className="rounded-lg border border-line bg-surface p-3 text-xs">
              <div className="mb-1 font-medium text-warn">{s.verified === "experimental" ? "Not a published strategy" : "SOURCE VERIFICATION PENDING"}</div>
              <ul className="list-disc space-y-1 pl-4 text-ink-2">
                {s.pending.map((p) => (
                  <li key={p}>{p.replace(/^SOURCE VERIFICATION PENDING: /, "")}</li>
                ))}
              </ul>
            </div>
          )}
          {s.published && (
            <p className="text-xs text-ink-3">
              Published ({s.published.period}): {s.published.trades != null && `${s.published.trades} trades, `}
              {s.published.win_rate != null && `won ${s.published.win_rate}%, `}
              {s.published.profit_factor != null && `profit factor ${s.published.profit_factor}, `}
              {s.published.pnl != null && `P&L ${rupees(s.published.pnl)}`}
              {s.published.max_drawdown != null && `, max drawdown ${rupees(s.published.max_drawdown)}`}
              {s.published.pnl_after_costs != null && `, after its costs ${rupees(s.published.pnl_after_costs)}`}. {s.published.basis}. The source's own figures, not
              the trial's: they validate nothing here.
            </p>
          )}
        </div>
        <div className="space-y-3">
          {b ? <BookStats b={b} capital={capital} /> : <p className="text-sm text-ink-3">{s.on ? "Its book starts at the next market look." : "Switch it on to start its paper book."}</p>}
          {s.book_stale && <p className="text-xs text-warn">Its book is of earlier rules or another engine ({s.book_stale}): switching it on archives that book (kept) and starts a new one.</p>}
          <div className="flex justify-end">
            <Button size="sm" icon={<RotateCcw className="size-3.5" />} onClick={onReset} busy={busy} disabled={busy || !!pos}>
              New book
            </Button>
          </div>
        </div>
      </div>

      {pos && <Position p={pos} />}
      {det.error && !x && <ErrorNote message={det.error} onRetry={det.refresh} />}
      {x && (
        <>
          {x.daily.length > 0 && <Days d={x.daily} />}
          <Trades t={x.trades} />
          <Events e={x.events} />
          {x.archived.length > 0 && <Archived a={x.archived} />}
        </>
      )}
    </div>
  );
}

function BookStats({ b, capital }: { b: OptBook; capital: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
      <Stat label="Net P&L" value={<span className={tone(b.net)}>{rupees(b.net)}</span>} sub={`book ${rupees(b.value)} of ${rupees(capital)}`} />
      <Stat label="Realised" value={<span className={tone(b.realized)}>{rupees(b.realized)}</span>} />
      <Stat label="Unrealised" value={<span className={tone(b.unrealized)}>{b.unrealized != null ? rupees(b.unrealized) : "—"}</span>} />
      <Stat label="Charges" value={rupees(b.charges)} sub={`brokerage ${rupees(b.brokerage)} · statutory ${rupees(b.statutory)}`} />
      <Stat label="Trades" value={b.trades} sub={`${b.wins} won · ${b.losses} lost${b.incomplete_entries ? ` · ${b.incomplete_entries} entry not completed` : ""}`} />
      <Stat label="Win rate" value={b.win_rate != null ? `${num(b.win_rate, 0)}%` : "—"} />
      <Stat label="Profit factor" value={b.profit_factor != null ? num(b.profit_factor, 2) : b.no_losses ? "no loss yet" : "—"} />
      <Stat label="Max drawdown" value={rupees(b.max_drawdown)} sub={`${num(b.max_drawdown_pct, 2)}%`} />
      <Stat label="Average hold" value={b.avg_hold_min != null ? `${num(b.avg_hold_min, 0)} min` : "—"} />
      <Stat label="Last exit" value={<span className="text-sm">{b.last_exit_reason || "—"}</span>} className="col-span-2 sm:col-span-3" />
    </div>
  );
}

function Position({ p }: { p: OptPosition }) {
  return (
    <Card>
      <CardHeader
        title={`Open position: ${p.why}`}
        subtitle={`Entered ${dayTime(p.opened_at)} · expiry ${dayText(p.expiry)} · lot ${p.lot_size} × ${p.lots} a leg · Estimated margin ${rupees(p.margin)} (${p.margin_how.replace(/^estimated: /, "")}; not the broker's figure) · ${p.plan}`}
        right={<span className={cx("text-lg font-semibold tabular-nums", tone(p.pnl))}>{p.pnl != null ? rs2(p.pnl) : "—"}</span>}
      />
      {p.incomplete && (
        <p className="mt-1 text-xs text-warn">
          <Badge tone="warn">Entry not completed</Badge> {p.incomplete}: its filled legs are being closed.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="mt-2 w-full min-w-[720px] text-[13px] tabular-nums">
          <thead>
            <tr className="border-b border-line text-left text-ink-3">
              <th className="py-1.5 pr-3 font-medium">Leg</th>
              <th className="py-1.5 pr-3 font-medium">Contract</th>
              <th className="py-1.5 pr-3 text-right font-medium">Qty</th>
              <th className="py-1.5 pr-3 text-right font-medium">Entry</th>
              <th className="py-1.5 pr-3 text-right font-medium" title="What closing it now would get, on the order book">Now</th>
              <th className="py-1.5 pr-3 text-right font-medium">Last trade</th>
              <th className="py-1.5 pr-3 text-right font-medium">Stop</th>
              <th className="py-1.5 pr-3 font-medium">Exit</th>
            </tr>
          </thead>
          <tbody>
            {p.legs.map((l) => (
              <tr key={l.symbol + l.side} className="border-b border-line/60">
                <td className="py-1.5 pr-3 font-medium">
                  <span className={l.side === "buy" ? "text-up" : "text-down"}>{l.side === "buy" ? "BUY" : "SELL"}</span> {l.type}
                </td>
                <td className="py-1.5 pr-3">{l.symbol}</td>
                <td className="py-1.5 pr-3 text-right">{l.qty}</td>
                <td className="py-1.5 pr-3 text-right">{num(l.entry, 2)}</td>
                <td className="py-1.5 pr-3 text-right">{l.exit != null || l.now == null ? "—" : num(l.now, 2)}</td>
                <td className="py-1.5 pr-3 text-right">{num(l.ltp, 2)}</td>
                <td className="py-1.5 pr-3 text-right">{l.stop != null ? num(l.stop, 2) : "—"}</td>
                <td className="py-1.5 pr-3 text-xs text-ink-3">
                  {l.exit != null ? (
                    `${num(l.exit, 2)} · ${l.exit_reason}`
                  ) : l.closing ? (
                    <span className="text-warn">Exit pending ({l.closing}): no bid / offer to close it at; tried again at every look</span>
                  ) : (
                    ""
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-ink-3">
        NIFTY futures at entry {num(p.under_entry, 2)}
        {p.under_stop != null && ` · stop ${num(p.under_stop, 2)}`}
        {p.under_target != null && ` · target ${num(p.under_target, 2)}`}
        {p.target_rs != null && ` · target ${rupees(p.target_rs)}`}
        {p.stop_rs != null && ` · stop ${rupees(p.stop_rs)}`}
        {p.max_hold_min ? ` · at most ${p.max_hold_min} min` : ""} · time exit {p.exit_time} · charges so far {rs2(p.legs.reduce((t, l) => t + (l.charges || 0), 0))} (brokerage{" "}
        {rs2(p.legs.reduce((t, l) => t + (l.brokerage || 0), 0))}), counted in its P&amp;L
      </p>
    </Card>
  );
}

function Days({ d }: { d: OptBook["daily"] }) {
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold text-ink">Day by day</h3>
      <table className="w-full max-w-xl text-[13px] tabular-nums">
        <thead>
          <tr className="border-b border-line text-left text-ink-3">
            <th className="py-1 pr-3 font-medium">Day</th>
            <th className="py-1 pr-3 text-right font-medium">Trades</th>
            <th className="py-1 pr-3 text-right font-medium">Won</th>
            <th className="py-1 pr-3 text-right font-medium">Charges</th>
            <th className="py-1 pr-3 text-right font-medium">Net</th>
            <th className="py-1 pr-3 text-right font-medium">Cumulative</th>
          </tr>
        </thead>
        <tbody>
          {[...d].reverse().map((r) => (
            <tr key={r.day} className="border-b border-line/60">
              <td className="py-1 pr-3">{dayText(r.day)}</td>
              <td className="py-1 pr-3 text-right">{r.trades}</td>
              <td className="py-1 pr-3 text-right">{r.wins}</td>
              <td className="py-1 pr-3 text-right">{rupees(r.charges)}</td>
              <td className={cx("py-1 pr-3 text-right", tone(r.net))}>{rupees(r.net)}</td>
              <td className={cx("py-1 pr-3 text-right font-medium", tone(r.cumulative))}>{rupees(r.cumulative)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Trades({ t }: { t: OptTrade[] }) {
  if (!t.length) return <p className="text-sm text-ink-3">No closed trade yet.</p>;
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold text-ink">Closed trades</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-[13px] tabular-nums">
          <thead>
            <tr className="border-b border-line text-left text-ink-3">
              <th className="py-1 pr-3 font-medium">Entered</th>
              <th className="py-1 pr-3 font-medium">Legs (entry → exit)</th>
              <th className="py-1 pr-3 text-right font-medium">Held</th>
              <th className="py-1 pr-3 text-right font-medium">Gross</th>
              <th className="py-1 pr-3 text-right font-medium">Charges</th>
              <th className="py-1 pr-3 text-right font-medium">Net</th>
              <th className="py-1 pr-3 font-medium">Exit reason</th>
            </tr>
          </thead>
          <tbody>
            {t.map((r) => (
              <tr key={r.id} className="border-b border-line/60 align-top">
                <td className="py-1 pr-3">
                  {dayTime(r.opened_at)}
                  <div className="text-xs text-ink-3">expiry {dayText(r.expiry)}</div>
                  {r.incomplete && (
                    <Badge tone="warn" title={r.incomplete}>
                      Entry not completed
                    </Badge>
                  )}
                </td>
                <td className="py-1 pr-3">
                  {r.legs.map((l) => (
                    <div key={l.symbol + l.side}>
                      {legText(l)} ×{l.qty}: {num(l.entry, 2)} → {num(l.exit, 2)}
                      {l.exit_reason && l.exit_reason !== r.exit_reason && <span className="text-xs text-ink-3"> ({l.exit_reason})</span>}
                    </div>
                  ))}
                </td>
                <td className="py-1 pr-3 text-right">{num(r.held_min, 0)} min</td>
                <td className={cx("py-1 pr-3 text-right", tone(r.gross))}>{rs2(r.gross)}</td>
                <td className="py-1 pr-3 text-right">{rs2(r.charges)}</td>
                <td className={cx("py-1 pr-3 text-right font-medium", tone(r.net))}>{rs2(r.net)}</td>
                <td className="py-1 pr-3 text-xs">{r.exit_reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Events({ e }: { e: OptEvent[] }) {
  const [all, setAll] = useState(false);
  if (!e.length) return null;
  const shown = all ? e : e.slice(0, 12);
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold text-ink">What it did</h3>
      <ul className="space-y-0.5 text-xs">
        {shown.map((x, i) => (
          <li key={`${x.at}-${i}`} className="flex gap-2">
            <span className="w-28 shrink-0 tabular-nums text-ink-3">{dayTime(x.at)}</span>
            <span className={cx(x.kind === "entry" ? "text-up" : x.kind === "exit" ? "text-ink" : x.kind === "error" ? "text-down" : "text-ink-2")}>{x.text}</span>
          </li>
        ))}
      </ul>
      {e.length > 12 && (
        <button type="button" onClick={() => setAll(!all)} className="mt-1 text-xs text-accent underline">
          {all ? "Fewer" : `All ${e.length}`}
        </button>
      )}
    </div>
  );
}

function Archived({ a }: { a: OptArchived[] }) {
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold text-ink">Earlier books (kept)</h3>
      <ul className="space-y-1 text-xs text-ink-2">
        {a.map((x, i) => (
          <li key={x.key ?? `waiting-${i}`}>
            {x.waiting ? "Archived when it is next switched on" : `Archived ${dayTime(x.archived_at)}`} ({x.why}): since {dayText(x.started_day)}, {x.trades} trades, won{" "}
            {x.win_rate != null ? `${num(x.win_rate, 0)}%` : "—"}, net <span className={tone(x.net)}>{rupees(x.net)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-ink-3">Times are IST ({time(Date.now() / 1000)} now).</p>
    </div>
  );
}

function DailySummary() {
  const [day, setDay] = useState<string | undefined>(undefined);
  const r = useApi(() => optTrial.daily(day), [day]);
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
          subtitle="One day of every book: each trade's entry, exit, stop loss, target, gross P&L, charges, net P&L and holding time; the day's win rate and drawdown; why entries were refused or skipped. One day never picks the best strategy."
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
            <table className="w-full min-w-[1100px] text-[13px] tabular-nums">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                  <th className="py-2 pl-5 pr-3 font-medium">Strategy</th>
                  <th className="py-2 pr-3 text-right font-medium">Trades</th>
                  <th className="py-2 pr-3 text-right font-medium">Win rate</th>
                  <th className="py-2 pr-3 text-right font-medium">Gross</th>
                  <th className="py-2 pr-3 text-right font-medium">Charges</th>
                  <th className="py-2 pr-3 text-right font-medium">Net</th>
                  <th className="py-2 pr-3 text-right font-medium" title="The worst fall from a high within the day's closed trades">Day drawdown</th>
                  <th className="py-2 pr-3 text-right font-medium" title="The book's worst fall from a high, up to this day">Book drawdown</th>
                  <th className="py-2 pr-3 text-right font-medium">Avg hold</th>
                  <th className="py-2 pr-5 font-medium">Refused / skipped</th>
                </tr>
              </thead>
              <tbody>
                {x.strategies.map((row) => (
                  <DayRow key={row.id} row={row} open={open === row.id} onToggle={() => setOpen(open === row.id ? null : row.id)} />
                ))}
                <tr className="border-t-2 border-line font-medium">
                  <td className="py-2 pl-5 pr-3">All sixteen ({rupees(x.capital_each)} each, paper)</td>
                  <td className="py-2 pr-3 text-right">{x.total.count}</td>
                  <td className="py-2 pr-3 text-right">{x.total.win_rate != null ? `${num(x.total.win_rate, 0)}%` : "—"}</td>
                  <td className={cx("py-2 pr-3 text-right", tone(x.total.gross))}>{rupees(x.total.gross)}</td>
                  <td className="py-2 pr-3 text-right">{rupees(x.total.charges)}</td>
                  <td className={cx("py-2 pr-3 text-right", tone(x.total.net))}>{rupees(x.total.net)}</td>
                  <td colSpan={4} />
                </tr>
              </tbody>
            </table>
          </div>
          <p className="px-5 py-3 text-xs text-ink-3">{x.note} Times are IST; an open trade's net is what closing it now would get.</p>
        </>
      )}
    </Card>
  );
}

function DayRow({ row, open, onToggle }: { row: OptDayRow; open: boolean; onToggle: () => void }) {
  const why = row.blocked || row.skipped;
  const refused = row.rejected.length;
  return (
    <>
      <tr className={cx("border-b border-line align-top", open && "bg-surface-2/60")}>
        <td className="py-2 pl-5 pr-3">
          <button type="button" onClick={onToggle} className="flex items-center gap-1.5 text-left font-medium text-ink hover:text-accent" disabled={!row.started}>
            {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
            {row.name}
          </button>
          <div className="ml-6 mt-0.5 flex flex-wrap gap-1.5">
            <Badge tone={STATE_TONE[row.status.state]}>{row.status.label}</Badge>
            {!!row.incomplete_entries && <Badge tone="warn">{row.incomplete_entries} entry not completed</Badge>}
          </div>
        </td>
        <td className="py-2 pr-3 text-right">{row.started ? row.count : "—"}</td>
        <td className="py-2 pr-3 text-right">{row.win_rate != null ? `${num(row.win_rate, 0)}%` : "—"}</td>
        <td className={cx("py-2 pr-3 text-right", tone(row.started ? row.gross : null))}>{row.started ? rupees(row.gross) : "—"}</td>
        <td className="py-2 pr-3 text-right">{row.started ? rupees(row.charges) : "—"}</td>
        <td className={cx("py-2 pr-3 text-right font-medium", tone(row.started ? row.net : null))}>{row.started ? rupees(row.net) : "—"}</td>
        <td className="py-2 pr-3 text-right">{row.started ? rupees(row.day_drawdown) : "—"}</td>
        <td className="py-2 pr-3 text-right">{row.started ? rupees(row.book_drawdown) : "—"}</td>
        <td className="py-2 pr-3 text-right">{row.avg_hold_min != null ? `${num(row.avg_hold_min, 0)} min` : "—"}</td>
        <td className="max-w-[300px] py-2 pr-5 text-xs text-ink-3">
          {!row.started ? "no book (switched off)" : why || (refused ? `${refused} refused` : "—")}
          {why && refused > 0 && ` · ${refused} refused`}
        </td>
      </tr>
      {open && (
        <tr className="border-b border-line bg-surface-2/60">
          <td colSpan={10} className="px-5 pb-4 pt-1">
            {row.trades.length === 0 ? (
              <p className="text-sm text-ink-3">No trade this day.</p>
            ) : (
              <table className="w-full min-w-[1000px] text-[13px] tabular-nums">
                <thead>
                  <tr className="border-b border-line text-left text-ink-3">
                    <th className="py-1 pr-3 font-medium">Entry → exit</th>
                    <th className="py-1 pr-3 font-medium">Legs (entry → exit)</th>
                    <th className="py-1 pr-3 font-medium">Stop loss</th>
                    <th className="py-1 pr-3 font-medium">Target</th>
                    <th className="py-1 pr-3 text-right font-medium">Gross</th>
                    <th className="py-1 pr-3 text-right font-medium">Charges</th>
                    <th className="py-1 pr-3 text-right font-medium">Net</th>
                    <th className="py-1 pr-3 text-right font-medium">Held</th>
                    <th className="py-1 pr-3 font-medium">Exit reason</th>
                  </tr>
                </thead>
                <tbody>
                  {row.trades.map((t) => (
                    <tr key={t.id} className="border-b border-line/60 align-top">
                      <td className="py-1 pr-3">
                        {t.entry_time} → {t.exit_time ?? "open"}
                        {t.incomplete && (
                          <div>
                            <Badge tone="warn" title={t.incomplete}>
                              Entry not completed
                            </Badge>
                          </div>
                        )}
                      </td>
                      <td className="py-1 pr-3">
                        {t.legs.map((l) => (
                          <div key={l.symbol + l.side}>
                            {l.side === "buy" ? "BUY" : "SELL"} {l.symbol} ×{l.qty}: {num(l.entry, 2)} → {l.exit != null ? num(l.exit, 2) : l.closing ? "exit pending" : "open"}
                          </div>
                        ))}
                      </td>
                      <td className="py-1 pr-3 text-xs">{t.stop_loss || "—"}</td>
                      <td className="py-1 pr-3 text-xs">{t.target || "—"}</td>
                      <td className={cx("py-1 pr-3 text-right", tone(t.gross))}>{t.gross != null ? rs2(t.gross) : "—"}</td>
                      <td className="py-1 pr-3 text-right">{t.charges != null ? rs2(t.charges) : "—"}</td>
                      <td className={cx("py-1 pr-3 text-right font-medium", tone(t.net))}>{t.net != null ? rs2(t.net) : "—"}</td>
                      <td className="py-1 pr-3 text-right">{t.held_min != null ? `${num(t.held_min, 0)} min` : "—"}</td>
                      <td className="py-1 pr-3 text-xs">{t.exit_reason || (t.open ? "open" : "—")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {row.rejected.length > 0 && (
              <div className="mt-3">
                <h4 className="mb-1 text-xs font-semibold text-ink">Entries refused this day</h4>
                <ul className="space-y-0.5 text-xs text-ink-2">
                  {row.rejected.map((j, i) => (
                    <li key={`${j.at}-${i}`}>
                      <span className="tabular-nums text-ink-3">{time(j.at)}</span> {j.why}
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

// --- history: every trade of every book, day by day ---------------------------------------------------------------------

type HistRow = { day: string; sid: string; name: string; t: OptDayTrade };

/** Every trade of every book, newest day first, from each day's summary (today's read again every 30 s, earlier days once). */
function History({ d }: { d: OptOverview }) {
  const today = useApi(() => optTrial.daily(), []);
  useEvery(today.refresh, 30_000);
  const [past, setPast] = useState<Record<string, OptDaily>>({});
  const [pastErr, setPastErr] = useState<string | null>(null);
  const [sid, setSid] = useState("");
  const [range, setRange] = useState<DayRange>({ from: null, to: null });
  const [result, setResult] = useState<"all" | "win" | "loss" | "open">("all");
  const [sel, setSel] = useState<{ sid: string; id: string; t: OptDayTrade } | null>(null);
  const x = today.data;
  const days = x ? Array.from(new Set([x.day, ...x.days])).sort().reverse().slice(0, 90) : [];
  const want = days.filter((d0) => d0 !== x?.day && !past[d0]);

  useEffect(() => {
    if (!want.length) return;
    let gone = false;
    (async () => {
      for (const d0 of want) {  // one day at a time: a light load on the server
        try {
          const r = await optTrial.daily(d0);
          if (gone) return;
          setPast((p) => ({ ...p, [d0]: r }));
        } catch (e) {
          if (!gone) setPastErr(friendlyError(e));
          return;
        }
      }
    })();
    return () => {
      gone = true;
    };
  }, [want.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  const seen = new Set<string>();
  const rows: HistRow[] = [];
  for (const daily of [x, ...days.filter((d0) => d0 !== x?.day).map((d0) => past[d0])]) {
    if (!daily) continue;
    for (const r of daily.strategies) {
      for (const t of r.trades) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        rows.push({ day: daily.day, sid: r.id, name: r.short || r.name, t });
      }
    }
  }
  const shown = rows
    .filter((r) => (!sid || r.sid === sid) && inRange(r.day, range))
    .filter((r) => (result === "all" ? true : result === "open" ? r.t.open : !r.t.open && r.t.net != null && (result === "win" ? r.t.net > 0 : r.t.net <= 0)))
    .sort((a, b) => (a.day === b.day ? b.t.entry_at - a.t.entry_at : a.day < b.day ? 1 : -1));
  const tradeDays = new Set(rows.map((r) => r.day));
  const closed = shown.filter((r) => !r.t.open && r.t.net != null);
  const wins = closed.filter((r) => (r.t.net as number) > 0).length;
  const sum = (f: (t: OptDayTrade) => number | null) => closed.reduce((a, r) => a + (f(r.t) ?? 0), 0);
  const byDay = new Map<string, HistRow[]>();
  for (const r of shown) byDay.set(r.day, [...(byDay.get(r.day) ?? []), r]);
  const loadingDays = want.length > 0 && !pastErr;

  const download = () => {
    const head = ["day", "strategy", "entry", "exit", "legs", "stop_loss", "target", "gross", "charges", "net", "held_min", "exit_reason", "manual"];
    const cell = (v: unknown) => {
      const t = v == null ? "" : String(v);
      return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const lines = shown.map((r) =>
      [r.day, r.name, r.t.entry_time, r.t.exit_time ?? "open", r.t.legs.map((l) => `${l.side === "buy" ? "BUY" : "SELL"} ${l.symbol} x${l.qty} ${l.entry}->${l.exit ?? "open"}`).join(" | "),
        r.t.stop_loss, r.t.target, r.t.gross, r.t.charges, r.t.net, r.t.held_min, r.t.exit_reason, r.t.manual ? "yes" : ""].map(cell).join(","),
    );
    const blob = new Blob(["\ufeff" + [head.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nifty-options-trial-history${range.from ? `-${range.from}${range.to && range.to !== range.from ? `-to-${range.to}` : ""}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card pad={false}>
      <div className="px-5 pt-5">
        <CardHeader
          icon={<HistoryIcon className="size-4" />}
          title="Trade history"
          subtitle="Every trade of every paper book, newest day first: entry, exit, each leg, stop loss, target, gross P&L, charges, net P&L, holding time and why it closed. Paper only. One day's result never picks the best strategy."
          right={
            <Button size="sm" icon={<Download className="size-4" />} disabled={!shown.length} onClick={download}>
              CSV
            </Button>
          }
        />
        <div className="flex flex-wrap items-end gap-3 pb-3">
          <div className="text-xs text-ink-3">
            Dates
            <DateRangePicker value={range} onChange={setRange} max={x?.day ?? istToday()} marked={tradeDays} label="Dates" />
          </div>
          <label className="text-xs text-ink-3">
            Strategy
            <select className={cx(inputClass, "mt-1 w-56")} value={sid} onChange={(e) => setSid(e.target.value)}>
              <option value="">All strategies</option>
              {d.strategies.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.short || s.name}
                </option>
              ))}
            </select>
          </label>
          <Segmented<"all" | "win" | "loss" | "open">
            label="Result"
            value={result}
            onChange={setResult}
            options={[
              { value: "all", label: "All" },
              { value: "win", label: "Profit" },
              { value: "loss", label: "Loss" },
              { value: "open", label: "Open" },
            ]}
          />
        </div>
      </div>
      {today.loading && !x && <Loading className="px-5 pb-5" />}
      {today.error && !x && <ErrorNote message={today.error} onRetry={today.refresh} className="mx-5 mb-5" />}
      {x && (
        <>
          <div className="grid grid-cols-2 gap-3 px-5 pb-4 sm:grid-cols-3 lg:grid-cols-6">
            <Stat
              label="Closed trades"
              value={closed.length}
              sub={`${rangeLabel(range)} · ${byDay.size} trading day${byDay.size === 1 ? "" : "s"}${shown.length > closed.length ? ` · ${shown.length - closed.length} open` : ""}`}
            />
            <Stat label="Won / lost" value={`${wins} / ${closed.length - wins}`} sub={closed.length ? `win rate ${num((100 * wins) / closed.length, 0)}%` : undefined} />
            <Stat label="Gross" value={<span className={tone(sum((t) => t.gross))}>{rupees(sum((t) => t.gross))}</span>} />
            <Stat label="Charges" value={rupees(sum((t) => t.charges))} />
            <Stat label="Net" value={<span className={tone(sum((t) => t.net))}>{rupees(sum((t) => t.net))}</span>} sub="after every charge" />
            <Stat label="Avg net a trade" value={closed.length ? <span className={tone(sum((t) => t.net))}>{rs2(sum((t) => t.net) / closed.length)}</span> : "—"} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] text-[13px] tabular-nums">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
                  <th className="py-2 pl-5 pr-3 font-medium">Entry → exit</th>
                  <th className="py-2 pr-3 font-medium">Strategy</th>
                  <th className="py-2 pr-3 font-medium">Legs (entry → exit)</th>
                  <th className="py-2 pr-3 font-medium">Stop loss</th>
                  <th className="py-2 pr-3 font-medium">Target</th>
                  <th className="py-2 pr-3 text-right font-medium">Gross</th>
                  <th className="py-2 pr-3 text-right font-medium">Charges</th>
                  <th className="py-2 pr-3 text-right font-medium">Net</th>
                  <th className="py-2 pr-3 text-right font-medium">Held</th>
                  <th className="py-2 pr-5 font-medium">Exit reason</th>
                </tr>
              </thead>
              {Array.from(byDay.entries()).map(([d0, list]) => {
                const c = list.filter((r) => !r.t.open && r.t.net != null);
                const net = c.reduce((a, r) => a + (r.t.net ?? 0), 0);
                const w = c.filter((r) => (r.t.net as number) > 0).length;
                return (
                  <tbody key={d0}>
                    <tr className="border-b border-line bg-surface-2/60">
                      <td colSpan={10} className="py-1.5 pl-5 pr-5 text-xs">
                        <span className="font-semibold text-ink">{dayText(d0)}</span>
                        <span className="text-ink-3">
                          {" "}
                          · {c.length} closed{list.length > c.length ? `, ${list.length - c.length} open` : ""} · won {w} / lost {c.length - w} · net{" "}
                        </span>
                        <span className={cx("font-medium", tone(net))}>{rupees(net)}</span>
                      </td>
                    </tr>
                    {list.map((r) => (
                      <tr
                        key={r.t.id}
                        className="cursor-pointer border-b border-line/60 align-top hover:bg-surface-2/40"
                        title="Open this trade's details"
                        onClick={() => setSel({ sid: r.sid, id: r.t.id, t: r.t })}
                      >
                        <td className="py-1.5 pl-5 pr-3 whitespace-nowrap">
                          {r.t.entry_time} → {r.t.exit_time ?? "open"}
                          {r.t.open && (
                            <div>
                              <Badge tone="accent">Open</Badge>
                            </div>
                          )}
                          {r.t.incomplete && (
                            <div>
                              <Badge tone="warn" title={r.t.incomplete}>
                                Entry not completed
                              </Badge>
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 pr-3 font-medium text-ink">{r.name}</td>
                        <td className="py-1.5 pr-3">
                          {r.t.legs.map((l) => (
                            <div key={l.symbol + l.side}>
                              {l.side === "buy" ? "BUY" : "SELL"} {l.symbol} ×{l.qty}: {num(l.entry, 2)} → {l.exit != null ? num(l.exit, 2) : l.closing ? "exit pending" : "open"}
                            </div>
                          ))}
                        </td>
                        <td className="py-1.5 pr-3 text-xs">{short(r.t.stop_loss) || "—"}</td>
                        <td className="py-1.5 pr-3 text-xs">{short(r.t.target) || "—"}</td>
                        <td className={cx("py-1.5 pr-3 text-right", tone(r.t.gross))}>{r.t.gross != null ? rs2(r.t.gross) : "—"}</td>
                        <td className="py-1.5 pr-3 text-right">{r.t.charges != null ? rs2(r.t.charges) : "—"}</td>
                        <td className={cx("py-1.5 pr-3 text-right font-medium", tone(r.t.net))}>{r.t.net != null ? rs2(r.t.net) : "—"}</td>
                        <td className="py-1.5 pr-3 text-right">{r.t.held_min != null ? `${num(r.t.held_min, 0)} min` : "—"}</td>
                        <td className="py-1.5 pr-5 text-xs">
                          {r.t.manual && (
                            <Badge tone="warn" className="mr-1">
                              Manual exit
                            </Badge>
                          )}
                          {r.t.exit_reason || (r.t.open ? "open" : "—")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                );
              })}
              {shown.length === 0 && (
                <tbody>
                  <tr>
                    <td colSpan={10} className="px-5 py-6 text-sm text-ink-3">
                      {loadingDays
                        ? "Reading the earlier days…"
                        : rows.length
                          ? `No trade ${range.from ? `on ${rangeLabel(range)}` : ""} matches these filters.`.replace("  ", " ")
                          : "No trade yet in any book."}
                    </td>
                  </tr>
                </tbody>
              )}
            </table>
          </div>
          <p className="px-5 py-3 text-xs text-ink-3">
            {loadingDays && `Reading the earlier days (${days.length - 1 - want.length} of ${days.length - 1})… `}
            {pastErr && `An earlier day could not be read (${pastErr}). `}
            Times are IST. Net is after brokerage and every statutory charge; an open trade's net is what closing it now would get. Click a trade for its details.
            Archived books (a reset or a change of rules) are listed under each strategy on the Live tab.
          </p>
        </>
      )}
      {sel && (
        <TradeDetails sid={sel.sid} id={sel.id} d={d} dayTrade={sel.t} onClose={() => setSel(null)} busy={false} />
      )}
    </Card>
  );
}

// --- trade intelligence: every trade with the market at its decision and exit (backend app/tradeintel) ---------------

/** Where the trades' full records went: the Trade intelligence page. */
function IntelLink() {
  return (
    <Card>
      <CardHeader
        icon={<BookOpen className="size-4" />}
        title="Trade journal"
        subtitle="Every trade, signal and rejected signal is kept for good with the market at its decision and exit (NIFTY, VIX, the NIFTY 50's top and bottom 5, breadth, sectors, regime, option chain, sentiment, news, global markets), with each day's results and the analysis by market condition."
        right={
          <Link to="/trade-intelligence" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm text-ink hover:bg-surface-2">
            Open Trade intelligence <ExternalLink className="size-3.5" />
          </Link>
        }
      />
    </Card>
  );
}
