import { Info, Layers } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { OiChart } from "../components/charts/OiChart";
import { Flash } from "../components/Flash";
import { SymbolPicker } from "../components/SymbolPicker";
import { Badge, Card, CardHeader, ErrorNote, Field, Loading, PageHeader, Segmented, Stat, cx, inputClass } from "../components/ui";
import { api } from "../lib/api";
import { compact, dateTime, day, plain } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import { liveStore, useLive } from "../lib/live";
import type { OptionRow, SearchMatch } from "../lib/types";

const INDICES = [
  { value: "NIFTY", label: "Nifty" },
  { value: "BANKNIFTY", label: "Bank Nifty" },
  { value: "FINNIFTY", label: "Fin Nifty" },
  { value: "MIDCPNIFTY", label: "Midcap Select" },
  { value: "NIFTYNXT50", label: "Next 50" },
  { value: "SENSEX", label: "Sensex" },
  { value: "BANKEX", label: "Bankex" },
];
const STOCKS: SearchMatch[] = [
  { symbol: "RELIANCE.NS", name: "Reliance Industries", kind: "stock" },
  { symbol: "HDFCBANK.NS", name: "HDFC Bank", kind: "stock" },
  { symbol: "ICICIBANK.NS", name: "ICICI Bank", kind: "stock" },
  { symbol: "INFY.NS", name: "Infosys", kind: "stock" },
  { symbol: "SBIN.NS", name: "State Bank of India", kind: "stock" },
];
const STORE = "mi-options-underlying";

const pts = (x: number | null | undefined, d = 0) => plain(x, "INR", d);

