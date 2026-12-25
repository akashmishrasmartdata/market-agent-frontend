import { Bot, Play, Table2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PriceTable } from "../components/charts/PriceChart";
import { TradingChart, type ChartInterval, type IntradayPath } from "../components/charts/TradingChart";
import { IntradayCard } from "../components/IntradayCard";
import { RangePosition } from "../components/charts/Sparkline";
import { PredictionCard } from "../components/PredictionCard";
import { useFeedback } from "../components/feedback";
import { Badge, Button, Card, CardHeader, Delta, Empty, ErrorNote, Loading, Segmented, Spinner, Tabs, cx } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { day, kindLabel, liveTime, price } from "../lib/format";
import { LIVE_REFRESH_MS, useApi, useElapsed, useEvery } from "../lib/hooks";
import { LIVE_PUSH_REFRESH_MS, useLiveQuotes } from "../lib/live";
import { Flash } from "../components/Flash";
import type { PredictionReport } from "../lib/types";
import { FundamentalsTab, NewsTab, ReliabilityTab, RiskTab, StrategyTab, TechnicalTab } from "./InstrumentTabs";

const HORIZONS = [1, 3, 5, 10, 15, 30];

type Tab = "technical" | "fundamentals" | "news" | "risk" | "strategy" | "reliability";

