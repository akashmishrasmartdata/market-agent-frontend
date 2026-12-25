// Strategies the auto trader follows: the built-in ones and the user's own, written as rules (a visual builder or JSON)
// or described in words (Claude writes the rules, the code checks them). Each can be backtested on past Upstox bars,
// paused, edited, and every version is kept to compare and restore. No code runs from a strategy: only checked rules.
import { BookOpen, Check, ChevronRight, FlaskConical, History, Lock, Pause, Play, Plus, RotateCcw, Save, Sparkles, Trash2, Wand2, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AtpsCard } from "../components/atps";
import { ContributionPanel, ModesEditor } from "../components/intelligence";
import { useFeedback } from "../components/feedback";
import { Toggle, istDateTime, pnlTone, rText, rs } from "../components/trading";
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Notice, PageHeader, Segmented, Stat, Switch, Tabs, cx, inputClass } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { desk, type LiveVsBacktestRow, type PaperCheck } from "../lib/desk";
import { pct } from "../lib/format";
import { useApi } from "../lib/hooks";
import { NIFTY_OPTIONS_ID } from "../lib/niftyOptions";
import type { BacktestScore, IndexId, IndicatorCatalog, IndicatorInfo, StrategyDef, StrategyMarkets, StrategyVersion, TradingStrategy } from "../lib/types";

type View = { kind: "detail"; id: string } | { kind: "edit"; id: string | null; definition: StrategyDef; source: "user" | "words"; notes?: string } | { kind: "words" } | null;

const TRIAL_UNIVERSE: Record<string, string> = { nifty50: "Nifty 50 stocks", nifty100: "Nifty 100 stocks", nifty200: "Nifty 200 stocks", gem: "US funds (IVV, VEU, BND)" };

const SOURCE: Record<string, string> = { builtin: "Built-in", user: "Yours", words: "From your words" };
const VERDICT: Record<string, { label: string; tone: "up" | "down" | "neutral" | "warn" | "accent" }> = {
  validated: { label: "Validated", tone: "up" },
  losing: { label: "Losing", tone: "down" },
  unproven: { label: "Unproven", tone: "warn" },
  too_few: { label: "Too few trades", tone: "neutral" },
  "not tested": { label: "Not tested", tone: "neutral" },
  "live only": { label: "Live only", tone: "accent" },
};
const compact = inputClass.replace("w-full ", "");
const verdictOf = (v: string) => VERDICT[v] || { label: v, tone: "neutral" as const };
const RULE_LABEL: Record<string, string> = {
  buy_when: "Buy when",
  sell_short_when: "Sell short when",
  exit_long_when: "Exit a long when",
  exit_short_when: "Exit a short when",
  stop: "Stop-loss",
  target: "Target",
  trailing: "Trailing stop",
  hold: "Holding time",
  book: "Its book",
};
const INSTR: Record<string, string> = { stocks: "Nifty 500 stocks", index: "Nifty / Bank Nifty", both: "stocks and index" };

export default function Strategies() {
  const list = useApi(() => api.strategies(), []);
  const catalog = useApi(() => api.indicators(), []);
  const checks = useApi(() => desk.liveVsBacktest(), []);
  const checkOf = (id: string) => checks.data?.strategies.find((c) => c.strategy === id);
  const [params] = useSearchParams();
  const [view, setView] = useState<View>(() => (params.get("open") ? { kind: "detail", id: params.get("open")! } : null));
  const [showCatalog, setShowCatalog] = useState(false);
  const [group, setGroup] = useState<"all" | "builtin" | "trial" | "library" | "yours">("all");
  const single = !!list.data?.single_strategy;
  const tradesWith = list.data?.trades_with || [];
  const atps = useApi(() => api.atps(), [single], single);
  const all = list.data?.strategies || [];
  // A single-strategy server: the switched-on ones first, the rest after (kept to read and backtest, not traded).
  const items = single ? [...all.filter((s) => tradesWith.includes(s.id)), ...all.filter((s) => !tradesWith.includes(s.id))] : all;
  // The predefined library (Market intelligence page) apart from the other built-ins; the selected one always shown.
  const inGroup = (s: TradingStrategy) =>
    group === "all" ||
    (group === "library" && !!s.library) ||
    (group === "trial" && !!s.own_book) ||
    (group === "builtin" && s.source === "builtin" && !s.library?.template && !s.own_book) ||
    (group === "yours" && s.source !== "builtin");
  const shownItems = items.filter((s) => inGroup(s) || (view?.kind === "detail" && view.id === s.id));
  const onNow = items.filter((s) => tradesWith.includes(s.id));
  const gate = !!list.data?.validated_gate;
  const paperNow = onNow.filter((s) => s.governance?.mode === "paper");
  const shadowNow = onNow.filter((s) => s.governance?.mode === "shadow");
  const trialNow = onNow.filter((s) => s.own_book);
  const selected = view?.kind === "detail" ? items.find((s) => s.id === view.id) : undefined;
  const sw = useStrategySwitch(() => {
    list.refresh();
    if (single) atps.refresh();
  }, gate);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Strategies"
        subtitle="The rules the auto trader follows. Built-in ones and your own, written as rules or in plain words; each is backtested on past bars before it counts as validated."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Button icon={<BookOpen className="size-4" />} onClick={() => setShowCatalog(true)}>
              Indicators
            </Button>
            <Button icon={<Plus className="size-4" />} onClick={() => setView({ kind: "edit", id: null, definition: blankStrategy(), source: "user" })}>
              Build with rules
            </Button>
            <Button variant="primary" icon={<Sparkles className="size-4" />} onClick={() => setView({ kind: "words" })}>
              Describe in words
            </Button>
          </div>
        }
      />
      {list.loading && !list.data && <Loading />}
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}
      {single && list.data && (
        <Notice tone={paperNow.length || shadowNow.length || trialNow.length ? "accent" : "warn"} icon={<Lock className="size-4" />}>
          {gate ? (
            <>
              The auto trader reads only the strategies you switch on. Of those, only an approved version of the master strategy (ATPS) paper-trades on its
              own; every other one is <span className="font-medium text-ink">watched in shadow only</span>: its signals go through every check and the
              would-be trades are recorded on its Shadow tab, nothing is placed. Real-money trading is off.{" "}
            </>
          ) : (
            <>Only the strategies you switch on trade: one or several, on paper, within the risk limits. </>
          )}
          {onNow.length ? (
            <>
              {paperNow.length > 0 && (
                <>
                  Paper trading: <span className="font-medium text-ink">{paperNow.map((s) => s.name).join(", ")}</span>.{" "}
                </>
              )}
              {shadowNow.length > 0 && (
                <>
                  Shadow only: <span className="font-medium text-ink">{shadowNow.map((s) => s.name).join(", ")}</span>.{" "}
                </>
              )}
              {trialNow.length > 0 && (
                <>
                  In the strategy trial (each in its own paper book): <span className="font-medium text-ink">{trialNow.map((s) => s.name).join(", ")}</span>,{" "}
                  <Link to="/trial" className="text-accent underline">
                    see the leaderboard
                  </Link>
                  .{" "}
                </>
              )}
              {!paperNow.length && <span className="font-medium text-ink">No strategy paper-trades in the auto trader now, so it opens no trades.</span>}
            </>
          ) : (
            <span className="font-medium text-ink">None is on now, so the auto trader takes no new trades.</span>
          )}{" "}
          A switched-off strategy stays here to read and backtest; no strategy is switched on, approved or changed by itself.
        </Notice>
      )}
      {list.data && (
        <div className="grid gap-5 xl:grid-cols-[minmax(320px,400px)_1fr]">
          <div className="space-y-2">
            <Segmented
              size="sm"
              value={group}
              onChange={setGroup}
              label="Which strategies"
              options={[
                { value: "all", label: `All ${items.length}` },
                { value: "builtin", label: "Built-in" },
                ...(items.some((s) => s.own_book)
                  ? [{ value: "trial" as const, label: "Strategy trial", title: "The eleven published strategies, each in its own ₹10 lakh paper book (Strategy trial page)" }]
                  : []),
                ...(items.some((s) => s.library)
                  ? [{ value: "library" as const, label: "Library", title: "The predefined strategy library (Market intelligence page): switched off, research only" }]
                  : []),
                { value: "yours", label: "Yours" },
              ]}
            />
            {shownItems.map((s) => (
              <StrategyItem
                key={s.id}
                s={s}
                check={checkOf(s.id)}
                trades={single ? tradesWith.includes(s.id) : null}
                active={view?.kind === "detail" && view.id === s.id}
                onClick={() => setView({ kind: "detail", id: s.id })}
                onSwitch={single ? (on) => sw.flip(s, on) : undefined}
                switching={sw.busy === s.id}
              />
            ))}
          </div>
          <div className="min-w-0">
            {!view && single && atps.data && (
              <Card>
                <AtpsCard info={atps.data} />
              </Card>
            )}
            {!view && !single && (
              <Card>
                <Empty title="Pick a strategy" icon={<FlaskConical className="size-5" />}>
                  See its rules, backtest it on past bars, compare its versions, or write a new one. The auto trader uses the ones switched on in its settings.
                </Empty>
              </Card>
            )}
            {view?.kind === "detail" && selected && (
              <StrategyDetail
                key={selected.id}
                s={selected}
                check={checkOf(selected.id)}
                minTrades={checks.data?.min_trades ?? 10}
                single={single}
                onSwitch={(on) => sw.flip(selected, on)}
                switching={sw.busy === selected.id}
                onEdit={() => setView({ kind: "edit", id: selected.id, definition: selected.definition, source: selected.source === "words" ? "words" : "user" })}
                onChanged={() => {
                  list.refresh();
                  checks.refresh();
                }}
                onDeleted={() => {
                  setView(null);
                  list.reload();
                }}
                onOpen={(id) => {
                  list.reload();
                  setView({ kind: "detail", id });
                }}
              />
            )}
            {view?.kind === "words" && <FromWords onDrafted={(definition, notes) => setView({ kind: "edit", id: null, definition, source: "words", notes })} onCancel={() => setView(null)} />}
            {view?.kind === "edit" && (
              <StrategyEditor
                key={view.id || "new"}
                id={view.id}
                initial={view.definition}
                source={view.source}
                notes={view.notes}
                catalog={catalog.data}
                onCancel={() => setView(view.id ? { kind: "detail", id: view.id } : null)}
                onSaved={(s) => {
                  list.reload();
                  setView({ kind: "detail", id: s.id });
                }}
              />
            )}
          </div>
        </div>
      )}
      {showCatalog && <CatalogDrawer catalog={catalog.data} error={catalog.error} onClose={() => setShowCatalog(false)} />}
    </div>
  );
}

/** Whether switching it on would only watch it in shadow (the validated-strategy gate: not an approved master version). */
const shadowOnly = (s: TradingStrategy, gate: boolean) => gate && s.governance?.status !== "approved";

const GOV_LABEL: Record<string, string> = {
  approved: "approved",
  failed: "validation failed",
  unvalidated: "not validated",
  not_master: "not the master strategy",
};

