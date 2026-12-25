// The owner's real Upstox account: the daily sign-in, the Demo / Real switch, funds, holdings, positions, orders, trades,
// earlier trades, real orders by hand, and which agents may trade real money. The admin only.

import { Bot, CircleCheck, CircleX, Copy, Landmark, LogIn, LogOut, RefreshCw, ShieldAlert, ShoppingCart, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RealDialog } from "../components/AccountSwitch";
import { useFeedback } from "../components/feedback";
import { SymbolPicker } from "../components/SymbolPicker";
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, Loading, Notice, PageHeader, Segmented, Stat, Tabs, cx, inputClass } from "../components/ui";
import { ORDER_TYPES, WORKING, account, refreshAccountMode, useAccountMode, type AccountState, type OrderType, type RealOrder, type Summary } from "../lib/account";
import { friendlyError } from "../lib/api";
import { useMe } from "../lib/auth";
import { dateTime, price, signed } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import { liveStore, useLive } from "../lib/live";
import type { SearchMatch } from "../lib/types";

const rs = (x: number | null | undefined, d = 2) => price(x, "INR", d);
const tone = (x: number | null | undefined) => (x == null || x === 0 ? "text-ink" : x > 0 ? "text-up" : "text-down");
const QUICK: SearchMatch[] = [
  { symbol: "RELIANCE.NS", name: "Reliance Industries", kind: "stock" },
  { symbol: "HDFCBANK.NS", name: "HDFC Bank", kind: "stock" },
  { symbol: "SBIN.NS", name: "State Bank of India", kind: "stock" },
  { symbol: "NIFTYBEES.NS", name: "Nippon India Nifty 50 ETF", kind: "etf" },
];
const tradable = (m: SearchMatch) => (/\.(NS|BO)$/.test(m.symbol) ? null : "Orders by hand are for NSE / BSE shares and ETFs");

export default function RealAccount() {
  const me = useMe();
  if (me && me.role !== "admin") {
    return (
      <div className="space-y-6">
        <PageHeader title="Upstox account" subtitle="The owner's real account." />
        <Notice tone="neutral" icon={<ShieldAlert className="size-4" />}>
          Only the admin can see or use the real Upstox account.
        </Notice>
      </div>
    );
  }
  return <Owner />;
}

