import { Bot, Briefcase, ChevronDown, Plus, ShoppingCart, Trash2, Wallet, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Flash } from "../components/Flash";
import { useFeedback } from "../components/feedback";
import { SymbolPicker } from "../components/SymbolPicker";
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, Loading, Notice, PageHeader, Segmented, Stat, cx, inputClass } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { getAgents } from "../lib/cache";
import { ago, dateTime, day, price, signed, signedPct } from "../lib/format";
import { useApi, useDebounced, useEvery } from "../lib/hooks";
import { liveStore, useLive } from "../lib/live";
import type { Agent, Holding, OrderPreview, PaperOrder, Portfolio, SearchMatch } from "../lib/types";

const STORE = "mi-portfolio";
const QUICK: SearchMatch[] = [
  { symbol: "RELIANCE.NS", name: "Reliance Industries", kind: "stock" },
  { symbol: "HDFCBANK.NS", name: "HDFC Bank", kind: "stock" },
  { symbol: "TCS.NS", name: "Tata Consultancy Services", kind: "stock" },
  { symbol: "INFY.NS", name: "Infosys", kind: "stock" },
  { symbol: "NIFTYBEES.NS", name: "Nippon India Nifty 50 ETF", kind: "etf" },
  { symbol: "GOLDBEES.NS", name: "Nippon India Gold ETF", kind: "etf" },
];
const tradable = (m: SearchMatch) => (/\.(NS|BO)$/.test(m.symbol) ? null : "Paper trading covers NSE/BSE shares and ETFs (indices: NIFTYBEES.NS, gold: GOLDBEES.NS)");
const rs = (x: number | null | undefined, d = 2) => price(x, "INR", d);
const pnlTone = (x: number | null | undefined) => (x === null || x === undefined || x === 0 ? "" : x > 0 ? "text-up" : "text-down");

const DECISIONS: Record<string, { label: string; tone: "up" | "down" | "neutral" | "warn" | "accent" }> = {
  bought: { label: "Bought", tone: "up" },
  sold: { label: "Sold", tone: "down" },
  held_longer: { label: "Held longer", tone: "accent" },
  no_signal: { label: "No signal", tone: "neutral" },
  low_confidence: { label: "Low confidence", tone: "neutral" },
  not_tradable: { label: "Not tradable", tone: "warn" },
  bearish_not_held: { label: "Bearish, not held", tone: "neutral" },
  skipped: { label: "Skipped", tone: "warn" },
};