export default function Options() {
  const [under, setUnder] = useState<string>(() => localStorage.getItem(STORE) || "NIFTY");
  const [stock, setStock] = useState<SearchMatch | null>(null);
  const [expiry, setExpiry] = useState<string | undefined>(undefined);
  const [mode, setMode] = useState<"oi" | "chg">("oi");
  const [around, setAround] = useState(15);
  const chain = useApi(() => api.optionChain(under, expiry), [under, expiry]);
  useEvery(chain.refresh, 10_000);
  const c = chain.data && (chain.data.underlying === under || chain.data.symbol === under) ? chain.data : undefined;
  useLive(c?.symbol ? [c.symbol] : []);
  const tick = c?.symbol ? liveStore.tick(c.symbol) : undefined;
  const spot = tick?.price ?? c?.summary.spot ?? 0;

  const choose = (u: string) => {
    localStorage.setItem(STORE, u);
    setUnder(u);
    setExpiry(undefined);
  };

  const shown = useMemo(() => {
    if (!c) return [] as OptionRow[];
    const i = c.rows.findIndex((r) => r.strike === c.summary.atm_strike);
    return around >= 999 ? c.rows : c.rows.slice(Math.max(0, i - around), i + around + 1);
  }, [c, around]);

  return (
    <div>
      <PageHeader
        title="Option chain"
        subtitle="Open interest, put-call ratio, max pain and implied volatility from the exchange (Upstox), refreshed every 10 seconds. What the market holds and prices, not a forecast."
      />
      <Card className="mb-6">
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Index">
            <Segmented
              value={INDICES.some((i) => i.value === under) ? under : ""}
              onChange={(v) => {
                setStock(null);
                choose(v);
              }}
              options={INDICES}
              label="Index"
            />
          </Field>
          <Field label="or an F&O stock" className="w-72">
            <SymbolPicker
              value={stock}
              onPick={(m) => {
                setStock(m);
                if (m) choose(m.symbol);
                else choose("NIFTY");
              }}
              label="F&O stock"
              placeholder="e.g. Reliance"
              quick={STOCKS}
              allow={(m) => (m.symbol.endsWith(".NS") ? null : "Options here are on NSE stocks")}
            />
          </Field>
          <Field label="Expiry">
            <select value={c?.expiry || ""} onChange={(e) => setExpiry(e.target.value)} className={cx(inputClass, "w-52")} aria-label="Expiry" disabled={!c}>
              {(c?.expiries || []).map((e) => (
                <option key={e.date} value={e.date}>
                  {day(e.date)} {e.weekly ? "· weekly" : "· monthly"}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Card>

      {chain.error && <ErrorNote message={chain.error} onRetry={chain.reload} className="mb-6" />}
      {!c ? (
        !chain.error && <Loading label="Reading the option chain…" />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            <Card>
              <Stat label={`${c.name} spot`} value={<Flash value={spot}>{pts(spot, 2)}</Flash>} sub={`ATM strike ${pts(c.summary.atm_strike)}`} />
            </Card>
            <Card>
              <Stat
                label="Put-call ratio"
                value={c.summary.pcr_oi?.toFixed(2) ?? "—"}
                sub={`By volume ${c.summary.pcr_volume?.toFixed(2) ?? "—"}`}
                title="Total put OI divided by total call OI"
              />
            </Card>
            <Card>
              <Stat
                label="Max pain"
                value={pts(c.summary.max_pain)}
                sub={c.summary.max_pain ? `${(100 * (c.summary.max_pain / spot - 1)).toFixed(1)}% from spot` : undefined}
                title="The expiry price at which option buyers together would get the least"
              />
            </Card>
            <Card>
              <Stat label="Support (put OI)" value={pts(c.summary.support)} sub={`Resistance ${pts(c.summary.resistance)}`} />
            </Card>
            <Card>
              <Stat label="ATM implied vol." value={c.summary.atm_iv ? `${c.summary.atm_iv.toFixed(1)}%` : "—"} sub={c.summary.atm_straddle ? `Straddle ${pts(c.summary.atm_straddle, 1)}` : undefined} />
            </Card>
            <Card>
              <Stat
                label="Priced-in move"
                value={c.summary.expected_move ? `±${pts(c.summary.expected_move)}` : "—"}
                sub={c.summary.expected_move_pct ? `±${c.summary.expected_move_pct.toFixed(1)}% by expiry` : undefined}
                title="Spot × ATM IV × √(days to expiry / 365): about a 68% range"
              />
            </Card>
            <Card>
              <Stat label="To expiry" value={`${c.summary.days_to_expiry < 1 ? c.summary.days_to_expiry.toFixed(2) : c.summary.days_to_expiry.toFixed(1)} d`} sub={`Lot size ${c.lot_size}`} />
            </Card>
          </div>

          <Card>
            <CardHeader title="Reading it" icon={<Info className="size-4" />} subtitle={`As of ${dateTime(c.as_of)}`} />
            <ul className="space-y-1.5 text-sm text-ink-2">
              {c.notes.map((n, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-ink-3" aria-hidden />
                  <span className={i === c.notes.length - 1 ? "text-ink-3" : undefined}>{n}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader
              title={mode === "oi" ? "Open interest by strike" : "Change in open interest today"}
              subtitle={`${c.name}, expiry ${day(c.expiry)}. Calls and puts at each strike; hover a strike for its numbers.`}
              right={
                <>
                  <Segmented
                    size="sm"
                    value={mode}
                    onChange={setMode}
                    label="What to show"
                    options={[
                      { value: "oi", label: "Open interest" },
                      { value: "chg", label: "Change today" },
                    ]}
                  />
                  <Segmented
                    size="sm"
                    value={around}
                    onChange={setAround}
                    label="Strikes shown"
                    options={[
                      { value: 10, label: "±10" },
                      { value: 15, label: "±15" },
                      { value: 25, label: "±25" },
                      { value: 999, label: "All" },
                    ]}
                  />
                </>
              }
            />
            <OiChart rows={shown} spot={spot} maxPain={c.summary.max_pain} mode={mode} />
          </Card>

          <ChainTable rows={shown} spot={spot} atm={c.summary.atm_strike} lot={c.lot_size} />
        </div>
      )}
    </div>
  );
}

function ChainTable({ rows, spot, atm, lot }: { rows: OptionRow[]; spot: number; atm: number; lot: number }) {
  const maxCe = Math.max(1, ...rows.map((r) => r.ce.oi));
  const maxPe = Math.max(1, ...rows.map((r) => r.pe.oi));
  const atmRow = useRef<HTMLTableRowElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const framed = useRef(false);
  useEffect(() => {
    if (framed.current || !atmRow.current || !wrap.current) return;
    framed.current = true;
    wrap.current.scrollTop = atmRow.current.offsetTop - wrap.current.clientHeight / 2;
  }, [rows]);
  const chg = (x: number) => (
    <span className={x > 0 ? "text-up" : x < 0 ? "text-down" : "text-ink-3"}>
      {x > 0 ? "+" : x < 0 ? "−" : ""}
      {compact(Math.abs(x))}
    </span>
  );
  return (
    <Card pad={false}>
      <div className="px-5 pt-5">
        <CardHeader
          title="Option chain"
          icon={<Layers className="size-4" />}
          subtitle={`Shaded = in the money. OI and volume in units (lot ${lot}). Greeks and IV from the exchange's feed.`}
          right={<Badge tone="accent">ATM {pts(atm)}</Badge>}
        />
      </div>
      <div ref={wrap} className="table-wrap max-h-[640px] overflow-y-auto">
        <table className="w-full min-w-[980px] text-right text-[13px]">
          <thead className="sticky top-0 z-10 border-y border-line bg-surface-2 text-xs text-ink-2">
            <tr>
              <th colSpan={6} className="border-r border-line px-3 py-1.5 text-center font-semibold text-ink">
                Calls
              </th>
              <th className="px-3 py-1.5" />
              <th colSpan={6} className="border-l border-line px-3 py-1.5 text-center font-semibold text-ink">
                Puts
              </th>
            </tr>
            <tr>
              <th className="px-3 py-1.5 font-medium">OI</th>
              <th className="px-2 py-1.5 font-medium">Chg OI</th>
              <th className="px-2 py-1.5 font-medium">Volume</th>
              <th className="px-2 py-1.5 font-medium">IV</th>
              <th className="px-2 py-1.5 font-medium">Delta</th>
              <th className="border-r border-line px-3 py-1.5 font-medium">LTP</th>
              <th className="px-3 py-1.5 text-center font-semibold text-ink">Strike</th>
              <th className="border-l border-line px-3 py-1.5 font-medium">LTP</th>
              <th className="px-2 py-1.5 font-medium">Delta</th>
              <th className="px-2 py-1.5 font-medium">IV</th>
              <th className="px-2 py-1.5 font-medium">Volume</th>
              <th className="px-2 py-1.5 font-medium">Chg OI</th>
              <th className="px-3 py-1.5 font-medium">OI</th>
            </tr>
          </thead>
          <tbody className="num">
            {rows.map((r) => {
              const ceItm = r.strike < spot;
              const peItm = r.strike > spot;
              const isAtm = r.strike === atm;
              return (
                <tr key={r.strike} ref={isAtm ? atmRow : undefined} className={cx("border-b border-line", isAtm && "outline outline-1 -outline-offset-1 outline-[var(--accent)]")}>
                  <td className={cx("relative px-3 py-1.5", ceItm && "bg-surface-2")}>
                    <span className="absolute inset-y-1 right-0 bg-s1 opacity-20" style={{ width: `${(100 * r.ce.oi) / maxCe}%` }} aria-hidden />
                    <span className="relative">{compact(r.ce.oi)}</span>
                  </td>
                  <td className={cx("px-2 py-1.5", ceItm && "bg-surface-2")}>{chg(r.ce.chg_oi)}</td>
                  <td className={cx("px-2 py-1.5 text-ink-2", ceItm && "bg-surface-2")}>{compact(r.ce.volume)}</td>
                  <td className={cx("px-2 py-1.5 text-ink-2", ceItm && "bg-surface-2")}>{r.ce.iv ? r.ce.iv.toFixed(1) : "—"}</td>
                  <td className={cx("px-2 py-1.5 text-ink-2", ceItm && "bg-surface-2")}>{r.ce.delta ? r.ce.delta.toFixed(2) : "—"}</td>
                  <td className={cx("border-r border-line px-3 py-1.5 font-medium", ceItm && "bg-surface-2")}>{r.ce.ltp ? r.ce.ltp.toFixed(2) : "—"}</td>
                  <td className={cx("px-3 py-1.5 text-center font-semibold", isAtm ? "bg-accent-soft text-accent" : "text-ink")}>{pts(r.strike)}</td>
                  <td className={cx("border-l border-line px-3 py-1.5 font-medium", peItm && "bg-surface-2")}>{r.pe.ltp ? r.pe.ltp.toFixed(2) : "—"}</td>
                  <td className={cx("px-2 py-1.5 text-ink-2", peItm && "bg-surface-2")}>{r.pe.delta ? r.pe.delta.toFixed(2) : "—"}</td>
                  <td className={cx("px-2 py-1.5 text-ink-2", peItm && "bg-surface-2")}>{r.pe.iv ? r.pe.iv.toFixed(1) : "—"}</td>
                  <td className={cx("px-2 py-1.5 text-ink-2", peItm && "bg-surface-2")}>{compact(r.pe.volume)}</td>
                  <td className={cx("px-2 py-1.5", peItm && "bg-surface-2")}>{chg(r.pe.chg_oi)}</td>
                  <td className={cx("relative px-3 py-1.5", peItm && "bg-surface-2")}>
                    <span className="absolute inset-y-1 left-0 bg-s2 opacity-20" style={{ width: `${(100 * r.pe.oi) / maxPe}%` }} aria-hidden />
                    <span className="relative">{compact(r.pe.oi)}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