export default function Instrument() {
  const symbolParam = decodeURIComponent(useParams().symbol || "");
  const { toast } = useFeedback();
  const c = useApi(() => api.candles(symbolParam, 1300), [symbolParam]);
  const live = useApi(() => api.quotes([symbolParam], 5).then((r) => r.quotes[0]), [symbolParam]);
  const liveList = useMemo(() => (live.data ? [live.data] : undefined), [live.data]);
  const pushed = useLiveQuotes(liveList);
  useEvery(live.refresh, pushed.live ? LIVE_PUSH_REFRESH_MS : LIVE_REFRESH_MS);
  const [table, setTable] = useState(false);
  const [horizon, setHorizon] = useState(5);
  const [report, setReport] = useState<PredictionReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("technical");
  const [chartInterval, setChartInterval] = useState<ChartInterval | null>(null);
  const [intraday, setIntraday] = useState<IntradayPath | null>(null);
  const [goTo, setGoTo] = useState<{ interval: ChartInterval; at: number } | null>(null);
  const elapsed = useElapsed(busy);

  // A new instrument starts clean.
  useEffect(() => {
    setReport(null);
    setErr(null);
  }, [symbolParam]);

  const symbol = c.data?.symbol || symbolParam;
  const candles = c.data?.candles || [];
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const year = candles.slice(-252);
  const hi52 = year.length ? Math.max(...year.map((r) => r[2])) : undefined;
  const lo52 = year.length ? Math.min(...year.map((r) => r[3])) : undefined;
  // The live price (the latest trade) when there is one in the chart's currency; else the last finished close.
  const lastQuote = pushed.quotes?.[0];
  const lq = lastQuote && !lastQuote.error && lastQuote.price_time && lastQuote.currency === c.data?.currency ? lastQuote : undefined;
  const now = lq ? lq.close : last?.[4];

  const predict = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.tool<PredictionReport>("report.market_prediction", { symbol, horizon_days: horizon });
      setReport(r);
      toast(`Prediction ready in ${Math.round(r._ms / 1000)} s and saved to the track record.`, "ok");
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (c.error)
    return (
      <Card>
        <Empty title="Could not open this instrument">{c.error}</Empty>
      </Card>
    );
  if (!c.data) return <Loading label="Loading prices…" className="min-h-[50vh]" />;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{c.data.name}</h1>
            <Badge>{c.data.symbol}</Badge>
            <Badge>{kindLabel(c.data.kind)}</Badge>
            {c.data.currency && c.data.currency !== "INR" && <Badge tone="accent">{c.data.currency}</Badge>}
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="text-3xl font-semibold">
              <Flash value={now}>{price(now, c.data.currency)}</Flash>
              {c.data.unit && <span className="ml-1.5 text-base font-normal text-ink-2">{c.data.unit}</span>}
            </span>
            {lq ? <Delta value={lq.change} pct={lq.change_pct} size="md" /> : last && prev && <Delta value={last[4] - prev[4]} pct={100 * (last[4] / prev[4] - 1)} size="md" />}
            <span className="inline-flex items-center gap-1.5 text-sm text-ink-2">
              {lq?.market_open && <span className="size-2 rounded-full bg-[var(--status-good)]" aria-hidden />}
              {lq
                ? lq.market_open
                  ? `${pushed.live ? "Live, streaming" : "Live"} · last trade ${liveTime(lq, true)}`
                  : `Market closed · last trade ${liveTime({ ...lq, market_open: true })}, ${liveTime(lq).replace("Closed · ", "")}`
                : `Close of ${day(c.data.as_of)}`}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-ink-2">
            <span>{/\.(MCX|CDS)$/.test(c.data.symbol) ? "Contract range" : "52-week"}</span>
            <span className="num">{price(lo52, c.data.currency)}</span>
            <RangePosition low={lo52} high={hi52} value={now} className="w-40" />
            <span className="num">{price(hi52, c.data.currency)}</span>
          </div>
          {lq && c.data.in_progress_dropped && (
            <p className="mt-2 max-w-2xl text-xs text-ink-3">The chart and the prediction use finished trading days (to {day(c.data.as_of)}); today’s session joins them after the close.</p>
          )}
          {(c.data.symbol.endsWith(".MCX") || c.data.symbol.endsWith(".CDS")) && (
            <p className="mt-2 max-w-2xl text-xs text-ink-3">
              {c.data.symbol.endsWith(".MCX") ? "MCX" : "NSE currency"} futures from Upstox: the nearest monthly contract
              {c.data.name.includes("·") ? ` (${c.data.name.split("·")[1].trim()})` : ""}, which rolls to the next one after its last trading day, so the chart is
              that contract’s own history (Upstox does not give expired contracts). Price {c.data.unit || ""}, as the exchange quotes it.
            </p>
          )}
          {c.data.converted_from && (
            <p className="mt-2 max-w-2xl text-xs text-ink-3">
              {c.data.kind === "commodity"
                ? `The international (${c.data.symbol.endsWith("=F") ? "futures exchange" : "spot"}) price in ${c.data.converted_from}, converted to rupees at the ${c.data.converted_from}/INR rate (live for the price above, each day’s rate for the chart). It is not the MCX or Indian retail price, which add import duty and other costs.`
                : `Quoted in ${c.data.converted_from} abroad, shown in rupees at each day’s ${c.data.converted_from}/INR rate, so the chart and the prediction include the exchange rate’s moves.`}
            </p>
          )}
        </div>
        <Link to={`/assistant?ask=${encodeURIComponent(`What is your outlook for ${c.data.name} over the next 5 trading days?`)}`}>
          <Button icon={<Bot className="size-4" />}>Ask the assistant about it</Button>
        </Link>
      </div>

      <Card>
        <CardHeader
          title="Price chart"
          subtitle={
            intraday && chartInterval === intraday.interval
              ? `With the intraday forecast of the next ${intraday.points.length} bars (dashed) and its 10–90% range (dotted). Scroll to zoom, drag to move, hover a bar for its prices.`
              : report?.forecast_path
                ? `With the ${report.horizon_days}-day forecast (dashed) and its 10–90% range (dotted) on the 1D chart. Scroll to zoom, drag to move, hover a bar for its prices.`
                : "Scroll to zoom, drag to move, hover a bar for its open, high, low and close. Run a prediction to add the forecast to the 1D chart."
          }
          right={
            <Button size="sm" variant={table ? "primary" : "ghost"} icon={<Table2 className="size-3.5" />} onClick={() => setTable((t) => !t)} aria-pressed={table}>
              Daily table
            </Button>
          }
        />
        <TradingChart symbol={symbol} forecast={report?.forecast_path} intraday={intraday} onInterval={setChartInterval} goTo={goTo} />
        {table && <PriceTable candles={candles} forecast={report?.forecast_path} currency={c.data.currency} />}
      </Card>

      <Card className="mt-6">
        <CardHeader
          title="AI market prediction"
          subtitle="Market data, technicals, news, the price and direction models and risk, combined by fixed rules. Confidence has to be earned in backtests."
          right={
            <>
              <Segmented
                value={horizon}
                onChange={setHorizon}
                label="Days ahead"
                options={HORIZONS.map((h) => ({ value: h, label: h === 1 ? "1 day" : `${h} days` }))}
              />
              <Button variant="primary" icon={<Play className="size-4" />} busy={busy} onClick={predict}>
                {report ? "Run again" : "Run prediction"}
              </Button>
            </>
          }
        />
        {busy && (
          <div className="mb-4 rounded-lg bg-surface-2 px-4 py-3">
            <Spinner label={`The specialist agents are working… ${elapsed} s (usually 5–30 s)`} />
            <div className="mt-2 text-xs text-ink-3">Market data · technicals · news sentiment · price models · direction models · risk → recommendation rules</div>
          </div>
        )}
        {err && <ErrorNote message={err} onRetry={predict} className="mb-4" />}
        {report ? (
          <div className={cx(busy && "opacity-60")}>
            <PredictionCard r={report} />
          </div>
        ) : (
          !busy &&
          !err && (
            <Empty title="No prediction yet" icon={<Play className="size-5" />}>
              Pick how many trading days ahead and run it. Each prediction is saved and checked against the real close later, so the track record stays honest.
            </Empty>
          )
        )}
      </Card>

      <IntradayCard
        symbol={symbol}
        currency={c.data.currency}
        chartInterval={chartInterval}
        onPath={setIntraday}
        onShow={(v) => setGoTo({ interval: v, at: Date.now() })}
      />

      <Card className="mt-6" pad={false}>
        <div className="px-5 pt-3">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "technical", label: "Technical" },
              { value: "fundamentals", label: "Fundamentals" },
              { value: "news", label: "News & sentiment" },
              { value: "risk", label: "Risk" },
              { value: "strategy", label: "Strategy backtest" },
              { value: "reliability", label: "Model reliability" },
            ]}
          />
        </div>
        <div className="p-5">
          {tab === "technical" && <TechnicalTab symbol={symbol} currency={c.data.currency} />}
          {tab === "fundamentals" && <FundamentalsTab symbol={symbol} />}
          {tab === "news" && <NewsTab symbol={symbol} />}
          {tab === "risk" && <RiskTab symbol={symbol} horizon={horizon} />}
          {tab === "strategy" && <StrategyTab symbol={symbol} />}
          {tab === "reliability" && <ReliabilityTab symbol={symbol} />}
        </div>
      </Card>
    </div>
  );
}
