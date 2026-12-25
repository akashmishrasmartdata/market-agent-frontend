import { ArrowDown, ArrowUp, ChevronsUpDown, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { RangePosition, Sparkline } from "../components/charts/Sparkline";
import { Card, Delta, ErrorNote, Loading, PageHeader, Tabs, cx } from "../components/ui";
import { api } from "../lib/api";
import { getUniverse } from "../lib/cache";
import { kindLabel, liveTime, plain, price, shortSymbol, unitLabel } from "../lib/format";
import { LIVE_REFRESH_MS, useApi, useEvery } from "../lib/hooks";
import { LIVE_PUSH_REFRESH_MS, useLiveQuotes } from "../lib/live";
import { Flash } from "../components/Flash";
import type { Quote } from "../lib/types";

type Tab = "nifty50" | "indices" | "commodities" | "currencies";
type SortKey = "name" | "close" | "change_pct" | "position";

export default function Markets() {
  const [tab, setTab] = useState<Tab>("nifty50");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "change_pct", desc: true });
  const nav = useNavigate();

  const data = useApi(async () => {
    const u = await getUniverse();
    const symbols = tab === "nifty50" ? u.nifty50 : tab === "indices" ? u.indices : tab === "commodities" ? u.commodities : u.currencies;
    const upstox = u.currencies.some((s) => s.endsWith(".CDS"));
    return { quotes: (await api.quotes(symbols, 30)).quotes, names: u.names, upstox };
  }, [tab]);
  const lq = useLiveQuotes(data.data?.quotes);
  useEvery(data.refresh, lq.live ? LIVE_PUSH_REFRESH_MS : LIVE_REFRESH_MS);

  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const list = (lq.quotes || []).filter((q) => !f || q.symbol.toLowerCase().includes(f) || (q.name || "").toLowerCase().includes(f));
    const val = (q: Quote): number | string => {
      if (sort.key === "name") return shortSymbol(q.symbol, data.data?.names);
      if (sort.key === "position") return q.high_52w && q.low_52w && q.close ? (q.close - q.low_52w) / (q.high_52w - q.low_52w) : -1;
      return (q[sort.key] as number | undefined) ?? -Infinity;
    };
    return [...list].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const c = typeof x === "string" ? x.localeCompare(String(y)) : (x as number) - (y as number);
      return sort.desc ? -c : c;
    });
  }, [lq.quotes, data.data?.names, filter, sort]);

  const ok = lq.quotes?.filter((q) => !q.error) || [];
  const adv = ok.filter((q) => (q.change_pct || 0) > 0).length;
  const dec = ok.filter((q) => (q.change_pct || 0) < 0).length;

  const head = (key: SortKey, label: string, right = false) => (
    <th className={cx("px-3 py-2.5 font-medium", right && "text-right")}>
      <button
        onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== "name" }))}
        className={cx("inline-flex items-center gap-1 hover:text-ink", sort.key === key && "text-ink")}
        aria-label={`Sort by ${label}`}
      >
        {label}
        {sort.key === key ? sort.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" /> : <ChevronsUpDown className="size-3 opacity-50" />}
      </button>
    </th>
  );

  return (
    <div>
      <PageHeader
        title="Markets"
        subtitle={
          data.data?.upstox === false
            ? "Every instrument the platform follows, live from Yahoo Finance (refreshed every 15 seconds; hover a price for its time), in rupees with indices in points. Gold, silver, crude and the dollar are prices abroad converted at the live exchange rate. Click a row for its chart, analysis and prediction."
            : `Indian markets only, live from Upstox straight from the exchanges (${lq.live ? "each price pushed the moment it trades" : "refreshed every 15 seconds"}; hover a price for its time): NSE and BSE, MCX commodities and NSE currency futures, in rupees with indices in points. Click a row for its chart, analysis and prediction.`
        }
      />
      <Card pad={false}>
        <div className="px-5 pt-3">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "nifty50", label: "Nifty 50 stocks" },
              { value: "indices", label: "Indices" },
              { value: "commodities", label: "Commodities (MCX)" },
              { value: "currencies", label: "Currency" },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter by name or symbol"
              aria-label="Filter"
              className="h-9 w-64 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm focus:border-accent focus:outline-none"
            />
          </div>
          {ok.length > 1 && (
            <div className="flex items-center gap-3 text-xs text-ink-2">
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full bg-[var(--status-good)]" />▲ {adv} up
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full bg-[var(--status-critical)]" />▼ {dec} down
              </span>
              <span>{ok.length - adv - dec} unchanged</span>
            </div>
          )}
        </div>
        {data.error ? (
          <div className="px-5 pb-5">
            <ErrorNote message={data.error} onRetry={data.reload} />
          </div>
        ) : !data.data ? (
          <Loading label={tab === "nifty50" ? "Loading 50 stocks… (the first load takes up to half a minute)" : "Loading…"} className="min-h-[300px]" />
        ) : (
          <div className={cx("table-wrap", data.loading && "opacity-60")}>
            <table className="w-full text-left text-sm">
              <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
                <tr>
                  {head("name", "Instrument")}
                  {head("close", "Last", true)}
                  {head("change_pct", "Change", true)}
                  {head("position", tab === "commodities" || tab === "currencies" ? "Range (52 weeks, or the contract’s life)" : "52-week range")}
                  <th className="px-5 py-2.5 text-right font-medium">30 days</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((q) => (
                  <tr key={q.symbol} onClick={() => nav(`/instrument/${encodeURIComponent(q.symbol)}`)} className="cursor-pointer border-b border-line last:border-b-0 hover:bg-surface-2">
                    <td className="px-3 py-2.5 pl-5">
                      <div className="font-medium text-ink">{shortSymbol(q.symbol, data.data!.names)}</div>
                      <div className="max-w-[280px] truncate text-xs text-ink-3">
                        {q.error ? <span className="text-down">{q.error}</span> : `${q.name} · ${kindLabel(q.kind)}${q.unit ? ` · ${unitLabel(q.currency, q.unit)}` : q.currency && q.currency !== "INR" ? ` · ${q.currency}` : ""}`}
                      </div>
                    </td>
                    <td className="num px-3 py-2.5 text-right font-medium" title={q.price_time ? `Last trade: ${liveTime(q, true)}` : undefined}>
                      {q.error ? "—" : <Flash value={q.close}>{price(q.close, q.currency)}</Flash>}
                    </td>
                    <td className="px-3 py-2.5 text-right">{q.error ? "" : <Delta value={q.change} pct={q.change_pct} />}</td>
                    <td className="px-3 py-2.5">
                      {!q.error && (
                        <div className="flex items-center gap-2 text-xs text-ink-3">
                          <span className="num w-16 text-right">{plain(q.low_52w, q.currency, 0)}</span>
                          <RangePosition low={q.low_52w} high={q.high_52w} value={q.close} className="w-28" />
                          <span className="num w-16">{plain(q.high_52w, q.currency, 0)}</span>
                        </div>
                      )}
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
            {!rows.length && <div className="px-5 py-10 text-center text-sm text-ink-2">Nothing matches “{filter}”.</div>}
          </div>
        )}
      </Card>
      {tab === "nifty50" && (
        <p className="mt-3 text-xs text-ink-3">The Nifty 50 list is as published by NSE Indices on 11 Dec 2026; it changes twice a year.</p>
      )}
    </div>
  );
}