/** The On / Off switch of a strategy (single-strategy server): switching on one that may not paper-trade on its own asks
 *  first, in the page's own dialog. */
function useStrategySwitch(onChanged: () => void, gate: boolean) {
  const { toast, confirm } = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  const flip = async (s: TradingStrategy, on: boolean) => {
    if (on && s.switch_refusal) {
      toast(`${s.name} cannot trade: ${s.switch_refusal}.`, "error");
      return;
    }
    let sure = false;
    const trialOne = !!s.own_book; // the strategy trial's own paper book: no gate, no half size, never the auto trader
    if (on && !trialOne && shadowOnly(s, gate)) {
      sure = await confirm({
        title: `Watch “${s.name}” in shadow?`,
        body: (
          <>
            It may not paper-trade on its own ({GOV_LABEL[s.governance?.status || "unvalidated"]}): only an approved version of the master strategy (or of NIFTY Options 5-Layer, after its own shadow validation) does.
            Switched on, it is watched in shadow only: every signal goes through every check and its would-be trade is recorded on its Shadow tab. No trade is
            placed, on paper or real. You can switch it off at any time.
          </>
        ),
        confirmLabel: "Watch in shadow",
      });
      if (!sure) return;
    } else if (on && !trialOne && !gate && !s.validated) {
      sure = await confirm({
        title: `Switch on “${s.name}”?`,
        body: (
          <>
            Its backtest has not validated it (verdict: {verdictOf(s.verdict).label.toLowerCase()}). Switched on, it paper-trades at half size, within the risk
            limits, and the trades are on the Auto trader page. You can switch it off at any time.
          </>
        ),
        confirmLabel: "Switch on",
      });
      if (!sure) return;
    }
    setBusy(s.id);
    try {
      await api.switchStrategy(s.id, on, sure);
      onChanged();
      toast(
        on
          ? trialOne
            ? `${s.name} is on: its ₹10 lakh paper book in the strategy trial starts at the next run after 15:45 IST.`
            : shadowOnly(s, gate)
            ? `${s.name} is on, in shadow only: its signals are checked and the would-be trades recorded, none placed.`
            : `${s.name} is on: the auto trader takes its trades, on paper.`
          : `${s.name} is off: it opens no new trades. A position it holds still closes by its own exit rules.`,
        "ok",
      );
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  return { flip, busy };
}

const switchLabel = (s: TradingStrategy, on: boolean) =>
  !on && s.switch_refusal ? `${s.name} cannot trade: ${s.switch_refusal}` : on ? `${s.name} is on: switch it off` : `${s.name} is off: switch it on to trade it`;

function StrategyItem({
  s,
  check,
  trades,
  active,
  onClick,
  onSwitch,
  switching,
}: {
  s: TradingStrategy;
  check?: LiveVsBacktestRow;
  trades?: boolean | null;
  active: boolean;
  onClick: () => void;
  onSwitch?: (on: boolean) => void;
  switching?: boolean;
}) {
  const v = verdictOf(s.verdict);
  const bt = s.backtest;
  return (
    <div className={cx("flex items-start gap-3 rounded-xl border bg-surface p-3 transition-colors", active ? "border-accent ring-1 ring-accent" : "border-line hover:border-[var(--axis)]")}>
      <button onClick={onClick} className="min-w-0 flex-1 text-left">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-ink">{s.name}</span>
          {s.library && <Badge title={`${s.library.concept}: ${s.library.title}`}>{s.library.code}</Badge>}
          {trades === true &&
            (s.own_book ? (
              <Badge tone="accent" title={s.governance?.why}>
                Strategy trial
              </Badge>
            ) : s.governance?.mode === "shadow" ? (
              <Badge tone="warn" title={s.governance.why}>
                Shadow only
              </Badge>
            ) : (
              <Badge tone="up">Paper trading</Badge>
            ))}
          {trades == null && s.status === "paused" && <Badge tone="warn">Paused</Badge>}
          {s.error && <Badge tone="down">Broken</Badge>}
          {check?.live.verdict === "worse" && (
            <Badge tone="down" title={check.live.why}>
              Paper below backtest
            </Badge>
          )}
        </div>
        <div className="mt-0.5 text-xs text-ink-3">
          {SOURCE[s.source]} · {s.timeframe} · {s.own_book ? `${TRIAL_UNIVERSE[s.trial?.universe || "nifty50"]}, own paper book` : marketsText(s) || INSTR[s.instruments] || s.instruments} · {s.direction === "both" ? "long and short" : `${s.direction} only`}
        </div>
        {(bt?.trades || s.live) && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-ink-2">
            {!!bt?.trades && (
              <span>
                Backtest: {bt.trades} trades · <span className={cx("num", pnlTone(bt.avg_r))}>{rText(bt.avg_r)}</span> a trade
              </span>
            )}
            {s.live && (
              <span>
                Paper: {s.live.trades} trades · <span className={cx("num", pnlTone(s.live.avg_r))}>{rText(s.live.avg_r)}</span>
              </span>
            )}
          </div>
        )}
      </button>
      <div className="flex shrink-0 flex-col items-end gap-2">
        {s.own_book ? <Badge title="Backtested before the trial: the Strategy trial page">Trial</Badge> : <Badge tone={v.tone}>{v.label}</Badge>}
        {onSwitch && <Switch on={!!trades} onChange={onSwitch} label={switchLabel(s, !!trades)} disabled={switching || (!trades && !!s.switch_refusal)} />}
      </div>
    </div>
  );
}

/** Where a strategy trades, in a few words: "NIFTY, BANKNIFTY", "All indices", "All Nifty 500 stocks", "3 stocks". */
function marketsText(s: TradingStrategy): string | null {
  const m = s.markets;
  if (!m || s.definition?.holding === "swing") return null;
  const parts: string[] = [];
  if (s.instruments !== "stocks") parts.push(m.index === "all" ? "All indices" : m.index.join(", "));
  if (s.instruments !== "index") parts.push(m.stocks === "all" ? "All Nifty 500 stocks" : m.stocks.length <= 3 ? m.stocks.join(", ") : `${m.stocks.length} stocks`);
  return parts.join(" · ");
}

/** The owner's choice of where a strategy trades: one index or several (or all of them), and every Nifty 500 stock or
 *  only the ones picked. The live traders read it at their next scan; backtests and replays keep the standard set. */
function WhereItTrades({ s, onSaved }: { s: TradingStrategy; onSaved: () => void }) {
  const { toast } = useFeedback();
  const [open, setOpen] = useState(false);
  const info = useApi(() => api.markets(), [], open);
  const m: StrategyMarkets = s.markets || { index: ["NIFTY", "BANKNIFTY"], stocks: "all" };
  const [idx, setIdx] = useState<IndexId[] | "all">(m.index);
  const [stk, setStk] = useState<string[] | "all">(m.stocks);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const wantsIndex = s.instruments !== "stocks";
  const wantsStocks = s.instruments !== "index";
  const d = info.data;
  const allIds = d?.indices.map((x) => x.id) || [];
  const max = d?.max_stocks ?? 50;
  const picked = stk === "all" ? [] : stk;
  const needle = q.trim().toUpperCase();
  const matches = !d || !needle ? [] : d.stocks.filter((x) => !picked.includes(x.symbol) && (x.symbol.startsWith(needle) || x.name.toUpperCase().includes(needle))).slice(0, 8);
  const nameOf = (sym: string) => d?.stocks.find((x) => x.symbol === sym)?.name;

  const start = () => {
    setIdx(m.index);
    setStk(m.stocks);
    setQ("");
    setOpen(true);
  };
  const flipIndex = (id: IndexId) => {
    if (idx === "all") return;
    setIdx(idx.includes(id) ? idx.filter((x) => x !== id) : allIds.filter((x) => x === id || idx.includes(x)));
  };
  const save = async () => {
    if (wantsIndex && idx !== "all" && !idx.length) return toast("Choose at least one index, or All indices.", "error");
    if (wantsStocks && stk !== "all" && !stk.length) return toast("Pick at least one stock, or choose All Nifty 500 stocks.", "error");
    setBusy(true);
    try {
      const r = await api.setStrategyMarkets(s.id, { ...(wantsIndex ? { index: idx } : {}), ...(wantsStocks ? { stocks: stk } : {}) });
      const where = (marketsText(r) || "as chosen").replace(/(^|· )All /g, "$1all ");
      toast(`Saved: ${s.name} trades ${where}.${s.trading ? " The trader uses it from its next scan." : ""}`, "ok");
      setOpen(false);
      onSaved();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  if (s.own_book)
    return (
      <div className="mx-5 mt-4 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink-2">
        Trades on: <span className="font-medium text-ink">{TRIAL_UNIVERSE[s.trial?.universe || "nifty50"]}</span>
        <span className="text-ink-3"> (set by its published rules; the strategy trial's own paper book)</span>
      </div>
    );

  if (s.id === NIFTY_OPTIONS_ID)
    return (
      <div className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm">
        <span className="text-ink-2">
          Trades on: <span className="font-medium text-ink">NIFTY options only</span>
          <span className="text-ink-3"> (Layer 4 picks the contract: at the money or one strike in the money)</span>
        </span>
        <Link to="/nifty-options">
          <Button size="sm">See the five layers</Button>
        </Link>
      </div>
    );

  if (!open)
    return (
      <div className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm">
        <span className="text-ink-2">
          Trades on: <span className="font-medium text-ink">{marketsText(s)}</span>
          {wantsIndex && <span className="text-ink-3"> (an index signal buys its at-the-money call or put)</span>}
        </span>
        <Button size="sm" onClick={start}>
          Choose where it trades
        </Button>
      </div>
    );

  return (
    <div className="mx-5 mt-4 space-y-4 rounded-lg border border-accent bg-surface p-4 text-sm">
      {info.loading && !d && <Loading />}
      {info.error && <ErrorNote message={info.error} onRetry={info.reload} />}
      {d && wantsIndex && (
        <div>
          <div className="mb-2 font-medium text-ink">Indices</div>
          <label className="mb-2 flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={idx === "all"} onChange={(e) => setIdx(e.target.checked ? "all" : [...allIds])} />
            <span className="font-medium text-ink">All indices ({allIds.length})</span>
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            {d.indices.map((x) => {
              const on = idx === "all" || idx.includes(x.id);
              return (
                <label key={x.id} className={cx("flex items-start gap-2 rounded-md border p-2", on ? "border-accent bg-accent-soft" : "border-line", idx === "all" ? "opacity-80" : "cursor-pointer")}>
                  <input type="checkbox" className="mt-0.5" checked={on} disabled={idx === "all"} onChange={() => flipIndex(x.id)} />
                  <span className="min-w-0">
                    <span className="font-medium text-ink">{x.id}</span> <span className="text-ink-2">{x.name}</span>
                    <span className="block text-xs text-ink-3">
                      {x.exchange} · {x.options} · {x.future ? `futures ${x.future.contract}, lot ${x.future.lot_size}` : "no futures contract found today, so it cannot trade today"}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-ink-3">
            An index signal buys its at-the-money call (CE) or put (PE); its futures give the volume and VWAP the rules read. {d.not_tradable}
          </p>
        </div>
      )}
      {d && wantsStocks && (
        <div>
          <div className="mb-2 font-medium text-ink">Stocks</div>
          <Segmented<"all" | "some">
            value={stk === "all" ? "all" : "some"}
            onChange={(v) => setStk(v === "all" ? "all" : [])}
            options={[
              { value: "all", label: "All Nifty 500 stocks" },
              { value: "some", label: "Only the stocks I pick" },
            ]}
            label="Stocks"
          />
          {stk === "all" ? (
            <p className="mt-2 text-xs text-ink-3">Every Nifty 500 stock: each minute the scanner picks the most active ones, and the strategy checks those.</p>
          ) : (
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {picked.map((sym) => (
                  <span key={sym} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 py-0.5 pl-2.5 pr-1 text-xs text-ink" title={nameOf(sym)}>
                    {sym}
                    <button type="button" aria-label={`Remove ${sym}`} className="rounded-full p-0.5 text-ink-3 hover:text-ink" onClick={() => setStk(picked.filter((x) => x !== sym))}>
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
                {!picked.length && <span className="text-xs text-ink-3">No stock picked yet.</span>}
              </div>
              <input
                className={inputClass}
                placeholder={picked.length >= max ? `At most ${max} stocks` : "Search the Nifty 500 by symbol or name"}
                value={q}
                disabled={picked.length >= max}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Search the Nifty 500"
              />
              {!!matches.length && (
                <div className="divide-y divide-line rounded-md border border-line">
                  {matches.map((x) => (
                    <button
                      key={x.symbol}
                      type="button"
                      className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-surface-2"
                      onClick={() => {
                        setStk([...picked, x.symbol]);
                        setQ("");
                      }}
                    >
                      <span>
                        <span className="font-medium text-ink">{x.symbol}</span> <span className="text-ink-2">{x.name}</span>
                      </span>
                      <span className="text-xs text-ink-3">{x.industry}</span>
                    </button>
                  ))}
                </div>
              )}
              {needle && !matches.length && <p className="text-xs text-ink-3">No Nifty 500 stock matches “{q.trim()}”.</p>}
              <p className="text-xs text-ink-3">
                {picked.length} of {max} picked. The strategy checks only these, every minute.
              </p>
            </div>
          )}
        </div>
      )}
      {d && (
        <p className="text-xs text-ink-3">The live traders use this from their next scan. Backtests and replays keep the standard set (NIFTY and BANKNIFTY; 10 large stocks).</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={<Check className="size-4" />} busy={busy} disabled={!d} onClick={save}>
          Save
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

// --- one strategy -----------------------------------------------------------------------------------------------------

function RulesList({ rules }: { rules: Record<string, string | null> | null }) {
  if (!rules) return null;
  return (
    <dl className="divide-y divide-line">
      {Object.entries(RULE_LABEL).map(([k, label]) =>
        rules[k] ? (
          <div key={k} className="grid gap-1 py-2 sm:grid-cols-[150px_1fr]">
            <dt className="text-[13px] text-ink-2">{label}</dt>
            <dd className="text-sm text-ink">{rules[k]}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}

function StrategyDetail({
  s,
  check,
  minTrades,
  single,
  onSwitch,
  switching,
  onEdit,
  onChanged,
  onDeleted,
  onOpen,
}: {
  s: TradingStrategy;
  check?: LiveVsBacktestRow;
  minTrades: number;
  single: boolean;
  onSwitch: (on: boolean) => void;
  switching: boolean;
  onEdit: () => void;
  onChanged: () => void;
  onDeleted: () => void;
  onOpen: (id: string) => void;
}) {
  const { toast, confirm } = useFeedback();
  const [tab, setTab] = useState<"rules" | "backtest" | "versions" | "intelligence" | "shadow">("rules");
  const [days, setDays] = useState<number | "">("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<BacktestScore | null>(null);
  const v = verdictOf(s.verdict);

  const backtest = async () => {
    setRunning(true);
    setTab("backtest");
    try {
      const r = await api.backtest(s.id, days ? { days: Number(days) } : {});
      setResult(r);
      onChanged();
      toast(
        r.saved === false
          ? `Backtest done: ${verdictOf(r.verdict).label.toLowerCase()}. Its verdict was not saved: this test is shorter than the usual one.`
          : `Backtest done: ${verdictOf(r.verdict).label.toLowerCase()}.`,
        "ok",
      );
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setRunning(false);
    }
  };
  const act = async (action: "pause" | "activate" | "reset") => {
    if (action === "reset") {
      const ok = await confirm({ title: `Reset “${s.name}”?`, body: "Its rules go back to the built-in ones. The current rules stay in its versions.", confirmLabel: "Reset" });
      if (!ok) return;
    }
    try {
      await api.strategyAction(s.id, action);
      onChanged();
      toast(action === "pause" ? "Paused: the auto trader does not use it until switched on." : action === "activate" ? "Switched on." : "Reset to the built-in rules.", "ok");
    } catch (e) {
      toast(friendlyError(e), "error");
    }
  };
  const remove = async () => {
    const ok = await confirm({ title: `Delete “${s.name}”?`, body: "Its rules and versions are deleted. Trades already made with it stay.", confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await api.deleteStrategy(s.id);
      toast("Strategy deleted.", "ok");
      onDeleted();
    } catch (e) {
      toast(friendlyError(e), "error");
    }
  };

  return (
    <Card pad={false}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-ink">{s.name}</h2>
            {!s.own_book && <Badge tone={v.tone}>{v.label}</Badge>}
            {single
              ? s.trading &&
                (s.own_book ? (
                  <Badge tone="accent" title={s.governance?.why}>
                    Strategy trial
                  </Badge>
                ) : s.governance?.mode === "shadow" ? (
                  <Badge tone="warn" title={s.governance.why}>
                    Shadow only
                  </Badge>
                ) : (
                  <Badge tone="up">Paper trading</Badge>
                ))
              : s.status === "paused" && <Badge tone="warn">Paused</Badge>}
            <Badge>{SOURCE[s.source]}</Badge>
            {s.library && <Badge title={`${s.library.concept}: ${s.library.title}`}>{s.library.code}</Badge>}
            {s.version && <Badge>v{s.version}</Badge>}
          </div>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">{s.description || "No description."}</p>
          <div className="mt-1 text-xs text-ink-3">
            {s.timeframe} bars · {s.own_book ? `the ${TRIAL_UNIVERSE[s.trial?.universe || "nifty50"]}, in its own paper book` : INSTR[s.instruments] || s.instruments} · {s.direction === "both" ? "long and short" : `${s.direction} only`}
            {!single && s.status_note ? ` · ${s.status_note}` : ""}
          </div>
          {single && !s.trading && s.switch_refusal && <div className="mt-1 text-xs text-ink-3">It cannot be switched on: {s.switch_refusal}.</div>}
          {single && s.governance && <div className="mt-1 max-w-2xl text-xs text-ink-3">{s.governance.why}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {single && (
            <span className="mr-1 inline-flex items-center gap-2 text-sm text-ink" title={switchLabel(s, !!s.trading)}>
              <Switch on={!!s.trading} onChange={onSwitch} label={switchLabel(s, !!s.trading)} disabled={switching || (!s.trading && !!s.switch_refusal)} />
              {s.trading ? (s.own_book ? "On, in the trial" : s.governance?.mode === "shadow" ? "On, shadow only" : "Trading") : "Off"}
            </span>
          )}
          <Button icon={<Wand2 className="size-4" />} onClick={onEdit}>
            Edit
          </Button>
          {single ? null : s.status === "paused" ? (
            <Button icon={<Play className="size-4" />} onClick={() => act("activate")}>
              Switch on
            </Button>
          ) : (
            <Button icon={<Pause className="size-4" />} onClick={() => act("pause")}>
              Pause
            </Button>
          )}
          {s.source === "builtin" ? (
            <Button variant="ghost" icon={<RotateCcw className="size-4" />} onClick={() => act("reset")}>
              Reset
            </Button>
          ) : (
            <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={remove}>
              Delete
            </Button>
          )}
        </div>
      </div>
      {s.error && (
        <Notice tone="down" className="mx-5 mt-4">
          These rules no longer pass the check: {s.error}. Edit them, or restore an earlier version.
        </Notice>
      )}
      {s.live_only && (
        <Notice tone="accent" className="mx-5 mt-4">
          It uses live-only facts (AI models, news, market breadth or the order book), which past bars do not have: it cannot be backtested, only paper-tested.
        </Notice>
      )}
      {s.own_book && (
        <Notice tone="accent" className="mx-5 mt-4">
          One of the strategy trial's eleven, on its published rules: switched on, it trades only in its own ₹10 lakh paper book ({TRIAL_UNIVERSE[s.trial?.universe || "nifty50"]}),
          checked once a day after 15:45 IST{s.trial?.kind === "bollinger_5m" ? " by replaying the day's 5-minute bars" : ""}. Its stops, targets and exits are the
          ones its source publishes, listed below{s.trial?.pending?.length ? "; what could not be checked against the source is on the Strategy trial page" : ""}. A signal at
          a day's close is filled at the next session's open, as a real order would be. When its rules change it is switched off and its book is archived, never
          dropped. The auto trader never trades it and no real order is sent. Its results and its backtests before the trial are on the{" "}
          <Link to="/trial" className="text-accent underline">
            Strategy trial page
          </Link>
          .
        </Notice>
      )}
      {s.markets && s.definition?.holding !== "swing" && <WhereItTrades key={s.id} s={s} onSaved={onChanged} />}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "rules", label: "Rules" },
            ...(s.own_book ? [] : [{ value: "backtest" as const, label: "Backtest" }]),
            { value: "versions", label: "Versions" },
            ...(s.own_book ? [] : [{ value: "intelligence" as const, label: "Market intelligence" }]),
            ...(single && !s.own_book ? [{ value: "shadow" as const, label: "Shadow" }] : []),
          ]}
        />
        {!s.live_only && !s.own_book && (
          <div className="flex items-center gap-2">
            <select aria-label="Days of history" className={cx(compact, "w-36")} value={days} onChange={(e) => setDays(e.target.value ? Number(e.target.value) : "")}>
              <option value="">Usual period</option>
              {[10, 20, 30, 60, 120, 250].map((d) => (
                <option key={d} value={d}>
                  Last {d} days
                </option>
              ))}
            </select>
            <Button variant="primary" icon={<FlaskConical className="size-4" />} busy={running} onClick={backtest}>
              Backtest
            </Button>
          </div>
        )}
      </div>
      <div className="px-5 py-4">
        {tab === "rules" && (
          <>
            <RulesList rules={s.rules} />
            {s.live && (
              <div className="mt-4 rounded-lg bg-surface-2 p-3 text-sm text-ink-2">
                In paper trading: {s.live.trades} trades, won {pct(s.live.win_rate, 0)}, average <span className={cx("num font-medium", pnlTone(s.live.avg_r))}>{rText(s.live.avg_r)}</span>.
              </div>
            )}
          </>
        )}
        {tab === "backtest" && !running && check && (check.live.trades > 0 || check.replay.trades > 0) && <LiveCheck row={check} minTrades={minTrades} />}
        {tab === "backtest" &&
          (running ? (
            <Loading label="Backtesting on past bars: loading them from Upstox and trading them bar by bar…" />
          ) : result || s.backtest ? (
            <BacktestView r={(result || s.backtest)!} fresh={!!result} />
          ) : (
            <Empty title="Not backtested yet">{s.live_only ? "It uses live-only facts, so only paper trading can test it." : "Run a backtest to see how these rules did on past bars, after charges."}</Empty>
          ))}
        {tab === "versions" && <Versions s={s} onRestored={onChanged} />}
        {tab === "intelligence" && (
          <div className="space-y-8">
            <ModesEditor s={s} onSaved={(copy) => (copy ? onOpen(copy.id) : onChanged())} />
            <div>
              <h3 className="mb-2 text-sm font-semibold text-ink">Feature contribution</h3>
              <ContributionPanel s={s} />
            </div>
          </div>
        )}
        {tab === "shadow" && <ShadowPanel s={s} />}
      </div>
    </Card>
  );
}

/** Shadow monitoring: the would-be trades of a strategy switched on without permission to paper-trade, kept apart from
 *  the paper portfolio (followed to their outcome at the session's end). */
function ShadowPanel({ s }: { s: TradingStrategy }) {
  const rec = useApi(() => api.strategyShadow(s.id), [s.id]);
  if (rec.loading && !rec.data) return <Loading />;
  if (rec.error) return <ErrorNote message={rec.error} onRetry={rec.reload} />;
  const sum = rec.data?.summary;
  const rows = rec.data?.trades || [];
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-ink-2">
        {s.governance?.why || "Its would-be trades while it was watched in shadow."} Each would-be trade went through every check a paper trade does; it is followed to its
        stop, target or time limit on the 1-minute bars after the session. None was placed.
      </p>
      {!sum?.trades ? (
        <Empty title="No would-be trades yet">
          {s.trading ? "Switched on, its signals are recorded here after each session." : "Switch it on to watch it in shadow: nothing is traded."}
        </Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <Stat label="Would-be trades" value={sum.trades} sub={`${sum.sessions} sessions`} />
            <Stat label="Won" value={pct(sum.win_rate, 0)} />
            <Stat label="Average, after costs" value={<span className={pnlTone(sum.avg_net_r)}>{rText(sum.avg_net_r)}</span>} />
            <Stat label="Total, after costs" value={<span className={pnlTone(sum.total_net_r)}>{rText(sum.total_net_r)}</span>} />
            <Stat label="Profit factor" value={sum.profit_factor == null ? "—" : sum.profit_factor.toFixed(2)} />
          </div>
          <p className="text-xs text-ink-3">{sum.note}</p>
          <div className="table-wrap">
            <table className="w-full text-left text-sm" style={{ minWidth: 640 }}>
              <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
                <tr>
                  <th className="px-3 py-2 font-medium">Day</th>
                  <th className="px-3 py-2 font-medium">Symbol</th>
                  <th className="px-3 py-2 font-medium">Side</th>
                  <th className="px-3 py-2 font-medium">Version</th>
                  <th className="px-3 py-2 font-medium">Exit</th>
                  <th className="px-3 py-2 text-right font-medium">Result</th>
                  <th className="px-3 py-2 text-right font-medium">Costs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((t, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2">{t.day}</td>
                    <td className="px-3 py-2 font-medium text-ink">{t.symbol}</td>
                    <td className="px-3 py-2">{t.side}</td>
                    <td className="px-3 py-2">{t.version ? `v${t.version}` : "—"}</td>
                    <td className="px-3 py-2">{t.exit_reason || "—"}</td>
                    <td className={cx("num px-3 py-2 text-right", pnlTone(t.r))}>{rText(t.r)}</td>
                    <td className="num px-3 py-2 text-right text-ink-2">{t.cost_r == null ? "—" : rText(-t.cost_r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// --- paper trading against the backtest ---------------------------------------------------------------------------------

const CHECK: Record<PaperCheck["verdict"], { label: string; tone: "up" | "down" | "neutral" | "warn" }> = {
  worse: { label: "Worse than the backtest", tone: "down" },
  better: { label: "Better than the backtest", tone: "up" },
  in_line: { label: "In line with the backtest", tone: "up" },
  too_few: { label: "Too few trades to compare", tone: "neutral" },
  no_backtest: { label: "No backtest of these rules", tone: "neutral" },
};

function range(c?: (number | null)[] | null) {
  return c && c[0] !== null && c[0] !== undefined && c[1] !== null && c[1] !== undefined ? `90%: ${rText(c[0])} to ${rText(c[1])}` : undefined;
}

function LiveCheck({ row, minTrades }: { row: LiveVsBacktestRow; minTrades: number }) {
  const c = CHECK[row.live.verdict];
  const bt = row.backtest;
  return (
    <div className="mb-5 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-ink">
        Paper trading against this backtest <Badge tone={c.tone}>{c.label}</Badge>
      </div>
      <p className="mt-1 text-xs text-ink-2">{row.live.why}</p>
      <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Stat label="Backtest" value={<span className={pnlTone(bt?.avg_r)}>{rText(bt?.avg_r ?? null)}</span>} sub={bt?.trades ? `${bt.trades} trades · ${range(bt.ci90) || "a trade"}` : "not backtested"} />
        <Stat
          label="Paper trading"
          value={<span className={pnlTone(row.live.avg_r)}>{rText(row.live.avg_r)}</span>}
          sub={row.live.trades ? `${row.live.trades} trades · won ${pct(row.live.win_rate || 0, 0)}${range(row.live.ci90) ? ` · ${range(row.live.ci90)}` : ""}` : "no trades yet"}
        />
        <Stat
          label="Replays"
          value={<span className={pnlTone(row.replay.avg_r)}>{rText(row.replay.avg_r)}</span>}
          sub={row.replay.trades ? `${row.replay.trades} trades · ${CHECK[row.replay.verdict].label.toLowerCase()}` : "no replayed trades"}
        />
      </div>
      <p className="mt-2 text-xs text-ink-3">
        Only trades of these rules{row.version ? ` (version ${row.version})` : ""} count, a trade's average after charges; {minTrades} are needed before they are compared.
      </p>
    </div>
  );
}

// --- backtest results -------------------------------------------------------------------------------------------------

function GroupTable({ title, rows, label = (k: string) => k }: { title: string; rows?: Record<string, { trades: number; win_rate: number; avg_r: number }>; label?: (k: string) => string }) {
  const entries = Object.entries(rows || {});
  if (!entries.length) return null;
  return (
    <div>
      <div className="mb-1 text-[13px] font-medium text-ink">{title}</div>
      <table className="w-full text-sm">
        <thead className="text-xs text-ink-3">
          <tr>
            <th className="py-1 text-left font-normal" />
            <th className="py-1 text-right font-normal">Trades</th>
            <th className="py-1 text-right font-normal">Won</th>
            <th className="py-1 text-right font-normal">Avg</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {entries.map(([k, g]) => (
            <tr key={k}>
              <td className="py-1.5 text-ink">{label(k)}</td>
              <td className="num py-1.5 text-right text-ink-2">{g.trades}</td>
              <td className="num py-1.5 text-right text-ink-2">{pct(g.win_rate, 0)}</td>
              <td className={cx("num py-1.5 text-right font-medium", pnlTone(g.avg_r))}>{rText(g.avg_r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BacktestView({ r, fresh }: { r: BacktestScore; fresh: boolean }) {
  const v = verdictOf(r.verdict);
  const ci = r.avg_r_ci90;
  const grid = r.hindsight?.grid || [];
  const stops = Array.from(new Set(grid.map((g) => g.stop))).sort((a, b) => a - b);
  const targets = Array.from(new Set(grid.map((g) => g.target))).sort((a, b) => a - b);
  const best = r.hindsight?.best;
  return (
    <div className="space-y-5">
      <Notice tone={v.tone === "up" ? "up" : v.tone === "down" ? "down" : v.tone === "warn" ? "warn" : "neutral"}>
        <span className="font-medium">{v.label}.</span> {r.why}
        {!fresh && r.at ? <span className="text-ink-3"> (backtest of {istDateTime(r.at)})</span> : null}
      </Notice>
      {fresh && r.saved === false && r.not_saved_why && <Notice tone="warn">{r.not_saved_why}</Notice>}
      {r.trades > 0 && (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Trades" value={r.trades} sub={r.wins !== undefined ? `${r.wins} won (${pct(r.win_rate || 0, 0)})` : undefined} />
            <Stat
              label="Average a trade"
              value={<span className={pnlTone(r.avg_r)}>{rText(r.avg_r)}</span>}
              sub={ci && ci[0] !== null && ci[1] !== null ? `90%: ${rText(ci[0])} to ${rText(ci[1])}` : undefined}
              title="1R = the planned risk of a trade; after charges"
            />
            <Stat label="Profit factor" value={r.profit_factor === null || r.profit_factor === undefined ? "—" : r.profit_factor.toFixed(2)} sub="won ÷ lost; above 1 makes money" />
            <Stat label="Net, after charges" value={<span className={pnlTone(r.net_rupees)}>{rs(r.net_rupees, 0)}</span>} sub={`charges ${rs(r.charges_rupees, 0)}`} />
            <Stat label="Worst drawdown" value={rText(r.max_drawdown_r === undefined ? null : -Math.abs(r.max_drawdown_r))} />
            <Stat label="Average holding" value={r.avg_minutes !== undefined && r.avg_minutes !== null ? `${r.avg_minutes.toFixed(0)} min` : r.avg_days ? `${r.avg_days.toFixed(1)} days` : "—"} />
            <Stat
              label="First 70% / last 30%"
              value={
                <span>
                  <span className={pnlTone(r.in_sample?.avg_r)}>{rText(r.in_sample?.avg_r)}</span> / <span className={pnlTone(r.out_of_sample?.avg_r)}>{rText(r.out_of_sample?.avg_r)}</span>
                </span>
              }
              sub="does it still work on the later part?"
            />
          </div>
          {(r.sharpe !== undefined || r.stress) && (
            <div className="grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
              <Stat label="Sharpe (yearly)" value={r.sharpe === null || r.sharpe === undefined ? "—" : r.sharpe.toFixed(2)} sub="from day-by-day P&L" />
              <Stat label="Sortino (yearly)" value={r.sortino === null || r.sortino === undefined ? "—" : r.sortino.toFixed(2)} sub="counts only the losing days" />
              <Stat
                label="Expectancy"
                value={<span className={pnlTone(r.expectancy_rupees)}>{rs(r.expectancy_rupees, 0)}</span>}
                sub={r.payoff_ratio ? `win ${rText(r.avg_win_r)} · loss ${rText(r.avg_loss_r)} · payoff ${r.payoff_ratio.toFixed(2)}` : "a trade, after charges"}
              />
              <Stat
                label="Worst day"
                value={<span className={pnlTone(r.worst_day_rupees)}>{rs(r.worst_day_rupees, 0)}</span>}
                sub={r.days_traded ? (r.days ? `traded on ${r.days_traded} of ${r.days} days` : `${r.days_traded} days traded`) : undefined}
              />
            </div>
          )}
          {(r.walk_forward || r.stress || r.leakage) && (
            <div className="grid gap-4 lg:grid-cols-3">
              {r.walk_forward && (
                <div className="rounded-lg border border-line p-3">
                  <div className="text-[13px] font-medium text-ink">Walk-forward</div>
                  <p className="mb-2 text-xs text-ink-3">{r.walk_forward.note}</p>
                  <div className="flex flex-wrap gap-2">
                    {r.walk_forward.folds.map((f) => (
                      <Badge key={f.fold} tone={f.avg_r > 0 ? "up" : "down"} title={`${f.trades} trades, won ${pct(f.win_rate, 0)}`}>
                        Period {f.fold}: {rText(f.avg_r)}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              {r.stress && (
                <div className="rounded-lg border border-line p-3">
                  <div className="text-[13px] font-medium text-ink">Stress tests (average a trade)</div>
                  <ul className="mt-1 space-y-0.5 text-[13px]">
                    <li className="flex justify-between gap-2"><span className="text-ink-2">Charges doubled</span><span className={cx("num", pnlTone(r.stress.costs_doubled.avg_r))}>{rText(r.stress.costs_doubled.avg_r)}</span></li>
                    <li className="flex justify-between gap-2"><span className="text-ink-2">+5 bps slippage a side</span><span className={cx("num", pnlTone(r.stress.slippage_plus_5bps.avg_r))}>{rText(r.stress.slippage_plus_5bps.avg_r)}</span></li>
                    <li className="flex justify-between gap-2"><span className="text-ink-2">Best {r.stress.without_best_5pct.removed} trades removed</span><span className={cx("num", pnlTone(r.stress.without_best_5pct.avg_r))}>{rText(r.stress.without_best_5pct.avg_r)}</span></li>
                    <li className="flex justify-between gap-2"><span className="text-ink-2">Drawdown, bad luck (95%)</span><span className="num text-down">{rText(r.stress.monte_carlo.drawdown_r_95)}</span></li>
                    <li className="flex justify-between gap-2"><span className="text-ink-2">Chance of ending down</span><span className="num">{pct(r.stress.monte_carlo.chance_of_ending_down, 0)}</span></li>
                  </ul>
                </div>
              )}
              {r.leakage && (
                <div className="rounded-lg border border-line p-3">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
                    Look-ahead check {r.leakage.ok === true ? <Badge tone="up">clean</Badge> : r.leakage.ok === false ? <Badge tone="down">leak found</Badge> : null}
                  </div>
                  <p className="mt-1 text-xs text-ink-2">{r.leakage.note}</p>
                  {r.leakage.checked > 0 && <p className="mt-1 text-xs text-ink-3">{r.leakage.checked} signals recomputed from only the bars up to them.</p>}
                </div>
              )}
            </div>
          )}
          {r.note && <Notice>{r.note}</Notice>}
          {r.market && (
            <p className="text-xs text-ink-3">
              Market read as the live trader reads it: regime from {r.market.regime}
              {r.market.vix ? `, India VIX up 8% or more = volatile (${r.market.vix_volatile_bars} bars)` : ", without India VIX"}
              {r.market.official_closes ? `, day change from official closes (${r.market.official_closes} instruments)` : ""}. Market breadth is not known for past days.
            </p>
          )}
          <div className="grid gap-6 lg:grid-cols-2">
            <GroupTable title="By market regime" rows={r.by_regime} />
            <GroupTable title="By time of day" rows={r.by_time} />
            <GroupTable title="Long or short" rows={r.by_side} label={(k) => (k === "long" ? "Long" : "Short")} />
            <GroupTable title="By exit" rows={r.by_exit} />
          </div>
          {r.by_symbol && Object.keys(r.by_symbol).length > 1 && (
            <details className="rounded-lg border border-line p-3">
              <summary className="cursor-pointer text-sm font-medium text-ink">By instrument ({Object.keys(r.by_symbol).length})</summary>
              <div className="mt-3">
                <GroupTable title="" rows={r.by_symbol} label={(k) => k.replace(/\.NS$/, "")} />
              </div>
            </details>
          )}
          {grid.length > 0 && (
            <div>
              <div className="mb-1 text-[13px] font-medium text-ink">In hindsight: other stops and targets on the same entries</div>
              <p className="mb-2 text-xs text-ink-3">
                Average R a trade if the stop were S × the risk and the target T × the stop. Picking the best cell after the fact overfits: treat it as a direction to test, not a promise.
              </p>
              <div className="table-wrap">
                <table className="text-sm">
                  <thead className="text-xs text-ink-3">
                    <tr>
                      <th className="px-2 py-1 text-left font-normal">Stop \ Target</th>
                      {targets.map((t) => (
                        <th key={t} className="px-2 py-1 text-right font-normal">
                          {t}×
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {stops.map((s) => (
                      <tr key={s}>
                        <td className="px-2 py-1 text-ink-2">{s}×</td>
                        {targets.map((t) => {
                          const g = grid.find((x) => x.stop === s && x.target === t);
                          const isBest = best && best.stop === s && best.target === t;
                          return (
                            <td key={t} className={cx("num px-2 py-1 text-right", pnlTone(g?.avg_r), isBest && "rounded bg-accent-soft font-semibold")} title={g ? `won ${pct(g.win_rate, 0)}` : undefined}>
                              {g ? rText(g.avg_r) : "—"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
      {r.setup && (
        <p className="text-xs text-ink-3">
          {r.setup.days} days of {r.setup.timeframe} bars on {r.setup.instruments.length} instruments ({r.setup.bars.toLocaleString("en-IN")} bars) · {r.setup.costs} · {r.setup.seconds.toFixed(0)} s
          {r.setup.problems?.length ? ` · not loaded: ${r.setup.problems.slice(0, 3).join("; ")}${r.setup.problems.length > 3 ? "…" : ""}` : ""}
          {r.setup.plan && <span className="mt-1 block">Trades follow {r.setup.plan}.</span>}
        </p>
      )}
    </div>
  );
}

// --- versions ---------------------------------------------------------------------------------------------------------

function Versions({ s, onRestored }: { s: TradingStrategy; onRestored: () => void }) {
  const { toast, confirm } = useFeedback();
  const vs = useApi(() => api.strategyVersions(s.id), [s.id, s.version]);
  const [compare, setCompare] = useState<number[]>([]);
  if (vs.loading && !vs.data) return <Loading />;
  if (vs.error) return <ErrorNote message={vs.error} onRetry={vs.reload} />;
  const rows = vs.data?.versions || [];
  const pick = (n: number) => setCompare((c) => (c.includes(n) ? c.filter((x) => x !== n) : [...c.slice(-1), n]));
  const restore = async (v: StrategyVersion) => {
    const ok = await confirm({ title: `Restore version ${v.version}?`, body: "Its rules become the current ones, as a new version. Nothing is lost.", confirmLabel: "Restore" });
    if (!ok) return;
    try {
      await api.restoreVersion(s.id, v.version);
      toast(`Version ${v.version} restored.`, "ok");
      onRestored();
      vs.reload();
    } catch (e) {
      toast(friendlyError(e), "error");
    }
  };
  const [a, b] = compare.map((n) => rows.find((r) => r.version === n)).filter(Boolean) as StrategyVersion[];
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-2">Every change of its rules is kept. Tick two versions to compare their rules and backtests.</p>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {rows.map((v) => (
          <li key={v.version} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
            <input type="checkbox" aria-label={`Compare version ${v.version}`} checked={compare.includes(v.version)} onChange={() => pick(v.version)} />
            <span className="w-10 font-medium text-ink">v{v.version}</span>
            <div className="min-w-0 flex-1">
              <div className="text-sm text-ink">
                {v.why || "changed"} {v.current && <Badge tone="accent">current</Badge>}
              </div>
              <div className="text-xs text-ink-3">
                {istDateTime(v.at)}
                {v.backtest ? ` · backtest: ${verdictOf(v.backtest.verdict).label.toLowerCase()}, ${v.backtest.trades} trades, ${rText(v.backtest.avg_r)} a trade` : " · not backtested"}
              </div>
            </div>
            {!v.current && (
              <Button size="sm" icon={<History className="size-4" />} onClick={() => restore(v)}>
                Restore
              </Button>
            )}
          </li>
        ))}
      </ul>
      {a && b && (
        <div className="rounded-lg border border-line">
          <div className="grid grid-cols-[140px_1fr_1fr] gap-3 border-b border-line bg-surface-2 px-3 py-2 text-xs font-medium text-ink-2">
            <span />
            <span>v{a.version}</span>
            <span>v{b.version}</span>
          </div>
          {[...Object.keys(RULE_LABEL), "backtest"].map((k) => {
            const x = k === "backtest" ? btLine(a) : a.rules[k] || "—";
            const y = k === "backtest" ? btLine(b) : b.rules[k] || "—";
            if (x === "—" && y === "—") return null;
            return (
              <div key={k} className={cx("grid grid-cols-[140px_1fr_1fr] gap-3 border-b border-line px-3 py-2 text-sm last:border-b-0", x !== y && "bg-warn-soft")}>
                <span className="text-[13px] text-ink-2">{k === "backtest" ? "Backtest" : RULE_LABEL[k]}</span>
                <span className="text-ink">{x}</span>
                <span className="text-ink">{y}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const btLine = (v: StrategyVersion) =>
  v.backtest ? `${verdictOf(v.backtest.verdict).label}: ${v.backtest.trades} trades, won ${pct(v.backtest.win_rate || 0, 0)}, ${rText(v.backtest.avg_r)} a trade` : "not backtested";

// --- describe in words ------------------------------------------------------------------------------------------------

const EXAMPLES = [
  "On 5-minute bars, buy when the 9 EMA crosses above the 21 EMA, the price is above VWAP and above the 15-minute 50 EMA, and volume is at least 1.5 times normal. Stop 1.5 ATR, target 2R, trail by 1 ATR after 1R.",
  "Short the opening range breakdown after 9:30 when the Nifty is falling and RSI is under 40; stop above the opening range high, target 2R, exit by 11:30.",
  "Buy a bullish fair value gap retest in an uptrend (market structure higher highs) with a bullish engulfing candle; stop below the last swing low, 2.5R target.",
];

function FromWords({ onDrafted, onCancel }: { onDrafted: (d: StrategyDef, notes: string) => void; onCancel: () => void }) {
  const { toast } = useFeedback();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const draft = async () => {
    setBusy(true);
    try {
      const r = await api.draftStrategy(text);
      onDrafted(r.definition, r.notes);
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">Describe a strategy in words</h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">
            Claude turns it into rules from the indicator list; the code checks every rule. You see the rules, can change them, backtest them, and only then save. Nothing is traded until
            you switch it on in the auto trader.
          </p>
        </div>
        <button onClick={onCancel} className="rounded-md p-1 text-ink-2 hover:bg-surface-2" aria-label="Close">
          <X className="size-5" />
        </button>
      </div>
      <textarea
        className={cx(inputClass, "mt-4 h-36 resize-y py-2 leading-relaxed")}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="When to buy or short, on which bars, the stop, the target, and when to get out…"
        maxLength={4000}
      />
      <div className="mt-2 space-y-1">
        <div className="text-xs text-ink-3">Examples (click to use):</div>
        {EXAMPLES.map((x, i) => (
          <button key={i} onClick={() => setText(x)} className="block w-full rounded-md px-2 py-1 text-left text-xs text-ink-2 hover:bg-surface-2">
            <ChevronRight className="mr-1 inline size-3" />
            {x}
          </button>
        ))}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" icon={<Sparkles className="size-4" />} busy={busy} disabled={text.trim().length < 10} onClick={draft}>
          Write the rules
        </Button>
      </div>
    </Card>
  );
}

// --- the editor: a visual builder and the JSON ------------------------------------------------------------------------

type Operand = Record<string, unknown> & { ind?: string; params?: Record<string, number | string>; out?: string; shift?: number; tf?: string; value?: number; ctx?: string; formula?: string };
type Leaf = { op: string; left: Operand; right?: Operand; low?: Operand; high?: Operand; bars?: number; pct?: number };
type Rule = Record<string, unknown> | null | undefined;

const OP_LABEL: Record<string, string> = {
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
  eq: "=",
  cross_above: "crosses above",
  cross_below: "crosses below",
  rising: "is rising",
  falling: "is falling",
  between: "is between",
  near: "is near",
  is: "is yes",
  is_not: "is no",
};
const TWO_SIDED = new Set(["gt", "gte", "lt", "lte", "eq", "cross_above", "cross_below", "near"]);
const TF_LABEL: Record<string, string> = { "1d": "daily" };
const minutesOf = (tf: string) => (tf === "1d" ? 375 : tf.endsWith("h") ? Number(tf.slice(0, -1)) * 60 : Number(tf.slice(0, -1)));

function blankStrategy(): StrategyDef {
  return {
    name: "My strategy",
    description: "",
    timeframe: "5m",
    instruments: "stocks",
    direction: "long",
    regimes: [],
    counter_trend: false,
    session_start: "09:20",
    session_end: "15:00",
    long_entry: { all: [defaultLeaf()] },
    short_entry: null,
    long_exit: null,
    short_exit: null,
    stop: { type: "atr", value: 1.5 },
    target: { type: "rr", value: 2 },
    trailing: { type: "none", value: 1.5, after_r: 1 },
    max_hold_minutes: 60,
    min_rr: 1.5,
    models: "off",
  };
}

function defaultLeaf(): Leaf {
  return { op: "gt", left: { ind: "price", params: {}, out: "close" }, right: { ind: "ema", params: { period: 20, source: "close" }, out: "value" } };
}

/** A flat list of conditions all of which must hold, or null when the rule has groups the builder cannot show. */
function flat(rule: Rule): Leaf[] | null {
  if (!rule) return [];
  if (Array.isArray((rule as { all?: unknown }).all)) {
    const items = (rule as { all: Record<string, unknown>[] }).all;
    return items.every((x) => "op" in x) ? (items as unknown as Leaf[]) : null;
  }
  if ("op" in rule) return [rule as unknown as Leaf];
  return null;
}

function StrategyEditor({
  id,
  initial,
  source,
  notes,
  catalog,
  onCancel,
  onSaved,
}: {
  id: string | null;
  initial: StrategyDef;
  source: "user" | "words";
  notes?: string;
  catalog?: IndicatorCatalog;
  onCancel: () => void;
  onSaved: (s: TradingStrategy) => void;
}) {
  const { toast } = useFeedback();
  const [d, setD] = useState<StrategyDef>(() => structuredClone(initial));
  const [mode, setMode] = useState<"builder" | "json">("builder");
  const [json, setJson] = useState("");
  const [jsonErr, setJsonErr] = useState<string | null>(null);
  const [check, setCheck] = useState<{ ok: boolean; text: string; rules?: Record<string, string | null> } | null>(null);
  const [bt, setBt] = useState<BacktestScore | null>(null);
  const [busy, setBusy] = useState<"check" | "backtest" | "save" | null>(null);
  const [why, setWhy] = useState("");

  const current = (): StrategyDef | null => {
    if (mode === "builder") return d;
    try {
      return JSON.parse(json) as StrategyDef;
    } catch {
      setJsonErr("This is not valid JSON.");
      return null;
    }
  };
  const switchMode = (m: "builder" | "json") => {
    if (m === mode) return;
    if (m === "json") {
      setJson(JSON.stringify(d, null, 2));
      setJsonErr(null);
    } else {
      try {
        setD(JSON.parse(json));
        setJsonErr(null);
      } catch {
        setJsonErr("Fix the JSON before going back to the builder.");
        return;
      }
    }
    setMode(m);
  };
  const runCheck = async () => {
    const def = current();
    if (!def) return null;
    setBusy("check");
    try {
      const r = await api.checkStrategy(def);
      setCheck({ ok: true, text: r.live_only ? "The rules are valid. They use live-only facts, so they can be paper-tested but not backtested." : "The rules are valid.", rules: r.rules });
      return def;
    } catch (e) {
      setCheck({ ok: false, text: friendlyError(e) });
      return null;
    } finally {
      setBusy(null);
    }
  };
  const runBacktest = async () => {
    const def = current();
    if (!def) return;
    setBusy("backtest");
    setBt(null);
    try {
      setBt(await api.backtest("draft", { definition: def }));
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  const save = async () => {
    const def = current();
    if (!def) return;
    setBusy("save");
    try {
      const s = id ? await api.updateStrategy(id, def, why) : await api.createStrategy(def, source);
      toast(id ? "Saved as a new version. Backtest it again: changed rules need a fresh test." : "Strategy saved. Switch it on in the auto trader's settings to use it.", "ok");
      onSaved(s);
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  const set = <K extends keyof StrategyDef>(k: K, v: StrategyDef[K]) => setD((p) => ({ ...p, [k]: v }));

  return (
    <Card pad={false}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div>
          <h2 className="text-base font-semibold text-ink">{id ? `Edit “${initial.name}”` : source === "words" ? "Rules written from your words" : "New strategy"}</h2>
          <p className="mt-1 text-sm text-ink-2">Rules over indicators, checked by the code. A rule can read a longer chart (for example the 15-minute EMA on a 5-minute strategy).</p>
        </div>
        <Segmented
          size="sm"
          value={mode}
          onChange={switchMode}
          options={[
            { value: "builder", label: "Builder" },
            { value: "json", label: "JSON" },
          ]}
        />
      </div>
      {notes && (
        <Notice tone="accent" className="mx-5 mt-4">
          <span className="font-medium">Claude's notes:</span> {notes}
        </Notice>
      )}
      <div className="px-5 py-4">
        {mode === "json" ? (
          <>
            <textarea className={cx(inputClass, "h-[480px] resize-y py-2 font-mono text-xs leading-relaxed")} value={json} onChange={(e) => setJson(e.target.value)} spellCheck={false} />
            {jsonErr && <div className="mt-2 text-sm text-down">{jsonErr}</div>}
          </>
        ) : !catalog ? (
          <Loading label="Loading the indicator list…" />
        ) : (
          <Builder d={d} set={set} catalog={catalog} />
        )}
      </div>
      {check && (
        <div className="px-5 pb-4">
          <Notice tone={check.ok ? "up" : "down"} icon={check.ok ? <Check className="size-4" /> : <X className="size-4" />}>
            {check.text}
          </Notice>
          {check.rules && (
            <div className="mt-3 rounded-lg border border-line px-3">
              <RulesList rules={check.rules} />
            </div>
          )}
        </div>
      )}
      {(bt || busy === "backtest") && (
        <div className="border-t border-line px-5 py-4">
          <h3 className="mb-3 text-sm font-semibold text-ink">Backtest of these rules</h3>
          {busy === "backtest" ? <Loading label="Backtesting on past bars…" /> : bt && <BacktestView r={bt} fresh />}
        </div>
      )}
      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-line bg-surface px-5 py-3">
        {id && <input className={cx(inputClass, "mr-auto max-w-xs")} placeholder="What changed (kept with the version)" value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} />}
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button icon={<Check className="size-4" />} busy={busy === "check"} onClick={runCheck}>
          Check
        </Button>
        <Button icon={<FlaskConical className="size-4" />} busy={busy === "backtest"} onClick={runBacktest}>
          Backtest
        </Button>
        <Button variant="primary" icon={<Save className="size-4" />} busy={busy === "save"} onClick={save}>
          {id ? "Save version" : "Save"}
        </Button>
      </div>
    </Card>
  );
}

function Section({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <section className="border-b border-line pb-5 last:border-b-0">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-ink-3">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Builder({ d, set, catalog }: { d: StrategyDef; set: <K extends keyof StrategyDef>(k: K, v: StrategyDef[K]) => void; catalog: IndicatorCatalog }) {
  const regimes = (d.regimes as string[] | undefined) || [];
  const longer = catalog.operand_timeframes.filter((tf) => {
    const own = minutesOf(d.timeframe);
    const m = minutesOf(tf);
    return m > own && (tf === "1d" || m % own === 0);
  });
  const ctx = { catalog, longer };
  const stop = (d.stop as { type: string; value: number; operand?: Operand }) || { type: "atr", value: 1.5 };
  const target = (d.target as { type: string; value: number; operand?: Operand }) || { type: "rr", value: 2 };
  const trailing = (d.trailing as { type: string; value: number; after_r: number; operand?: Operand }) || { type: "none", value: 1.5, after_r: 1 };
  const entry = (d.entry as { type: "market" | "limit"; offset_atr: number; expire_bars: number } | undefined) || { type: "market", offset_atr: 0.1, expire_bars: 2 };
  const scale = (d.scale_out as { enabled: boolean; at_r: number; fraction: number; move_stop: string } | undefined) || { enabled: false, at_r: 1, fraction: 0.5, move_stop: "entry" };
  return (
    <div className="space-y-5">
      <Section title="Basics">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Name" className="lg:col-span-2">
            <input className={inputClass} value={d.name} onChange={(e) => set("name", e.target.value)} maxLength={120} />
          </Field>
          <Field label="Bars" hint={d.timeframe === "1d" ? "daily: a swing strategy, held for days" : undefined}>
            <select
              className={inputClass}
              value={d.timeframe}
              onChange={(e) => {
                const tf = e.target.value;
                set("timeframe", tf);
                set("holding", tf === "1d" ? "swing" : "intraday");
                if (tf === "1d") {
                  set("instruments", "stocks");
                  set("direction", "long");
                }
              }}
            >
              {catalog.timeframes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
          {d.timeframe === "1d" ? (
            <Field label="Hold at most" hint="trading days">
              <input type="number" className={inputClass} value={Number(d.max_hold_days ?? 10)} min={1} max={250} onChange={(e) => set("max_hold_days", Number(e.target.value))} />
            </Field>
          ) : (
            <Field label="Hold at most" hint="minutes">
              <input type="number" className={inputClass} value={Number(d.max_hold_minutes ?? 60)} min={1} max={375} onChange={(e) => set("max_hold_minutes", Number(e.target.value))} />
            </Field>
          )}
          <Field label="Description" className="sm:col-span-2 lg:col-span-4">
            <input className={inputClass} value={String(d.description ?? "")} onChange={(e) => set("description", e.target.value)} maxLength={2000} placeholder="What it looks for, in a sentence" />
          </Field>
          <Field label="Trades">
            <Segmented
              size="sm"
              value={d.instruments || "stocks"}
              onChange={(v) => set("instruments", v)}
              options={[
                { value: "stocks", label: "Stocks" },
                { value: "index", label: "Index" },
                { value: "both", label: "Both" },
              ]}
            />
          </Field>
          <Field label="Direction">
            <Segmented
              size="sm"
              value={d.direction}
              onChange={(v) => {
                set("direction", v);
                if ((v === "short" || v === "both") && !d.short_entry) set("short_entry", { all: [{ ...defaultLeaf(), op: "lt" }] });
                if ((v === "long" || v === "both") && !d.long_entry) set("long_entry", { all: [defaultLeaf()] });
              }}
              options={[
                { value: "long", label: "Long" },
                { value: "short", label: "Short" },
                { value: "both", label: "Both" },
              ]}
            />
          </Field>
          <Field label="From">
            <input type="time" className={inputClass} min="09:15" max="15:30" value={String(d.session_start ?? "09:20")} onChange={(e) => set("session_start", e.target.value)} />
          </Field>
          <Field label="Until">
            <input type="time" className={inputClass} min="09:15" max="15:30" value={String(d.session_end ?? "15:00")} onChange={(e) => set("session_end", e.target.value)} />
          </Field>
        </div>
        <div className="mt-4">
          <div className="mb-1.5 text-[13px] text-ink-2">Only in these markets (none ticked = any)</div>
          <div className="flex flex-wrap gap-1.5">
            {catalog.regimes.map((r) => (
              <button
                key={r}
                onClick={() => set("regimes", regimes.includes(r) ? regimes.filter((x) => x !== r) : [...regimes, r])}
                className={cx("rounded-md border px-2 py-1 text-xs capitalize", regimes.includes(r) ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:bg-surface-2")}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        {ctx.catalog.tags && (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <TagPicker label="Only when the market shows (all of)" tags={ctx.catalog.tags} value={(d.require_tags as string[] | undefined) || []} onChange={(v) => set("require_tags", v)} />
            <TagPicker label="Never when the market shows (any of)" tags={ctx.catalog.tags} value={(d.avoid_tags as string[] | undefined) || []} onChange={(v) => set("avoid_tags", v)} />
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-6">
          <Toggle on={!!d.counter_trend} onChange={(v) => set("counter_trend", v)} label="May trade against the market (mean reversion)" />
          <Toggle on={d.models === "confirm"} onChange={(v) => set("models", v ? "confirm" : "off")} label="Only when the AI models do not point the other way" />
        </div>
      </Section>
      {(d.direction === "long" || d.direction === "both") && (
        <Section title="Buy when all of these hold" hint="Read at each bar's close; the trade is placed after it.">
          <RuleEditor rule={d.long_entry as Rule} onChange={(r) => set("long_entry", r)} ctx={ctx} />
        </Section>
      )}
      {(d.direction === "short" || d.direction === "both") && (
        <Section title="Sell short when all of these hold">
          <RuleEditor rule={d.short_entry as Rule} onChange={(r) => set("short_entry", r)} ctx={ctx} />
        </Section>
      )}
      <Section title="Exit early when (optional)" hint="Besides the stop, target, trailing stop and holding limit.">
        <div className="space-y-4">
          {(d.direction === "long" || d.direction === "both") && (
            <div>
              <div className="mb-1.5 text-[13px] text-ink-2">A long</div>
              <RuleEditor rule={d.long_exit as Rule} onChange={(r) => set("long_exit", r)} ctx={ctx} optional />
            </div>
          )}
          {(d.direction === "short" || d.direction === "both") && (
            <div>
              <div className="mb-1.5 text-[13px] text-ink-2">A short</div>
              <RuleEditor rule={d.short_exit as Rule} onChange={(r) => set("short_exit", r)} ctx={ctx} optional />
            </div>
          )}
        </div>
      </Section>
      <Section title="Stop, target and trailing">
        <div className="grid gap-4 lg:grid-cols-3">
          <LevelEditor
            label="Stop-loss"
            value={stop}
            types={[
              ["atr", "ATR multiple"],
              ["pct", "Percent"],
              ["swing", "Last swing"],
              ["indicator", "Indicator"],
            ]}
            onChange={(v) => set("stop", v)}
            ctx={ctx}
          />
          <LevelEditor
            label="Target"
            value={target}
            types={[
              ["rr", "R multiple"],
              ["atr", "ATR multiple"],
              ["pct", "Percent"],
              ["indicator", "Indicator"],
            ]}
            onChange={(v) => set("target", v)}
            ctx={ctx}
          />
          <div>
            <LevelEditor
              label="Trailing stop"
              value={trailing}
              types={[
                ["none", "None"],
                ["atr", "ATR multiple"],
                ["pct", "Percent"],
                ["indicator", "Indicator"],
              ]}
              onChange={(v) => set("trailing", { ...trailing, ...v })}
              ctx={ctx}
            />
            {trailing.type !== "none" && (
              <Field label="Start once in profit by" hint="R" className="mt-3">
                <input type="number" step={0.25} min={0} className={inputClass} value={trailing.after_r} onChange={(e) => set("trailing", { ...trailing, after_r: Number(e.target.value) })} />
              </Field>
            )}
          </div>
        </div>
        <Field label="Least reward to risk" hint="1 : this, after the levels are set" className="mt-4 max-w-xs">
          <input type="number" step={0.1} min={0} className={inputClass} value={Number(d.min_rr ?? 1.5)} onChange={(e) => set("min_rr", Number(e.target.value))} />
        </Field>
      </Section>
      <Section title="Entry order and booking part early">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <Field label="Enter with">
              <Segmented
                size="sm"
                value={entry.type}
                onChange={(v) => set("entry", { ...entry, type: v })}
                options={[
                  { value: "market", label: "Market order" },
                  { value: "limit", label: "Limit order (pullback)" },
                ]}
              />
            </Field>
            {entry.type === "limit" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Limit below / above the close" hint="× ATR">
                  <input type="number" step={0.05} min={0} max={3} className={inputClass} value={entry.offset_atr} onChange={(e) => set("entry", { ...entry, offset_atr: Number(e.target.value) })} />
                </Field>
                <Field label="Cancel if not filled within" hint="bars">
                  <input type="number" min={1} max={20} className={inputClass} value={entry.expire_bars} onChange={(e) => set("entry", { ...entry, expire_bars: Number(e.target.value) })} />
                </Field>
              </div>
            )}
          </div>
          <div className="space-y-3">
            <Toggle on={scale.enabled} onChange={(v) => set("scale_out", { ...scale, enabled: v })} label="Book part of the position early" />
            {scale.enabled && (
              <div className="grid grid-cols-3 gap-3">
                <Field label="At" hint="R in profit">
                  <input type="number" step={0.25} min={0.25} max={10} className={inputClass} value={scale.at_r} onChange={(e) => set("scale_out", { ...scale, at_r: Number(e.target.value) })} />
                </Field>
                <Field label="Book" hint="% of the position">
                  <input type="number" step={5} min={10} max={90} className={inputClass} value={Math.round(scale.fraction * 100)} onChange={(e) => set("scale_out", { ...scale, fraction: Number(e.target.value) / 100 })} />
                </Field>
                <Field label="Then stop">
                  <select className={inputClass} value={scale.move_stop} onChange={(e) => set("scale_out", { ...scale, move_stop: e.target.value })}>
                    <option value="entry">to entry</option>
                    <option value="none">stays</option>
                  </select>
                </Field>
              </div>
            )}
          </div>
        </div>
      </Section>
    </div>
  );
}

type Ctx = { catalog: IndicatorCatalog; longer: string[] };

function TagPicker({ label, tags, value, onChange }: { label: string; tags: Record<string, string>; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div>
      <div className="mb-1.5 text-[13px] text-ink-2">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(tags).map(([t, why]) => (
          <button
            key={t}
            title={why}
            onClick={() => onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t])}
            className={cx("rounded-md border px-2 py-1 text-xs capitalize", value.includes(t) ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:bg-surface-2")}
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

function LevelEditor({
  label,
  value,
  types,
  onChange,
  ctx,
}: {
  label: string;
  value: { type: string; value: number; operand?: Operand };
  types: [string, string][];
  onChange: (v: { type: string; value: number; operand?: Operand }) => void;
  ctx: Ctx;
}) {
  return (
    <div>
      <Field label={label}>
        <div className="flex gap-2">
          <select className={inputClass} value={value.type} onChange={(e) => onChange({ ...value, type: e.target.value, operand: e.target.value === "indicator" ? value.operand || { ind: "vwap", params: {}, out: "vwap" } : undefined })}>
            {types.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          {value.type !== "indicator" && value.type !== "none" && (
            <input type="number" step={0.1} min={0} className={cx(compact, "w-24")} value={value.value} onChange={(e) => onChange({ ...value, value: Number(e.target.value) })} aria-label={`${label} value`} />
          )}
        </div>
      </Field>
      {value.type === "indicator" && (
        <div className="mt-2">
          <OperandEditor value={value.operand || { ind: "vwap", params: {}, out: "vwap" }} onChange={(o) => onChange({ ...value, operand: o })} ctx={ctx} allowNumber={false} />
        </div>
      )}
    </div>
  );
}

function RuleEditor({ rule, onChange, ctx, optional }: { rule: Rule; onChange: (r: Record<string, unknown> | null) => void; ctx: Ctx; optional?: boolean }) {
  const leaves = flat(rule);
  if (leaves === null)
    return (
      <Notice tone="neutral">
        This rule has groups (any of / not), which the builder does not show. Edit it in JSON, or{" "}
        <button className="text-accent hover:underline" onClick={() => onChange({ all: [defaultLeaf()] })}>
          start it again here
        </button>
        .
      </Notice>
    );
  const update = (list: Leaf[]) => onChange(list.length ? { all: list } : optional ? null : { all: [defaultLeaf()] });
  return (
    <div className="space-y-2">
      {leaves.map((leaf, i) => (
        <LeafEditor
          key={i}
          leaf={leaf}
          ctx={ctx}
          onChange={(l) => update(leaves.map((x, j) => (j === i ? l : x)))}
          onRemove={leaves.length > 1 || optional ? () => update(leaves.filter((_, j) => j !== i)) : undefined}
        />
      ))}
      <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => update([...leaves, defaultLeaf()])}>
        {leaves.length ? "And…" : "Add a condition"}
      </Button>
    </div>
  );
}

function LeafEditor({ leaf, onChange, onRemove, ctx }: { leaf: Leaf; onChange: (l: Leaf) => void; onRemove?: () => void; ctx: Ctx }) {
  const setOp = (op: string) => {
    const l: Leaf = { op, left: leaf.left };
    if (TWO_SIDED.has(op)) l.right = leaf.right || { value: 0 };
    if (op === "rising" || op === "falling") l.bars = leaf.bars || 3;
    if (op === "between") {
      l.low = leaf.low || { value: 30 };
      l.high = leaf.high || { value: 70 };
    }
    if (op === "near") l.pct = leaf.pct || 0.2;
    onChange(l);
  };
  return (
    <div className="flex flex-wrap items-start gap-2 rounded-lg border border-line bg-surface-2 p-2">
      <OperandEditor value={leaf.left} onChange={(o) => onChange({ ...leaf, left: o })} ctx={ctx} allowNumber={false} />
      <select aria-label="Comparison" className={cx(compact, "w-36")} value={leaf.op} onChange={(e) => setOp(e.target.value)}>
        {ctx.catalog.ops.map((o) => (
          <option key={o} value={o}>
            {OP_LABEL[o] || o}
          </option>
        ))}
      </select>
      {TWO_SIDED.has(leaf.op) && <OperandEditor value={leaf.right || { value: 0 }} onChange={(o) => onChange({ ...leaf, right: o })} ctx={ctx} />}
      {(leaf.op === "rising" || leaf.op === "falling") && (
        <label className="flex items-center gap-1.5 text-sm text-ink-2">
          over
          <input type="number" min={1} max={100} className={cx(compact, "w-16")} value={leaf.bars ?? 1} onChange={(e) => onChange({ ...leaf, bars: Number(e.target.value) })} />
          bars
        </label>
      )}
      {leaf.op === "between" && (
        <>
          <OperandEditor value={leaf.low || { value: 30 }} onChange={(o) => onChange({ ...leaf, low: o })} ctx={ctx} />
          <span className="self-center text-sm text-ink-2">and</span>
          <OperandEditor value={leaf.high || { value: 70 }} onChange={(o) => onChange({ ...leaf, high: o })} ctx={ctx} />
        </>
      )}
      {leaf.op === "near" && (
        <label className="flex items-center gap-1.5 text-sm text-ink-2">
          within
          <input type="number" step={0.05} min={0.01} max={10} className={cx(compact, "w-20")} value={leaf.pct ?? 0.2} onChange={(e) => onChange({ ...leaf, pct: Number(e.target.value) })} />%
        </label>
      )}
      {onRemove && (
        <button onClick={onRemove} className="ml-auto self-center rounded-md p-1 text-ink-3 hover:bg-surface hover:text-down" aria-label="Remove this condition">
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

function OperandEditor({ value, onChange, ctx, allowNumber = true }: { value: Operand; onChange: (o: Operand) => void; ctx: Ctx; allowNumber?: boolean }) {
  const kind = "value" in value ? "number" : "ctx" in value ? "ctx" : "formula" in value ? "formula" : "ind";
  const byCat = useMemo(() => {
    const m: Record<string, IndicatorInfo[]> = {};
    for (const i of ctx.catalog.indicators) (m[i.category] ||= []).push(i);
    return m;
  }, [ctx.catalog]);
  const spec = kind === "ind" ? ctx.catalog.indicators.find((i) => i.id === value.ind) : undefined;
  const pickInd = (id: string) => {
    const s = ctx.catalog.indicators.find((i) => i.id === id);
    if (!s) return;
    onChange({ ind: id, params: Object.fromEntries(s.params.map((p) => [p.name, p.default])), out: s.outputs[0]?.name, ...(value.tf ? { tf: value.tf } : {}) });
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <select
        aria-label="Kind"
        className={cx(compact, "w-28")}
        value={kind}
        onChange={(e) => {
          const k = e.target.value;
          if (k === "number") onChange({ value: 0 });
          else if (k === "ctx") onChange({ ctx: Object.keys(ctx.catalog.context)[0] });
          else if (k === "formula") onChange({ formula: ctx.catalog.formula?.example || "(close - ema(20)) / atr(14)" });
          else onChange({ ind: "ema", params: { period: 20, source: "close" }, out: "value" });
        }}
      >
        <option value="ind">Indicator</option>
        {allowNumber && <option value="number">Number</option>}
        <option value="ctx">Live fact</option>
        <option value="formula">Formula</option>
      </select>
      {kind === "formula" && (
        <input
          aria-label="Formula"
          className={cx(compact, "w-80 font-mono text-xs")}
          value={String(value.formula ?? "")}
          maxLength={ctx.catalog.formula?.max_length || 400}
          title={ctx.catalog.formula?.how}
          placeholder={ctx.catalog.formula?.example}
          onChange={(e) => onChange({ ...value, formula: e.target.value })}
        />
      )}
      {kind === "number" && (
        <input type="number" step="any" aria-label="Number" className={cx(compact, "w-24")} value={Number(value.value)} onChange={(e) => onChange({ value: Number(e.target.value) })} />
      )}
      {kind === "ctx" && (
        <select aria-label="Live fact" className={cx(compact, "w-56")} value={String(value.ctx)} onChange={(e) => onChange({ ctx: e.target.value })} title={ctx.catalog.context[String(value.ctx)]}>
          {Object.keys(ctx.catalog.context).map((k) => (
            <option key={k} value={k}>
              {k.replace(/_/g, " ")}
            </option>
          ))}
        </select>
      )}
      {kind === "ind" && (
        <>
          <select aria-label="Indicator" className={cx(compact, "w-48")} value={value.ind} onChange={(e) => pickInd(e.target.value)} title={spec?.description}>
            {ctx.catalog.categories.map((c) => (
              <optgroup key={c.id} label={c.label}>
                {(byCat[c.id] || []).map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {spec && spec.outputs.length > 1 && (
            <select aria-label="Output" className={cx(compact, "w-44")} value={value.out} onChange={(e) => onChange({ ...value, out: e.target.value })}>
              {spec.outputs.map((o) => (
                <option key={o.name} value={o.name}>
                  {o.label}
                </option>
              ))}
            </select>
          )}
          {spec?.params.map((p) =>
            p.choices.length ? (
              <select
                key={p.name}
                aria-label={p.label}
                title={p.label}
                className={cx(compact, "w-28")}
                value={String(value.params?.[p.name] ?? p.default)}
                onChange={(e) => onChange({ ...value, params: { ...value.params, [p.name]: e.target.value } })}
              >
                {p.choices.map((c) => (
                  <option key={c} value={c}>
                    {c.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            ) : (
              <label key={p.name} className="flex items-center gap-1 text-xs text-ink-3">
                {p.label.toLowerCase()}
                <input
                  type="number"
                  step="any"
                  className={cx(compact, "w-20")}
                  value={Number(value.params?.[p.name] ?? p.default)}
                  min={p.min}
                  max={p.max}
                  onChange={(e) => onChange({ ...value, params: { ...value.params, [p.name]: Number(e.target.value) } })}
                />
              </label>
            ),
          )}
          {ctx.longer.length > 0 && (
            <select
              aria-label="Chart"
              title="Read it from a longer chart (its last finished bar)"
              className={cx(compact, "w-28")}
              value={value.tf || ""}
              onChange={(e) => {
                const { tf: _drop, ...rest } = value;
                void _drop;
                onChange(e.target.value ? { ...rest, tf: e.target.value } : rest);
              }}
            >
              <option value="">this chart</option>
              {ctx.longer.map((tf) => (
                <option key={tf} value={tf}>
                  {TF_LABEL[tf] || tf} chart
                </option>
              ))}
            </select>
          )}
          <label className="flex items-center gap-1 text-xs text-ink-3" title="Bars ago">
            <input type="number" min={0} max={200} className={cx(compact, "w-14")} value={Number(value.shift ?? 0)} onChange={(e) => onChange({ ...value, shift: Number(e.target.value) })} />
            bars ago
          </label>
        </>
      )}
    </div>
  );
}

// --- the indicator list -----------------------------------------------------------------------------------------------

function CatalogDrawer({ catalog, error, onClose }: { catalog?: IndicatorCatalog; error: string | null; onClose: () => void }) {
  const [q, setQ] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const needle = q.trim().toLowerCase();
  const match = (i: IndicatorInfo) => !needle || `${i.name} ${i.id} ${i.description}`.toLowerCase().includes(needle);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Indicators" className="h-full w-full max-w-2xl overflow-y-auto border-l border-line bg-surface shadow-xl">
        <div className="sticky top-0 z-10 border-b border-line bg-surface px-5 py-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Indicators{catalog ? ` (${catalog.indicators.length})` : ""}</h2>
            <button onClick={onClose} className="rounded-md p-1 text-ink-2 hover:bg-surface-2" aria-label="Close">
              <X className="size-5" />
            </button>
          </div>
          <input className={cx(inputClass, "mt-3")} placeholder="Search: EMA, volume, order block…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        </div>
        {error && <ErrorNote message={error} className="m-5" />}
        {!catalog && !error && <Loading className="py-16" />}
        {catalog && (
          <div className="space-y-6 px-5 py-4">
            {catalog.categories.map((c) => {
              const xs = catalog.indicators.filter((i) => i.category === c.id && match(i));
              if (!xs.length) return null;
              return (
                <section key={c.id}>
                  <h3 className="mb-2 text-sm font-semibold text-ink">{c.label}</h3>
                  <ul className="divide-y divide-line rounded-lg border border-line">
                    {xs.map((i) => (
                      <li key={i.id} className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-ink">{i.name}</span>
                          <code className="text-xs text-ink-3">{i.id}</code>
                          {i.needs_volume && <Badge>needs volume</Badge>}
                        </div>
                        {i.description && <p className="mt-0.5 text-xs text-ink-2">{i.description}</p>}
                        <p className="mt-0.5 text-xs text-ink-3">
                          {i.params.length ? `Settings: ${i.params.map((p) => `${p.label} ${p.default}`).join(", ")} · ` : ""}
                          Gives: {i.outputs.map((o) => o.label).join(", ")}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            {!needle && (
              <>
                <section>
                  <h3 className="mb-2 text-sm font-semibold text-ink">Live-only facts</h3>
                  <p className="mb-2 text-xs text-ink-3">Known only at the moment of trading, so a strategy using one can be paper-tested but not backtested.</p>
                  <ul className="divide-y divide-line rounded-lg border border-line">
                    {Object.entries(catalog.context).map(([k, v]) => (
                      <li key={k} className="px-3 py-2 text-sm">
                        <code className="text-xs text-ink-3">{k}</code>
                        <div className="text-ink-2">{v}</div>
                      </li>
                    ))}
                  </ul>
                </section>
                {!!catalog.unavailable?.length && (
                  <section>
                    <h3 className="mb-2 text-sm font-semibold text-ink">Not available, and why</h3>
                    <ul className="space-y-2 text-sm">
                      {catalog.unavailable.map((u) => (
                        <li key={u.name} className="rounded-lg bg-surface-2 px-3 py-2">
                          <span className="font-medium text-ink">{u.name}</span>
                          <div className="text-ink-2">{u.why}</div>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <p className="text-xs text-ink-3">
                  Any indicator can be read from a longer chart in a rule (multi-timeframe), and compared with a number, another indicator or a live fact. See it working in a{" "}
                  <Link to="/autotrader" className="text-accent hover:underline">
                    replay
                  </Link>
                  .
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
