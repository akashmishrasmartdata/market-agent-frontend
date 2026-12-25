import { ArrowRight, FlaskConical, Radar, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { TradingChart } from "../components/charts/TradingChart";
import { RangePosition, Sparkline } from "../components/charts/Sparkline";
import { Badge, Button, Card, CardHeader, Delta, ErrorNote, Loading, PageHeader, Segmented, cx } from "../components/ui";
import { api } from "../lib/api";
import { getDefaultAgent, getLatestValidation, getUniverse } from "../lib/cache";
import { day, liveTime, plain, price, shortSymbol, unitLabel } from "../lib/format";
import { LIVE_REFRESH_MS, useApi, useEvery } from "../lib/hooks";
import { LIVE_PUSH_REFRESH_MS, useLiveQuotes } from "../lib/live";
import { Flash } from "../components/Flash";
import type { Quote } from "../lib/types";

// Until the backend says (universe.tiles): with Upstox, the dollar is NSE's futures and gold, silver and crude MCX's.
const DEFAULT_TILES = ["^NSEI", "^NSEBANK", "^BSESN", "^INDIAVIX", "INR=X", "GC=F", "SI=F", "BZ=F"];
const TILE_NAMES: Record<string, string> = {
  "^NSEI": "Nifty 50",
  "^NSEBANK": "Bank Nifty",
  "^BSESN": "Sensex",
  "^INDIAVIX": "India VIX",
  "INR=X": "US dollar (₹ per $)",
  "GC=F": "Gold (COMEX)",
  "SI=F": "Silver (COMEX)",
  "BZ=F": "Brent crude",
  "USDINR.CDS": "US dollar NSE",
  "GOLD.MCX": "Gold MCX",
  "SILVER.MCX": "Silver MCX",
  "CRUDEOIL.MCX": "Crude oil MCX",
};

/** "Gold (₹ per 10 g)": the unit comes from the backend, which converts prices quoted abroad into rupees. */
function tileName(symbol: string, quote?: Quote): string {
  const name = TILE_NAMES[symbol] || quote?.name || symbol;
  return quote?.unit ? `${name} (${unitLabel(quote.currency, quote.unit)})` : name;
}

export default function Overview() {
  const tiles = useApi(async () => {
    const symbols = (await getUniverse()).tiles || DEFAULT_TILES;
    return { symbols, quotes: (await api.quotes(symbols)).quotes };
  }, []);
  const tq = useLiveQuotes(tiles.data?.quotes);
  useEvery(tiles.refresh, tq.live ? LIVE_PUSH_REFRESH_MS : LIVE_REFRESH_MS);
  const TILES = tiles.data?.symbols || DEFAULT_TILES;
  const nifty = tq.quotes?.find((q) => q.symbol === "^NSEI");
  const upstox = TILES.some((s) => s.endsWith(".MCX"));

  return (
    <div>
      <PageHeader
        title="Market overview"
        subtitle={
          <>
            Live prices, {tq.live ? "pushed the moment they trade" : "refreshed every 15 seconds"}
            {nifty?.market_open ? " (NSE is open)" : nifty?.price_time ? " (NSE is closed)" : ""}:{" "}
            {upstox
              ? "Indian markets only, from Upstox straight from the exchanges (NSE, BSE, MCX and NSE currency futures)."
              : "from Yahoo Finance (NSE live, Sensex about 15 minutes late, prices abroad about 10)."}{" "}
            Each price shows the time of its last trade, and the chart’s newest bar moves with every trade. Predictions use finished trading days{nifty?.as_of ? ` (to ${day(nifty.as_of)})` : ""}; every
            number is computed in code, never by the AI.
          </>
        }
        right={
          <>
            <Link to="/scan">
              <Button icon={<Radar className="size-4" />}>Scan watchlist</Button>
            </Link>
            <Link to="/assistant">
              <Button variant="primary" icon={<Sparkles className="size-4" />}>
                Ask the AI assistant
              </Button>
            </Link>
          </>
        }
      />

      {tiles.error && <ErrorNote message={tiles.error} onRetry={tiles.reload} className="mb-4" />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {TILES.map((s) => (
          <QuoteTile key={s} symbol={s} quote={tq.quotes?.find((q) => q.symbol === s)} loading={tiles.loading && !tiles.data} />
        ))}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <NiftyChart />
          <Watchlist />
        </div>
        <div className="space-y-6">
          <Reliability />
          <Movers />
        </div>
      </div>
    </div>
  );
}

function QuoteTile({ symbol, quote, loading }: { symbol: string; quote?: Quote; loading: boolean }) {
  const nav = useNavigate();
  return (
    <button
      onClick={() => nav(`/instrument/${encodeURIComponent(symbol)}`)}
      className="group rounded-xl border border-line bg-surface p-4 text-left shadow-[var(--shadow)] transition-colors hover:border-accent"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[13px] text-ink-2" title={
              quote?.converted_from
                ? `International price in ${quote.converted_from}, converted to rupees at the live exchange rate (not the MCX price)`
                : symbol.endsWith(".MCX") || symbol.endsWith(".CDS")
                  ? `${quote?.name || symbol}: the nearest ${symbol.endsWith(".MCX") ? "MCX" : "NSE currency"} futures contract (rolls at expiry)`
                  : undefined
            }>
            {tileName(symbol, quote)}
          </div>
          <div className={cx("mt-1 truncate text-xl font-semibold text-ink", loading && "pulse text-ink-3")}>
            {quote?.error ? "—" : loading ? "· · ·" : <Flash value={quote?.close}>{price(quote?.close, quote?.currency)}</Flash>}
          </div>
        </div>
        <div className="hidden shrink-0 sm:block">
          <Sparkline values={quote?.spark} width={72} height={30} label={`${tileName(symbol, quote)}: last 30 days`} />
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        {quote?.error ? <span className="truncate text-xs text-down">Not available</span> : <Delta value={quote?.change} pct={quote?.change_pct} />}
        {quote?.price_time ? <LiveStamp quote={quote} seconds={quote.market_open} /> : <ArrowRight className="size-3.5 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />}
      </div>
    </button>
  );
}

/** "● 13:15 IST" (market open) or "Closed · 12 Dec": when the price was traded. */
export function LiveStamp({ quote, seconds = false, className }: { quote: Quote; seconds?: boolean; className?: string }) {
  const text = liveTime(quote, seconds);
  if (!text) return null;
  return (
    <span className={cx("inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] text-ink-3", className)} title={`Last trade: ${liveTime(quote, true)}`}>
      {quote.market_open && <span className="size-1.5 rounded-full bg-[var(--status-good)]" aria-hidden />}
      {text}
    </span>
  );
}

function NiftyChart() {
  return (
    <Card>
      <CardHeader title="Nifty 50" subtitle="Live candles from 1 minute to a day. Scroll to zoom, drag to move, hover a bar for its open, high, low and close." />
      <TradingChart symbol="^NSEI" height={340} storageKey="mi-overview-chart" showMa200 />
      <div className="mt-3 flex justify-end">
        <Link to="/instrument/%5ENSEI" className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
          Full analysis and prediction <ArrowRight className="size-3.5" />
        </Link>
      </div>
    </Card>
  );
}

function Watchlist() {
  const nav = useNavigate();
  const list = useApi(async () => {
    const [agent, uni] = await Promise.all([getDefaultAgent(), getUniverse()]);
    const symbols = agent?.definition.watchlist?.length ? agent.definition.watchlist : uni.watchlist;
    const quotes = (await api.quotes(symbols)).quotes;
    return { agent, quotes, names: uni.names };
  }, []);
  const wl = useLiveQuotes(list.data?.quotes);
  useEvery(list.refresh, wl.live ? LIVE_PUSH_REFRESH_MS : LIVE_REFRESH_MS);
  return (
    <Card pad={false}>
      <div className="p-5 pb-0">
        <CardHeader
          title="Watchlist"
          subtitle={list.data?.agent ? `The instruments ${list.data.agent.name} follows. Click one for its full analysis.` : "The instruments the agent follows"}
        />
      </div>
      {list.error ? (
        <div className="p-5 pt-0">
          <ErrorNote message={list.error} onRetry={list.reload} />
        </div>
      ) : !list.data ? (
        <Loading />
      ) : (
        <div className="table-wrap">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
              <tr>
                <th className="px-5 py-2.5 font-medium">Instrument</th>
                <th className="px-3 py-2.5 text-right font-medium">Last</th>
                <th className="px-3 py-2.5 text-right font-medium">Change</th>
                <th className="hidden px-3 py-2.5 font-medium 2xl:table-cell">52-week range</th>
                <th className="px-5 py-2.5 text-right font-medium">30 days</th>
              </tr>
            </thead>
            <tbody>
              {(wl.quotes || []).map((q) => (
                <tr key={q.symbol} onClick={() => nav(`/instrument/${encodeURIComponent(q.symbol)}`)} className="cursor-pointer border-b border-line last:border-b-0 hover:bg-surface-2">
                  <td className="px-5 py-2.5">
                    <div className="max-w-[220px] truncate font-medium text-ink">{shortSymbol(q.symbol, list.data!.names)}</div>
                    {(q.error || (q.name && q.name !== shortSymbol(q.symbol, list.data!.names))) && (
                      <div className="max-w-[220px] truncate text-xs text-ink-3">{q.error ? q.error : q.name}</div>
                    )}
                  </td>
                  <td className="num px-3 py-2.5 text-right font-medium">
                    {q.error ? "—" : <Flash value={q.close}>{price(q.close, q.currency)}</Flash>}
                    {!q.error && (q.unit || q.price_time) && (
                      <div className="text-xs font-normal text-ink-3">{[q.unit, liveTime(q, q.market_open)].filter(Boolean).join(" · ")}</div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right">{q.error ? "" : <Delta pct={q.change_pct} />}</td>
                  <td className="hidden px-3 py-2.5 2xl:table-cell">
                    <div className="flex items-center gap-2 text-xs text-ink-3">
                      <span className="num">{plain(q.low_52w, q.currency, 0)}</span>
                      <RangePosition low={q.low_52w} high={q.high_52w} value={q.close} className="w-20" />
                      <span className="num">{plain(q.high_52w, q.currency, 0)}</span>
                    </div>
                  </td>
                  <td className="px-5 py-2.5">
                    <div className="flex justify-end">
                      <Sparkline values={q.spark} />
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

function Movers() {
  const nav = useNavigate();
  const m = useApi(async () => {
    const uni = await getUniverse();
    return (await api.quotes(uni.nifty50, 20)).quotes.filter((q) => !q.error && q.change_pct !== undefined);
  }, []);
  const mv = useLiveQuotes(m.data);
  useEvery(m.refresh, mv.live ? LIVE_PUSH_REFRESH_MS : LIVE_REFRESH_MS);
  const [side, setSide] = useState<"up" | "down">("up");
  const rows = useMemo(() => {
    const all = [...(mv.quotes || [])].sort((a, b) => (b.change_pct || 0) - (a.change_pct || 0));
    return side === "up" ? all.slice(0, 6) : all.slice(-6).reverse();
  }, [mv.quotes, side]);
  const adv = mv.quotes?.filter((q) => (q.change_pct || 0) > 0).length || 0;
  const dec = mv.quotes?.filter((q) => (q.change_pct || 0) < 0).length || 0;
  const total = mv.quotes?.length || 0;
  return (
    <Card>
      <CardHeader
        title="Nifty 50 movers"
        subtitle="Biggest moves today, from the previous close"
        right={
          <Segmented
            size="sm"
            value={side}
            onChange={setSide}
            options={[
              { value: "up", label: "Gainers" },
              { value: "down", label: "Losers" },
            ]}
          />
        }
      />
      {m.error ? (
        <ErrorNote message={m.error} onRetry={m.reload} />
      ) : !m.data ? (
        <Loading label="Loading the 50 stocks… (first time takes a little longer)" />
      ) : (
        <>
          <div className="mb-3">
            <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${adv} advanced, ${dec} declined`}>
              <div className="bg-[var(--status-good)]" style={{ width: `${(100 * adv) / Math.max(1, total)}%` }} />
              <div className="bg-surface-3" style={{ width: `${(100 * (total - adv - dec)) / Math.max(1, total)}%` }} />
              <div className="bg-[var(--status-critical)]" style={{ width: `${(100 * dec) / Math.max(1, total)}%` }} />
            </div>
            <div className="mt-1.5 flex justify-between text-xs text-ink-2">
              <span>▲ {adv} advanced</span>
              <span>{dec} declined ▼</span>
            </div>
          </div>
          <ul className="divide-y divide-line">
            {rows.map((q) => (
              <li key={q.symbol}>
                <button onClick={() => nav(`/instrument/${encodeURIComponent(q.symbol)}`)} className="flex w-full items-center justify-between gap-3 py-2 text-left hover:bg-surface-2">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{shortSymbol(q.symbol)}</span>
                    <span className="block truncate text-xs text-ink-3">{q.name}</span>
                  </span>
                  <span className="text-right">
                    <span className="num block text-sm font-medium text-ink">
                      <Flash value={q.close}>{price(q.close, q.currency)}</Flash>
                    </span>
                    <Delta pct={q.change_pct} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Link to="/markets" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
            All Nifty 50 stocks <ArrowRight className="size-3.5" />
          </Link>
        </>
      )}
    </Card>
  );
}

function Reliability() {
  const v = useApi(getLatestValidation, []);
  const rep = v.data?.report;
  const beats = rep ? Object.values(rep.horizons).some((h) => Object.entries(h.models).some(([m, s]) => m !== "random_walk" && s.mase_ci && s.mase_ci[1] < 1)) : false;
  return (
    <Card>
      <CardHeader title="How reliable are the models?" icon={<FlaskConical className="size-4" />} subtitle="The latest walk-forward test over the Nifty 50" />
      {v.error ? (
        <ErrorNote message={v.error} onRetry={v.reload} />
      ) : v.loading && !v.data ? (
        <Loading />
      ) : !rep ? (
        <p className="text-sm text-ink-2">No validation has finished yet. Start one on the Model validation page; until then, treat every forecast as untested.</p>
      ) : (
        <>
          <div className="flex items-start gap-3">
            <Badge tone={beats ? "up" : "warn"} className="mt-0.5">
              {beats ? "Some edge" : "No proven edge"}
            </Badge>
            <p className="text-sm text-ink">
              {beats
                ? "At least one model beat 'the price stays the same' with its whole 95% interval."
                : "No model reliably beat 'the price stays the same' at any horizon. That is why most reports end with “No signal”."}
            </p>
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-surface-2 px-2 py-2.5">
              <dt className="text-xs text-ink-2">Stocks</dt>
              <dd className="num text-lg font-semibold">{rep.data.symbols_used.length}</dd>
            </div>
            <div className="rounded-lg bg-surface-2 px-2 py-2.5">
              <dt className="text-xs text-ink-2">Horizons</dt>
              <dd className="num text-lg font-semibold">{Object.keys(rep.horizons).length}</dd>
            </div>
            <div className="rounded-lg bg-surface-2 px-2 py-2.5">
              <dt className="text-xs text-ink-2">Since</dt>
              <dd className="text-lg font-semibold">{rep.data.period.from?.slice(0, 4) || "—"}</dd>
            </div>
          </dl>
          <Link to="/validation" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
            See every model and horizon <ArrowRight className="size-3.5" />
          </Link>
        </>
      )}
    </Card>
  );
}