/** Holdings with each one's newest pushed trade (the portfolio's own numbers come every 15 s). */
function useLiveHoldings(p?: Portfolio) {
  const symbols = useMemo(() => (p ? [...p.holdings.map((h) => h.symbol), "^NSEI"] : []), [p]);
  const live = useLive(symbols);
  const version = liveStore.version;
  return useMemo(() => {
    if (!p) return undefined;
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    let value = 0;
    let dayPnl = 0;
    const holdings = p.holdings.map((h): Holding => {
      const t = liveStore.tick(h.symbol);
      const fresh = t && (!h.price_time || Date.parse(t.price_time) >= Date.parse(h.price_time));
      const px = fresh ? t.price : h.price;
      const prev = fresh ? t.previous_close : h.previous_close;
      const boughtToday = h.opened_at ? new Date(h.opened_at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === today : false;
      const d = (px - (boughtToday || prev === null ? h.avg_price : prev)) * h.quantity;
      value += px * h.quantity;
      dayPnl += d;
      return { ...h, price: px, previous_close: prev, value: px * h.quantity, pnl: (px - h.avg_price) * h.quantity, pnl_pct: 100 * (px / h.avg_price - 1), day_pnl: d, market_open: fresh ? t.market_open : h.market_open };
    });
    const total = p.cash + value;
    const nifty = liveStore.tick("^NSEI")?.price ?? p.benchmark.now;
    return {
      live,
      holdings,
      value,
      total,
      totalPnl: total - p.starting_cash,
      totalPct: 100 * (total / p.starting_cash - 1),
      dayPnl,
      unrealized: value - p.invested,
      niftyPct: nifty && p.benchmark.start ? 100 * (nifty / p.benchmark.start - 1) : null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, version, live]);
}

export default function PortfolioPage() {
  const { toast, confirm } = useFeedback();
  const list = useApi(api.portfolios, []);
  const [pick, setPick] = useState<string | null>(() => localStorage.getItem(STORE));
  const [creating, setCreating] = useState(false);
  const all = list.data?.portfolios || [];
  const id = all.find((x) => x.id === pick)?.id || all[0]?.id;
  const port = useApi(() => (id ? api.portfolio(id) : Promise.resolve(undefined)), [id]);
  useEvery(port.refresh, 15_000);
  const p = port.data && port.data.id === id ? port.data : undefined;
  const lv = useLiveHoldings(p);
  const [sellOf, setSellOf] = useState<{ symbol: string; quantity: number } | null>(null);

  const choose = (v: string) => {
    localStorage.setItem(STORE, v);
    setPick(v);
  };

  const remove = async () => {
    if (!p) return;
    const ok = await confirm({ title: `Delete “${p.name}”?`, body: "Its holdings, orders and history are deleted. This cannot be undone.", confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await api.deletePortfolio(p.id);
      toast("Portfolio deleted.", "ok");
      localStorage.removeItem(STORE);
      setPick(null);
      list.reload();
    } catch (e) {
      toast(friendlyError(e), "error");
    }
  };

  return (
    <div>
      <PageHeader
        title="Paper portfolio"
        subtitle="Virtual money, live prices and real Indian delivery charges: practise, and keep an honest score of what the agents’ signals would have made. Nothing here reaches a broker."
        right={
          <>
            {all.length > 1 && (
              <select value={id} onChange={(e) => choose(e.target.value)} className={cx(inputClass, "w-56")} aria-label="Choose a portfolio">
                {all.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                    {x.kind === "signals" ? " (signals)" : ""}
                  </option>
                ))}
              </select>
            )}
            <Button icon={<Plus className="size-4" />} onClick={() => setCreating((c) => !c)} variant={all.length ? "secondary" : "primary"}>
              New portfolio
            </Button>
          </>
        }
      />
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} className="mb-4" />}
      {(creating || (list.data && !all.length)) && (
        <CreatePortfolio
          first={!all.length}
          noSignals={!!list.data?.single_strategy}
          onCancel={all.length ? () => setCreating(false) : undefined}
          onCreated={(nid) => {
            setCreating(false);
            choose(nid);
            list.reload();
          }}
        />
      )}
      {list.loading && !list.data ? (
        <Loading />
      ) : !id ? null : port.error ? (
        <ErrorNote message={port.error} onRetry={port.reload} />
      ) : !p || !lv ? (
        <Loading label="Loading the portfolio…" />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Card>
              <Stat
                label="Total value"
                value={<Flash value={lv.total}>{rs(lv.total, 0)}</Flash>}
                sub={
                  <span className={pnlTone(lv.totalPnl)}>
                    {signed(lv.totalPnl, 0)} ({signedPct(lv.totalPct)})
                  </span>
                }
              />
            </Card>
            <Card>
              <Stat label="Today" value={<span className={pnlTone(lv.dayPnl)}>{signed(lv.dayPnl, 0)}</span>} sub={lv.live ? "Live, every trade" : "Every 15 s"} />
            </Card>
            <Card>
              <Stat label="Cash" value={rs(p.cash, 0)} sub={`of ${rs(p.starting_cash, 0)} at the start`} />
            </Card>
            <Card>
              <Stat label="Holdings" value={rs(lv.value, 0)} sub={<span className={pnlTone(lv.unrealized)}>Unrealised {signed(lv.unrealized, 0)}</span>} />
            </Card>
            <Card>
              <Stat
                label="vs Nifty 50"
                value={<span className={pnlTone(lv.totalPct - (lv.niftyPct ?? 0))}>{lv.niftyPct === null ? "—" : `${signed(lv.totalPct - lv.niftyPct, 2)} pts`}</span>}
                sub={`Nifty ${signedPct(lv.niftyPct)} since ${day(p.created_at, false)}`}
                title="The portfolio's return minus the Nifty 50's over the same time"
              />
            </Card>
            <Card>
              <Stat
                label="Booked"
                value={<span className={pnlTone(p.realized_pnl)}>{signed(p.realized_pnl, 0)}</span>}
                sub={`${p.closed_trades} sells${p.win_rate !== null ? ` · ${Math.round(100 * p.win_rate)}% won` : ""} · charges ${rs(p.charges_paid, 0)}`}
              />
            </Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
            <div className="min-w-0 space-y-6">
              <HoldingsCard p={p} holdings={lv.holdings} onSell={p.kind === "manual" ? (h) => setSellOf({ symbol: h.symbol, quantity: h.quantity }) : undefined} />
              <OrdersCard p={p} onChanged={port.refresh} />
            </div>
            <div className="min-w-0 space-y-6">
              {p.kind === "manual" ? (
                <OrderTicket p={p} sellOf={sellOf} onDone={() => { setSellOf(null); port.refresh(); }} />
              ) : (
                <SignalsCard p={p} />
              )}
              <Card>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-ink-2">
                    Made {dateTime(p.created_at)} with {rs(p.starting_cash, 0)}
                  </span>
                  <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={remove}>
                    Delete
                  </Button>
                </div>
              </Card>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --- create ----------------------------------------------------------------------------------------------------------------

function CreatePortfolio({ first, noSignals, onCreated, onCancel }: { first: boolean; noSignals?: boolean; onCreated: (id: string) => void; onCancel?: () => void }) {
  const { toast } = useFeedback();
  const [kind, setKind] = useState<"manual" | "signals">("manual");
  const [name, setName] = useState("My paper portfolio");
  const [cash, setCash] = useState("1000000");
  const [agentId, setAgentId] = useState("");
  const [minConf, setMinConf] = useState<"low" | "medium" | "high">("medium");
  const [alloc, setAlloc] = useState("10");
  const [busy, setBusy] = useState(false);
  const [agents, setAgents] = useState<Agent[]>([]);
  useEffect(() => {
    getAgents().then(setAgents).catch(() => setAgents([]));
  }, []);

  const create = async () => {
    const c = Number(cash.replace(/,/g, ""));
    if (!Number.isFinite(c) || c < 10_000) return toast("Starting cash is at least ₹10,000.", "error");
    setBusy(true);
    try {
      const p = await api.createPortfolio({
        name: name.trim() || (kind === "signals" ? "Agents' signals" : "My paper portfolio"),
        starting_cash: c,
        kind,
        signals: kind === "signals" ? { agent_id: agentId || null, min_confidence: minConf, allocation_pct: Number(alloc) || 10 } : undefined,
      });
      toast(kind === "signals" ? "Signals portfolio made: it trades each new actionable signal from now on." : "Portfolio made. Place your first order on the right.", "ok");
      onCreated(p.id);
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-6">
      <CardHeader
        title={first ? "Start a paper portfolio" : "New paper portfolio"}
        icon={<Wallet className="size-4" />}
        subtitle={
          noSignals
            ? "Trade it yourself. On this server only the strategies switched on on the Strategies page trade; their trades are on the Auto trader page."
            : "Trade it yourself, or let it follow the agents’ signals so their real record shows in rupees."
        }
        right={onCancel && <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={onCancel} aria-label="Close" />}
      />
      <div className="grid gap-4 md:grid-cols-3">
        {!noSignals && (
        <Field label="Who trades it" className="md:col-span-3">
          <Segmented
            value={kind}
            onChange={(v) => {
              setKind(v);
              setName(v === "signals" ? "Agents' signals" : "My paper portfolio");
            }}
            options={[
              { value: "manual", label: "I trade it" },
              { value: "signals", label: "It follows the agents’ signals" },
            ]}
            label="Who trades it"
          />
        </Field>
        )}
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} maxLength={200} />
        </Field>
        <Field label="Starting cash (₹)" hint={Number(cash) ? rs(Number(cash), 0) : undefined}>
          <input value={cash} onChange={(e) => setCash(e.target.value)} inputMode="numeric" className={inputClass} />
        </Field>
        {kind === "signals" && (
          <>
            <Field label="Follow">
              <select value={agentId} onChange={(e) => setAgentId(e.target.value)} className={inputClass}>
                <option value="">Every agent</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Minimum confidence">
              <Segmented
                value={minConf}
                onChange={setMinConf}
                options={[
                  { value: "low", label: "Low" },
                  { value: "medium", label: "Medium" },
                  { value: "high", label: "High" },
                ]}
                label="Minimum confidence"
              />
            </Field>
            <Field label="Each buy uses (% of starting cash)">
              <input value={alloc} onChange={(e) => setAlloc(e.target.value)} inputMode="decimal" className={inputClass} />
            </Field>
            <p className="text-xs text-ink-2 md:col-span-3">
              From now on: a BULLISH signal buys and holds until its target date; a BEARISH one sells what is held (no short selling). “No signal” and low-confidence ones are counted, not traded. Indices are bought through NIFTYBEES / BANKBEES, MCX gold and silver through GOLDBEES / SILVERBEES.
            </p>
          </>
        )}
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="primary" icon={<Plus className="size-4" />} busy={busy} onClick={create}>
          Create portfolio
        </Button>
      </div>
    </Card>
  );
}

// --- holdings and orders -----------------------------------------------------------------------------------------------------

function HoldingsCard({ p, holdings, onSell }: { p: Portfolio; holdings: Holding[]; onSell?: (h: Holding) => void }) {
  return (
    <Card pad={false}>
      <div className="px-5 pt-5">
        <CardHeader title="Holdings" icon={<Briefcase className="size-4" />} subtitle={holdings.length ? `${holdings.length} position${holdings.length > 1 ? "s" : ""}` : undefined} />
      </div>
      {!holdings.length ? (
        <p className="px-5 pb-5 text-sm text-ink-2">
          {p.kind === "signals" ? "Nothing held yet: it buys on the next actionable BULLISH signal." : "Nothing held yet. Buy something with the order ticket."}
          {p.pending ? ` ${p.pending} order${p.pending > 1 ? "s" : ""} waiting for the next open.` : ""}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
              <tr>
                <th className="px-5 py-2 font-medium">Instrument</th>
                <th className="px-3 py-2 text-right font-medium">Qty</th>
                <th className="px-3 py-2 text-right font-medium">Avg price</th>
                <th className="px-3 py-2 text-right font-medium">Price</th>
                <th className="px-3 py-2 text-right font-medium">Value</th>
                <th className="px-3 py-2 text-right font-medium">P&amp;L</th>
                <th className="px-3 py-2 text-right font-medium">Today</th>
                {p.kind === "signals" && <th className="px-3 py-2 font-medium">Sold on</th>}
                {onSell && <th className="px-5 py-2" />}
              </tr>
            </thead>
            <tbody>
              {holdings.map((h) => (
                <tr key={h.symbol} className="border-b border-line last:border-0">
                  <td className="px-5 py-2.5">
                    <Link to={`/instrument/${encodeURIComponent(h.symbol)}`} className="font-medium hover:text-accent">
                      {h.symbol.replace(/\.(NS|BO)$/, "")}
                    </Link>
                    <div className="text-xs text-ink-3">{h.market_open ? "Market open" : "Market closed"}</div>
                  </td>
                  <td className="num px-3 py-2.5 text-right">{h.quantity.toLocaleString("en-IN")}</td>
                  <td className="num px-3 py-2.5 text-right">{rs(h.avg_price)}</td>
                  <td className="num px-3 py-2.5 text-right">
                    <Flash value={h.price}>{rs(h.price)}</Flash>
                  </td>
                  <td className="num px-3 py-2.5 text-right">{rs(h.value, 0)}</td>
                  <td className={cx("num px-3 py-2.5 text-right", pnlTone(h.pnl))}>
                    {signed(h.pnl, 0)}
                    <div className="text-xs">{signedPct(h.pnl_pct)}</div>
                  </td>
                  <td className={cx("num px-3 py-2.5 text-right", pnlTone(h.day_pnl))}>{signed(h.day_pnl, 0)}</td>
                  {p.kind === "signals" && <td className="px-3 py-2.5 text-xs text-ink-2">{h.exit_on ? day(h.exit_on) : "—"}</td>}
                  {onSell && (
                    <td className="px-5 py-2.5 text-right">
                      <Button size="sm" onClick={() => onSell(h)}>
                        Sell
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

const STATUS_TONE: Record<PaperOrder["status"], "up" | "warn" | "neutral" | "down"> = { filled: "up", pending: "warn", cancelled: "neutral", rejected: "down" };
const SOURCE: Record<PaperOrder["source"], string> = { manual: "You", signal: "Signal", exit: "Signal exit" };

function OrdersCard({ p, onChanged }: { p: Portfolio; onChanged: () => void }) {
  const { toast } = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const rows = all ? p.orders : p.orders.slice(0, 15);
  const cancel = async (o: PaperOrder) => {
    setBusy(o.id);
    try {
      await api.cancelOrder(p.id, o.id);
      toast("Order cancelled.", "ok");
      onChanged();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card pad={false}>
      <div className="px-5 pt-5">
        <CardHeader title="Orders" subtitle="Market orders fill at the live price while the exchange is open; outside it they wait for the next open." />
      </div>
      {!p.orders.length ? (
        <p className="px-5 pb-5 text-sm text-ink-2">No orders yet.</p>
      ) : (
        <>
          <div className="table-wrap">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
                <tr>
                  <th className="px-5 py-2 font-medium">Time</th>
                  <th className="px-3 py-2 font-medium">Order</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 text-right font-medium">Price</th>
                  <th className="px-3 py-2 text-right font-medium">Charges</th>
                  <th className="px-3 py-2 text-right font-medium">Booked P&amp;L</th>
                  <th className="px-3 py-2 font-medium">By</th>
                  <th className="px-5 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id} className="border-b border-line last:border-0" title={o.note || undefined}>
                    <td className="px-5 py-2.5 text-xs text-ink-2">{dateTime(o.filled_at || o.created_at)}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={o.side === "buy" ? "up" : "down"}>{o.side === "buy" ? "Buy" : "Sell"}</Badge> <span className="num">{o.quantity.toLocaleString("en-IN")}</span>{" "}
                      <span className="font-medium">{o.symbol.replace(/\.(NS|BO)$/, "")}</span>
                      {o.note && <div className="max-w-[260px] truncate text-xs text-ink-3">{o.note}</div>}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={STATUS_TONE[o.status]}>{o.status === "pending" ? "Waiting for open" : o.status[0].toUpperCase() + o.status.slice(1)}</Badge>
                    </td>
                    <td className="num px-3 py-2.5 text-right">{o.price !== null ? rs(o.price) : "—"}</td>
                    <td className="num px-3 py-2.5 text-right text-ink-2">{o.charges !== null ? rs(o.charges) : "—"}</td>
                    <td className={cx("num px-3 py-2.5 text-right", pnlTone(o.realized_pnl))}>{o.realized_pnl !== null ? signed(o.realized_pnl, 0) : "—"}</td>
                    <td className="px-3 py-2.5 text-xs text-ink-2">{SOURCE[o.source]}</td>
                    <td className="px-5 py-2.5 text-right">
                      {o.status === "pending" && (
                        <Button size="sm" variant="ghost" busy={busy === o.id} onClick={() => cancel(o)}>
                          Cancel
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {p.orders.length > 15 && (
            <div className="border-t border-line px-5 py-2 text-center">
              <Button size="sm" variant="ghost" onClick={() => setAll((a) => !a)}>
                {all ? "Show fewer" : `Show all ${p.orders.length}`}
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

// --- the order ticket -----------------------------------------------------------------------------------------------------------

function OrderTicket({ p, sellOf, onDone }: { p: Portfolio; sellOf: { symbol: string; quantity: number } | null; onDone: () => void }) {
  const { toast } = useFeedback();
  const [inst, setInst] = useState<SearchMatch | null>(null);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [qty, setQty] = useState("1");
  const [busy, setBusy] = useState(false);
  const [pv, setPv] = useState<OrderPreview | null>(null);
  const [pvErr, setPvErr] = useState<string | null>(null);
  const [showCharges, setShowCharges] = useState(false);
  const q = Number(qty);
  const key = useDebounced(inst && q >= 1 && Number.isInteger(q) ? `${inst.symbol}|${side}|${q}` : "", 300);
  useLive(inst ? [inst.symbol] : []);
  const tick = inst ? liveStore.tick(inst.symbol) : undefined;

  useEffect(() => {
    if (sellOf) {
      setInst({ symbol: sellOf.symbol, name: sellOf.symbol.replace(/\.(NS|BO)$/, ""), kind: "stock" });
      setSide("sell");
      setQty(String(sellOf.quantity));
    }
  }, [sellOf]);

  useEffect(() => {
    if (!key) {
      setPv(null);
      setPvErr(null);
      return;
    }
    const [symbol, s, n] = key.split("|");
    let stop = false;
    api
      .previewOrder(p.id, { symbol, side: s as "buy" | "sell", quantity: Number(n) })
      .then((r) => !stop && (setPv(r), setPvErr(null)))
      .catch((e) => !stop && (setPv(null), setPvErr(friendlyError(e))));
    return () => {
      stop = true;
    };
  }, [key, p.id, p.cash]);

  const px = tick && pv && tick.price ? tick.price : pv?.price;
  const value = px !== undefined && q ? px * q : undefined;

  const place = async () => {
    if (!inst) return toast("Pick a share or ETF first.", "error");
    if (!(q >= 1 && Number.isInteger(q))) return toast("Quantity is a whole number of shares, at least 1.", "error");
    setBusy(true);
    try {
      const o = await api.placeOrder(p.id, { symbol: inst.symbol, side, quantity: q });
      toast(
        o.status === "filled"
          ? `${side === "buy" ? "Bought" : "Sold"} ${q} ${inst.symbol.replace(/\.(NS|BO)$/, "")} at ${rs(o.price)}.`
          : `Order placed: the exchange is closed, so it fills at the next open.`,
        "ok",
      );
      onDone();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Order ticket" icon={<ShoppingCart className="size-4" />} subtitle="A market order at the live price, with delivery charges." />
      <div className="space-y-3">
        <SymbolPicker value={inst} onPick={setInst} label="Share or ETF" placeholder="Search a share or ETF" quick={QUICK} allow={tradable} />
        <div className="flex items-end gap-2">
          <Segmented
            value={side}
            onChange={setSide}
            options={[
              { value: "buy", label: "Buy" },
              { value: "sell", label: "Sell" },
            ]}
            label="Buy or sell"
          />
          <Field label="Quantity" className="flex-1">
            <div className="flex gap-1.5">
              <input value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className={inputClass} aria-label="Quantity" />
              {pv && pv.max_quantity > 0 && (
                <Button variant="ghost" onClick={() => setQty(String(pv.max_quantity))} title={side === "buy" ? "As many as the cash buys" : "Everything held"}>
                  Max
                </Button>
              )}
            </div>
          </Field>
        </div>
        {pvErr && <Notice tone="warn">{pvErr}</Notice>}
        {pv && (
          <div className="rounded-lg bg-surface-2 p-3 text-sm">
            <dl className="space-y-1.5">
              <div className="flex justify-between">
                <dt className="text-ink-2">Price{tick ? " (live)" : ""}</dt>
                <dd className="num">{rs(px)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-2">Value</dt>
                <dd className="num">{rs(value)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>
                  <button className="inline-flex items-center gap-1 text-ink-2 hover:text-ink" onClick={() => setShowCharges((s) => !s)} aria-expanded={showCharges}>
                    Charges <ChevronDown className={cx("size-3.5 transition-transform", showCharges && "rotate-180")} aria-hidden />
                  </button>
                </dt>
                <dd className="num">{rs(pv.charges.total)}</dd>
              </div>
              {showCharges && (
                <div className="space-y-1 border-l-2 border-line pl-3 text-xs text-ink-2">
                  {[
                    ["STT", pv.charges.stt],
                    ["Exchange", pv.charges.exchange],
                    ["SEBI", pv.charges.sebi],
                    ["Stamp duty", pv.charges.stamp_duty],
                    ["GST", pv.charges.gst],
                    ["DP (sell)", pv.charges.dp],
                  ].map(([k, v]) => (
                    <div key={k as string} className="flex justify-between">
                      <span>{k}</span>
                      <span className="num">{rs(v as number)}</span>
                    </div>
                  ))}
                  <p className="pt-1 text-ink-3">Delivery charges as a discount broker bills them; close to, not exactly, any contract note.</p>
                </div>
              )}
              <div className="flex justify-between border-t border-line pt-1.5 font-medium">
                <dt>{side === "buy" ? "You pay" : "You get"}</dt>
                <dd className="num">{rs(value !== undefined ? (side === "buy" ? value + pv.charges.total : value - pv.charges.total) : undefined)}</dd>
              </div>
              <div className="flex justify-between text-xs text-ink-2">
                <dt>Cash after</dt>
                <dd className="num">{rs(pv.cash_after)}</dd>
              </div>
            </dl>
            <p className={cx("mt-2 text-xs", pv.market_open ? "text-ink-2" : "text-warn")}>Fills {pv.fills}.</p>
            {pv.problem && <p className="mt-1 text-xs text-down">{pv.problem[0].toUpperCase() + pv.problem.slice(1)}.</p>}
          </div>
        )}
        <Button variant="primary" className="w-full" busy={busy} disabled={!inst || Boolean(pv?.problem)} onClick={place}>
          {side === "buy" ? "Buy" : "Sell"}
          {inst ? ` ${q || ""} ${inst.symbol.replace(/\.(NS|BO)$/, "")}` : ""}
        </Button>
      </div>
    </Card>
  );
}

// --- the signals portfolio -------------------------------------------------------------------------------------------------------

function SignalsCard({ p }: { p: Portfolio }) {
  const [agents, setAgents] = useState<Agent[]>([]);
  useEffect(() => {
    getAgents().then(setAgents).catch(() => setAgents([]));
  }, []);
  const s = p.settings;
  const counts = s.counts || {};
  const following = s.agent_id ? agents.find((a) => a.id === s.agent_id)?.name || "one agent" : "every agent";
  const log = p.signal_log || [];
  return (
    <Card>
      <CardHeader title="Follows the signals" icon={<Bot className="size-4" />} subtitle={`Of ${following}, confidence ${s.min_confidence}+, ${s.allocation_pct}% of the starting cash per buy.`} />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {Object.entries(DECISIONS).map(([k, d]) => (
          <Badge key={k} tone={counts[k] ? d.tone : "neutral"} className={cx(!counts[k] && "opacity-60")}>
            {d.label} {counts[k] || 0}
          </Badge>
        ))}
      </div>
      {!log.length ? (
        <Empty title="No signal yet" icon={<Bot className="size-5" />}>
          Each prediction an agent makes from now on is looked at here within a minute: run a prediction on any instrument page, or let a scheduled report run.
        </Empty>
      ) : (
        <ul className="max-h-[420px] space-y-2.5 overflow-y-auto">
          {log.map((e, i) => (
            <li key={i} className="text-sm">
              <div className="flex items-center gap-2">
                <Badge tone={DECISIONS[e.decision]?.tone || "neutral"}>{DECISIONS[e.decision]?.label || e.decision}</Badge>
                <span className="font-medium">{e.symbol}</span>
                <span className="ml-auto text-xs text-ink-3">{ago(e.time)}</span>
              </div>
              <p className="mt-0.5 text-xs text-ink-2">{e.why}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-ink-3">
        Only BULLISH / BEARISH signals at or above the minimum confidence trade. Today the validation finds no reliable edge, so most predictions end as “No signal”: that is the honest outcome, and this page keeps the score either way.
      </p>
    </Card>
  );
}