function Owner() {
  const { toast, confirm } = useFeedback();
  const [params, setParams] = useSearchParams();
  const st = useApi(() => account.state(), []);
  const s = st.data;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // The header's switch (or a sign-in ending) changes what this page may do: read the state again.
  const m = useAccountMode();
  const modeKey = m ? `${m.mode}|${m.real_on}|${m.connected}` : "";
  const firstKey = useRef(modeKey);
  useEffect(() => {
    if (!modeKey || modeKey === firstKey.current) return;
    firstKey.current = modeKey;
    st.reload();
  }, [modeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Back from Upstox's sign-in page (said once, even when the effect runs twice).
  const said = useRef("");
  useEffect(() => {
    const r = params.get("upstox");
    if (!r || said.current === params.toString()) return;
    said.current = params.toString();
    if (r === "connected") toast("Upstox connected. It stays connected until 3:30 tonight.", "ok");
    else toast(params.get("reason") || "The Upstox sign-in did not finish. Press Connect Upstox again.", "error");
    setParams({}, { replace: true });
    void refreshAccountMode();
    st.reload();
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async () => {
    setBusy("connect");
    try {
      const { url } = await account.connect();
      window.location.assign(url);
    } catch (e) {
      toast(friendlyError(e), "error");
      setBusy(null);
    }
  };
  const disconnect = async () => {
    const ok = await confirm({
      title: "Sign out of Upstox here?",
      body: s?.mode === "real" ? "Nothing new reaches Upstox until you connect again; agents trade on paper meanwhile. Open positions stay at Upstox." : "You can connect again at any time.",
      confirmLabel: "Sign out",
      danger: true,
    });
    if (!ok) return;
    setBusy("disconnect");
    try {
      await account.disconnect();
      toast("Signed out of Upstox.", "ok");
      await refreshAccountMode();
      st.reload();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  const toDemo = async () => {
    try {
      await account.setMode("demo");
      await refreshAccountMode();
      st.reload();
      toast("Demo account: everything trades on paper again.", "ok");
    } catch (e) {
      toast(friendlyError(e), "error");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Upstox account"
        subtitle="Your real account at Upstox: sign in once a day, see what it holds, place real orders, and choose which agents may trade real money."
        right={
          s?.connected ? (
            <Button icon={<LogOut className="size-4" />} onClick={() => void disconnect()} busy={busy === "disconnect"}>
              Sign out of Upstox
            </Button>
          ) : (
            <Button variant="primary" icon={<LogIn className="size-4" />} onClick={() => void connect()} busy={busy === "connect"} disabled={!!s?.setup_problems.length}>
              Connect Upstox
            </Button>
          )
        }
      />
      {st.error && <ErrorNote message={st.error} onRetry={st.reload} />}
      {!s && !st.error && <Loading />}
      {s && (
        <>
          {s.setup_problems.length > 0 && <Setup s={s} />}
          <div className="grid gap-4 lg:grid-cols-3">
            <Connection s={s} />
            <ModeCard
              s={s}
              onReal={() => setAsking(true)}
              onDemo={() =>
                void confirm({ title: "Switch to the demo account?", body: "New orders go back to paper trading. Positions open at Upstox stay there.", confirmLabel: "Switch to demo" }).then(
                  (ok) => {
                    if (ok) void toDemo();
                  },
                )
              }
            />
            <LimitCard s={s} onSaved={st.reload} />
          </div>
          {s.connected && <Live s={s} />}
          <Agents s={s} />
        </>
      )}
      {asking && (
        <RealDialog
          onClose={() => {
            setAsking(false);
            st.reload();
          }}
        />
      )}
    </div>
  );
}

function Setup({ s }: { s: AccountState }) {
  const { toast } = useFeedback();
  return (
    <Card>
      <CardHeader title="Set up the Upstox sign-in (once)" icon={<ShieldAlert className="size-4" />} subtitle="The server needs your Upstox app's keys before Connect Upstox works." />
      <ol className="list-decimal space-y-2 pl-5 text-sm text-ink-2">
        <li>
          Open the Upstox developer console, open your app (or make one), and set its <b>Redirect URL</b> to exactly:
          <span className="mt-1 flex items-center gap-2">
            <code className="min-w-0 break-all rounded bg-surface-2 px-2 py-1 font-mono text-xs text-ink">{s.redirect_uri || "(set PUBLIC_URL or UPSTOX_REDIRECT_URI on the server)"}</code>
            {s.redirect_uri && (
              <button
                className="shrink-0 rounded p-1 text-ink-3 hover:text-ink"
                aria-label="Copy the redirect URL"
                onClick={() => void navigator.clipboard.writeText(s.redirect_uri).then(() => toast("Redirect URL copied.", "ok"))}
              >
                <Copy className="size-4" />
              </button>
            )}
          </span>
        </li>
        <li>
          On Render, open the <b>backend</b> service → Environment, add <code className="font-mono text-xs">UPSTOX_API_KEY</code> and{" "}
          <code className="font-mono text-xs">UPSTOX_API_SECRET</code> from that app, and save (it redeploys).
        </li>
        <li>For real orders, also set <code className="font-mono text-xs">LIVE_TRADING_ENABLED=1</code> and register the server's static IP in the Upstox app.</li>
      </ol>
      <ul className="mt-3 space-y-1 text-xs text-down">
        {s.setup_problems.map((p) => (
          <li key={p}>• {p}</li>
        ))}
      </ul>
    </Card>
  );
}

function Check({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      {ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-up" aria-hidden /> : <CircleX className="mt-0.5 size-4 shrink-0 text-down" aria-hidden />}
      <span className="min-w-0 text-ink-2">{children}</span>
    </li>
  );
}

function Connection({ s }: { s: AccountState }) {
  const x = s.session;
  return (
    <Card>
      <CardHeader title="Upstox sign-in" icon={<Landmark className="size-4" />} />
      {s.connected && x ? (
        <div className="space-y-1.5 text-sm">
          <div className="flex items-center gap-2">
            <Badge tone="up">Connected</Badge>
            <span className="font-medium text-ink">{x.user_name || "Your account"}</span>
            {x.user_id && <span className="font-mono text-xs text-ink-3">{x.user_id}</span>}
          </div>
          {x.expires_at && <div className="text-ink-2">Until {dateTime(x.expires_at)}; sign in again after that.</div>}
          {x.source === "server" && <div className="text-ink-2">Using the token set on the server (UPSTOX_TRADING_TOKEN).</div>}
        </div>
      ) : (
        <div className="space-y-1.5 text-sm text-ink-2">
          <Badge tone="neutral">Not connected</Badge>
          <p>Press Connect Upstox and sign in with your Upstox PIN / OTP. It ends every day at 3:30 IST.</p>
        </div>
      )}
    </Card>
  );
}

function ModeCard({ s, onReal, onDemo }: { s: AccountState; onReal: () => void; onDemo: () => void }) {
  const real = s.mode === "real";
  return (
    <Card>
      <CardHeader title="Account in use" icon={real ? <Landmark className="size-4" /> : <Bot className="size-4" />} />
      <div className="flex items-center gap-2">
        <Badge tone={real ? "down" : "neutral"}>{real ? "Real account" : "Demo account"}</Badge>
        {real && !s.real_on && <Badge tone="warn">Not reaching Upstox</Badge>}
      </div>
      <ul className="mt-3 space-y-1.5">
        <Check ok={s.real_orders_enabled}>Real orders allowed on the server{!s.real_orders_enabled && " (LIVE_TRADING_ENABLED=1 is not set)"}</Check>
        <Check ok={s.connected}>Upstox connected today</Check>
        <Check ok={!s.kill_all}>Kill switch off</Check>
      </ul>
      <div className="mt-4">
        {real ? (
          <Button onClick={onDemo}>Switch to demo</Button>
        ) : (
          <Button variant="danger" onClick={onReal} icon={<Landmark className="size-4" />}>
            Switch to real…
          </Button>
        )}
      </div>
    </Card>
  );
}

function LimitCard({ s, onSaved }: { s: AccountState; onSaved: () => void }) {
  const { toast } = useFeedback();
  const [v, setV] = useState(String(s.manual_max_order_value));
  const [busy, setBusy] = useState(false);
  const n = Number(v);
  const bad = !Number.isFinite(n) || n < 1000 || n > 10_000_000;
  return (
    <Card>
      <CardHeader title="Most per order (by hand)" icon={<ShieldAlert className="size-4" />} subtitle="A real order you place here may not be worth more than this." />
      <div className="flex items-end gap-2">
        <Field label="₹ per order" error={bad ? "Between ₹1,000 and ₹1,00,00,000." : null} className="flex-1">
          <input value={v} onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className={cx(inputClass, "num")} />
        </Field>
        <Button
          disabled={bad || n === s.manual_max_order_value}
          busy={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await account.setLimit(n);
              toast(`Orders by hand may be worth up to ${rs(n, 0)}.`, "ok");
              onSaved();
            } catch (e) {
              toast(friendlyError(e), "error");
            } finally {
              setBusy(false);
            }
          }}
        >
          Save
        </Button>
      </div>
      <p className="mt-2 text-xs text-ink-3">Each agent has its own limit on the Safety page.</p>
    </Card>
  );
}

type Tab = "positions" | "holdings" | "orders" | "trades" | "history";

function Live({ s }: { s: AccountState }) {
  const sum = useApi(() => account.summary(), []);
  const [tab, setTab] = useState<Tab>("positions");
  useEvery(sum.reload, 30_000);
  const d = sum.data;
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-4">
        <Card>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">Account now</h2>
            <Button size="sm" variant="ghost" icon={<RefreshCw className="size-3.5" />} onClick={sum.reload} busy={sum.loading}>
              Refresh
            </Button>
          </div>
          {sum.error && <ErrorNote message={sum.error} onRetry={sum.reload} />}
          {!d && !sum.error && <Loading />}
          {d && <Tiles d={d} />}
        </Card>
        <Card>
          <Tabs<Tab>
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "positions", label: `Positions${d?.positions ? ` (${d.positions.filter((p) => p.qty).length})` : ""}` },
              { value: "holdings", label: `Holdings${d?.holdings ? ` (${d.holdings.length})` : ""}` },
              { value: "orders", label: "Orders today" },
              { value: "trades", label: "Trades today" },
              { value: "history", label: "Earlier trades" },
            ]}
          />
          <div className="pt-4">
            {tab === "positions" && <Positions d={d} onDone={sum.reload} />}
            {tab === "holdings" && <Holdings d={d} />}
            {tab === "orders" && <Orders realOn={s.real_on} />}
            {tab === "trades" && <Trades />}
            {tab === "history" && <History />}
          </div>
        </Card>
      </div>
      <Ticket s={s} onDone={sum.reload} />
    </div>
  );
}

function Tiles({ d }: { d: Summary }) {
  const eq = d.funds?.equity;
  const t = d.totals;
  return (
    <>
      {Object.entries(d.errors).map(([k, v]) => (
        <Notice key={k} tone="warn" className="mb-3">
          {k}: {v}
        </Notice>
      ))}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 2xl:grid-cols-6">
        <Stat label="Available to trade" value={rs(eq?.available, 0)} sub={eq?.payin ? `incl. ${rs(eq.payin, 0)} added today` : "equity"} />
        <Stat label="Margin used" value={rs(eq?.used, 0)} />
        <Stat label="Holdings value" value={rs(t.holdings_value, 0)} sub={`invested ${rs(t.invested, 0)}`} />
        <Stat label="Holdings P&L" value={<span className={tone(t.holdings_pnl)}>{signed(t.holdings_pnl, 0)}</span>} />
        <Stat label="Holdings today" value={<span className={tone(t.day_change)}>{signed(t.day_change, 0)}</span>} />
        <Stat label="Positions P&L" value={<span className={tone(t.positions_pnl)}>{signed(t.positions_pnl, 0)}</span>} sub={`${t.open_positions} open`} />
      </div>
    </>
  );
}

function Table({ head, children, min = 640 }: { head: string[]; children: ReactNode; min?: number }) {
  return (
    <div className="table-wrap -mx-1">
      <table className="w-full text-sm" style={{ minWidth: min }}>
        <thead>
          <tr className="border-b border-line text-left text-xs text-ink-3">
            {head.map((h, i) => (
              <th key={h} className={cx("px-2 py-2 font-medium", i > 0 && "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Positions({ d, onDone }: { d?: Summary; onDone: () => void }) {
  const { confirm, toast } = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  const rows = (d?.positions || []).filter((p) => p.qty || p.realised);
  if (!d) return <Loading />;
  if (!rows.length) return <Empty title="No positions today">Intraday and F&O positions show here.</Empty>;
  return (
    <Table head={["Instrument", "Qty", "Avg", "LTP", "P&L", ""]}>
      {rows.map((p) => (
        <tr key={`${p.instrument_key}|${p.product}`} className="border-b border-line last:border-b-0">
          <td className="px-2 py-2.5">
            <div className="font-medium text-ink">{p.symbol}</div>
            <div className="text-xs text-ink-3">
              {p.exchange} · {p.product === "I" ? "Intraday" : p.product === "D" ? "Delivery" : p.product}
            </div>
          </td>
          <td className={cx("num px-2 text-right", p.qty < 0 && "text-down")}>{p.qty}</td>
          <td className="num px-2 text-right">{rs(p.avg)}</td>
          <td className="num px-2 text-right">{rs(p.ltp)}</td>
          <td className={cx("num px-2 text-right font-medium", tone(p.pnl))}>{signed(p.pnl)}</td>
          <td className="px-2 text-right">
            {p.qty !== 0 && (
              <Button
                size="sm"
                variant="danger"
                busy={busy === p.instrument_key}
                onClick={async () => {
                  const ok = await confirm({
                    title: `Close ${p.symbol} now?`,
                    body: `A REAL market order to ${p.qty > 0 ? "sell" : "buy"} ${Math.abs(p.qty)} goes to Upstox now.`,
                    confirmLabel: "Close at market",
                    danger: true,
                  });
                  if (!ok) return;
                  setBusy(p.instrument_key);
                  try {
                    const r = await account.exit(p.instrument_key, p.product);
                    toast(r.status === "filled" ? `${p.symbol} closed at ${rs(r.avg_price)}.` : `${p.symbol}: ${r.status}${r.note ? ` (${r.note})` : ""}.`, r.status === "filled" ? "ok" : "info");
                    onDone();
                  } catch (e) {
                    toast(friendlyError(e), "error");
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                Exit
              </Button>
            )}
          </td>
        </tr>
      ))}
    </Table>
  );
}

function Holdings({ d }: { d?: Summary }) {
  if (!d) return <Loading />;
  const rows = d.holdings || [];
  if (!rows.length) return <Empty title="No holdings">Shares you keep (delivery) show here.</Empty>;
  return (
    <Table head={["Share", "Qty", "Avg", "LTP", "Value", "P&L", "Today"]} min={720}>
      {rows.map((h) => (
        <tr key={h.instrument_key || h.symbol} className="border-b border-line last:border-b-0">
          <td className="px-2 py-2.5">
            <div className="font-medium text-ink">{h.symbol}</div>
            <div className="max-w-[220px] truncate text-xs text-ink-3">{h.name}</div>
          </td>
          <td className="num px-2 text-right">
            {h.qty}
            {h.t1_qty > 0 && <span className="text-xs text-ink-3"> +{h.t1_qty} T1</span>}
          </td>
          <td className="num px-2 text-right">{rs(h.avg)}</td>
          <td className="num px-2 text-right">{rs(h.ltp)}</td>
          <td className="num px-2 text-right">{rs(h.value, 0)}</td>
          <td className={cx("num px-2 text-right font-medium", tone(h.pnl))}>{signed(h.pnl, 0)}</td>
          <td className={cx("num px-2 text-right", tone(h.day_change_pct))}>{h.day_change_pct == null ? "—" : `${signed(h.day_change_pct)}%`}</td>
        </tr>
      ))}
    </Table>
  );
}

function statusTone(s: string): "up" | "down" | "warn" | "neutral" {
  const x = s.toLowerCase();
  return x === "complete" ? "up" : x === "rejected" || x === "cancelled" ? "down" : WORKING.has(x) ? "warn" : "neutral";
}

function Orders({ realOn }: { realOn: boolean }) {
  const o = useApi(() => account.orders(), []);
  const { confirm, toast } = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  useEvery(o.reload, 20_000);
  if (o.error) return <ErrorNote message={o.error} onRetry={o.reload} />;
  if (!o.data) return <Loading />;
  if (!o.data.orders.length) return <Empty title="No orders today" />;
  const cancel = async (x: RealOrder) => {
    const ok = await confirm({ title: `Cancel this ${x.side} order for ${x.symbol}?`, body: `${x.pending || x.qty} not filled yet will be cancelled at Upstox.`, confirmLabel: "Cancel order", danger: true });
    if (!ok) return;
    setBusy(x.order_id);
    try {
      await account.cancel(x.order_id);
      toast("Order cancelled at Upstox.", "ok");
      o.reload();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      {!realOn && <p className="mb-3 text-xs text-ink-3">On the demo account you can still cancel a working order: it only lowers risk.</p>}
      <Table head={["Time", "Order", "Qty", "Price", "Status", ""]} min={720}>
        {o.data.orders.map((x) => (
          <tr key={x.order_id} className="border-b border-line align-top last:border-b-0">
            <td className="num whitespace-nowrap px-2 py-2.5 text-xs text-ink-2">{(x.placed_at || "").slice(11, 19) || "—"}</td>
            <td className="px-2 py-2.5">
              <div className="font-medium text-ink">
                <span className={x.side === "buy" ? "text-up" : "text-down"}>{x.side.toUpperCase()}</span> {x.symbol}
              </div>
              <div className="text-xs text-ink-3">
                {x.order_type} · {x.product === "I" ? "Intraday" : x.product === "D" ? "Delivery" : x.product}
                {x.tag ? ` · ${x.tag}` : ""}
              </div>
            </td>
            <td className="num px-2 py-2.5 text-right">
              {x.filled}/{x.qty}
            </td>
            <td className="num px-2 py-2.5 text-right">
              {x.avg ? rs(x.avg) : x.price ? rs(x.price) : "Market"}
              {x.trigger ? <div className="text-xs text-ink-3">trigger {rs(x.trigger)}</div> : null}
            </td>
            <td className="px-2 py-2.5 text-right">
              <Badge tone={statusTone(x.status)}>{x.status}</Badge>
              {x.message && <div className="mt-1 max-w-[220px] text-right text-xs text-ink-3">{x.message}</div>}
            </td>
            <td className="px-2 py-2.5 text-right">
              {WORKING.has(x.status.toLowerCase()) && (
                <Button size="sm" busy={busy === x.order_id} onClick={() => void cancel(x)} icon={<X className="size-3.5" />}>
                  Cancel
                </Button>
              )}
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function Trades() {
  const t = useApi(() => account.trades(), []);
  if (t.error) return <ErrorNote message={t.error} onRetry={t.reload} />;
  if (!t.data) return <Loading />;
  if (!t.data.trades.length) return <Empty title="No trades today" />;
  return (
    <Table head={["Time", "Trade", "Qty", "Price", "Value"]}>
      {t.data.trades.map((x) => (
        <tr key={x.trade_id || `${x.order_id}-${x.at}`} className="border-b border-line last:border-b-0">
          <td className="num whitespace-nowrap px-2 py-2.5 text-xs text-ink-2">{(x.at || "").slice(11, 19) || "—"}</td>
          <td className="px-2 py-2.5 font-medium text-ink">
            <span className={x.side === "buy" ? "text-up" : "text-down"}>{x.side.toUpperCase()}</span> {x.symbol}
          </td>
          <td className="num px-2 text-right">{x.qty}</td>
          <td className="num px-2 text-right">{rs(x.price)}</td>
          <td className="num px-2 text-right">{x.price ? rs(x.price * x.qty, 0) : "—"}</td>
        </tr>
      ))}
    </Table>
  );
}

function History() {
  const today = new Date();
  const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const [start, setStart] = useState(iso(new Date(today.getTime() - 30 * 86400000)));
  const [end, setEnd] = useState(iso(today));
  const [segment, setSegment] = useState("EQ");
  const h = useApi(() => account.history(start, end, segment), [start, end, segment]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="From">
          <input type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} className={inputClass} />
        </Field>
        <Field label="To">
          <input type="date" value={end} min={start} max={iso(today)} onChange={(e) => setEnd(e.target.value)} className={inputClass} />
        </Field>
        <Segmented
          value={segment}
          onChange={setSegment}
          label="Segment"
          options={[
            { value: "EQ", label: "Equity" },
            { value: "FO", label: "F&O" },
            { value: "COM", label: "Commodity" },
            { value: "CD", label: "Currency" },
          ]}
        />
      </div>
      {h.error && <ErrorNote message={h.error} onRetry={h.reload} />}
      {!h.data && !h.error && <Loading />}
      {h.data && !h.data.trades.length && <Empty title="No trades in these dates" />}
      {h.data && h.data.trades.length > 0 && (
        <Table head={["Day", "Trade", "Qty", "Price", "Amount"]}>
          {h.data.trades.map((x, i) => (
            <tr key={x.trade_id || i} className="border-b border-line last:border-b-0">
              <td className="num whitespace-nowrap px-2 py-2.5 text-xs text-ink-2">{x.day}</td>
              <td className="px-2 py-2.5 font-medium text-ink">
                <span className={x.side === "buy" ? "text-up" : "text-down"}>{x.side.toUpperCase()}</span> {x.symbol}
              </td>
              <td className="num px-2 text-right">{x.qty}</td>
              <td className="num px-2 text-right">{rs(x.price)}</td>
              <td className="num px-2 text-right">{rs(x.amount ?? (x.price ? x.price * x.qty : null), 0)}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function Ticket({ s, onDone }: { s: AccountState; onDone: () => void }) {
  const { confirm, toast } = useFeedback();
  const [inst, setInst] = useState<SearchMatch | null>(null);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [qty, setQty] = useState("1");
  const [type, setType] = useState<OrderType>("market");
  const [px, setPx] = useState("");
  const [trig, setTrig] = useState("");
  const [product, setProduct] = useState<"D" | "I">("D");
  const [busy, setBusy] = useState(false);
  useLive(inst ? [inst.symbol] : []);
  const tick = inst ? liveStore.tick(inst.symbol) : undefined;
  const q = Number(qty);
  const needPx = type === "limit" || type === "stop_limit";
  const needTrig = type === "stop" || type === "stop_limit";
  const ref = needPx ? Number(px) : needTrig ? Number(trig) : tick?.price;
  const value = ref && q ? ref * q : null;
  const over = value != null && value > s.manual_max_order_value;
  const problem = !s.real_on
    ? s.mode !== "real"
      ? "Switch to the real account to place a real order."
      : "The real account cannot reach Upstox now (see the checks above)."
    : !inst
      ? "Choose a share or ETF."
      : !Number.isInteger(q) || q < 1
        ? "Enter a whole quantity."
        : needPx && !(Number(px) > 0)
          ? "Enter the limit price."
          : needTrig && !(Number(trig) > 0)
            ? "Enter the trigger price."
            : over
              ? `Worth about ${rs(value, 0)}: more than ${rs(s.manual_max_order_value, 0)} per order.`
              : null;

  const place = async () => {
    if (!inst || problem) return;
    const name = inst.symbol.replace(/\.(NS|BO)$/, "");
    const what = `${side.toUpperCase()} ${q} ${name} · ${ORDER_TYPES.find((t) => t.value === type)?.label}${needPx ? ` at ${rs(Number(px))}` : ""}${needTrig ? `, trigger ${rs(Number(trig))}` : ""} · ${product === "D" ? "Delivery" : "Intraday"}`;
    const ok = await confirm({
      title: "Place a REAL order at Upstox?",
      body: (
        <span>
          {what}
          <br />
          {value ? `About ${rs(value, 0)}, plus charges.` : ""} This uses real money.
        </span>
      ),
      confirmLabel: `${side === "buy" ? "Buy" : "Sell"} for real`,
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await account.place({
        symbol: inst.symbol, side, qty: q, order_type: type, product,
        ...(needPx ? { price: Number(px) } : {}), ...(needTrig ? { trigger: Number(trig) } : {}),
      });
      toast(
        r.status === "filled" ? `${side === "buy" ? "Bought" : "Sold"} ${r.filled_qty} ${name} at ${rs(r.avg_price)}.` : `Order sent to Upstox: ${r.status}${r.note ? ` (${r.note})` : ""}.`,
        r.status === "rejected" || r.status === "failed" ? "error" : "ok",
      );
      onDone();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="h-fit">
      <CardHeader title="Real order" icon={<ShoppingCart className="size-4" />} subtitle="Goes to your Upstox account with real money, after you confirm." />
      <div className="space-y-3">
        <SymbolPicker value={inst} onPick={setInst} label="Share or ETF" placeholder="Search a share or ETF" quick={QUICK} allow={tradable} />
        {tick && (
          <div className="text-xs text-ink-2">
            Now <span className="num font-medium text-ink">{rs(tick.price)}</span>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Segmented value={side} onChange={setSide} label="Side" options={[{ value: "buy", label: "Buy" }, { value: "sell", label: "Sell" }]} />
          <Segmented value={product} onChange={setProduct} label="Product" options={[{ value: "D", label: "Delivery" }, { value: "I", label: "Intraday" }]} />
        </div>
        <Field label="Order type" hint={ORDER_TYPES.find((t) => t.value === type)?.hint}>
          <select value={type} onChange={(e) => setType(e.target.value as OrderType)} className={inputClass}>
            {ORDER_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Quantity">
            <input value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className={cx(inputClass, "num")} />
          </Field>
          {needPx && (
            <Field label="Limit price">
              <input value={px} onChange={(e) => setPx(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className={cx(inputClass, "num")} />
            </Field>
          )}
          {needTrig && (
            <Field label="Trigger price">
              <input value={trig} onChange={(e) => setTrig(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className={cx(inputClass, "num")} />
            </Field>
          )}
        </div>
        {value != null && (
          <div className="flex justify-between text-sm">
            <span className="text-ink-2">About</span>
            <span className={cx("num font-medium", over ? "text-down" : "text-ink")}>{rs(value, 0)}</span>
          </div>
        )}
        {problem && <p className="text-xs text-ink-3">{problem}</p>}
        <Button
          variant={side === "buy" ? "primary" : "danger"}
          className="w-full"
          busy={busy}
          disabled={!!problem}
          onClick={() => void place()}
          icon={<Landmark className="size-4" />}
        >
          {side === "buy" ? "Buy" : "Sell"} for real
        </Button>
      </div>
    </Card>
  );
}

function Agents({ s }: { s: AccountState }) {
  return (
    <Card>
      <CardHeader
        title="Agents on the real account"
        icon={<Bot className="size-4" />}
        subtitle="An agent trades real money only when every gate is open: the real account, Upstox connected, its broker set to Upstox (Auto trader settings) and real orders allowed for it on the Safety page."
        right={
          <Link to="/control?tab=safety" className="text-sm font-medium text-accent hover:underline">
            Safety page
          </Link>
        }
      />
      {!s.traders.length && <Empty title="No agents yet" />}
      {s.traders.length > 0 && (
        <ul className="divide-y divide-line">
          {s.traders.map((t) => {
            const shut = t.gates.filter((g) => !g.open);
            return (
              <li key={t.agent_id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                <div className="min-w-0">
                  <div className="font-medium text-ink">{t.name}</div>
                  <div className="text-xs text-ink-3">
                    Broker: {t.broker === "upstox" ? "Upstox" : "paper"}
                    {t.permission?.max_order_value ? ` · most ${rs(t.permission.max_order_value, 0)} an order` : ""}
                  </div>
                  {shut.length > 0 && <div className="mt-1 text-xs text-ink-2">Waiting for: {shut.map((g) => g.gate).join("; ")}</div>}
                </div>
                <Badge tone={t.live ? "down" : "neutral"}>{t.live ? "Real money" : "Paper"}</Badge>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
