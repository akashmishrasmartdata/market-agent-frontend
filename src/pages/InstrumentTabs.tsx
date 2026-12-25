import { ExternalLink, Play } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Delta, Empty, ErrorNote, Loading, Notice, RiskBadge, Row, Segmented, cx } from "../components/ui";
import { FundamentalHealthCard, NewsSentimentCard } from "../components/insights";
import { api, friendlyError } from "../lib/api";
import { getLatestValidation } from "../lib/cache";
import { ago, bigMoney, day, modelName, num, pct, price, signedPct, titleCase } from "../lib/format";
import { useApi } from "../lib/hooks";
import type { Fundamentals, News, Risk, StrategyResult, Technical } from "../lib/types";

// The specialist agents' views of one instrument, each from its own skill (no AI in the numbers).

export function TechnicalTab({ symbol, currency }: { symbol: string; currency?: string }) {
  const t = useApi(() => api.tool<Technical>("technical.analyze", { symbol }), [symbol]);
  if (t.error) return <ErrorNote message={t.error} onRetry={t.reload} />;
  if (!t.data) return <Loading />;
  const d = t.data;
  const rsi = d.rsi_14 ?? 50;
  const scoreTone = d.score > 0.1 ? "up" : d.score < -0.1 ? "down" : "neutral";
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4">
        <div className="rounded-lg border border-line p-4">
          <div className="text-[13px] text-ink-2">Technical sentiment</div>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-lg font-semibold">{titleCase(d.sentiment)}</span>
            <Badge tone={scoreTone}>score {d.score > 0 ? "+" : ""}{d.score.toFixed(2)}</Badge>
          </div>
          <div className="relative mt-3 h-2 rounded-full bg-surface-2">
            <span className="absolute inset-y-[-3px] left-1/2 w-px bg-axis" />
            <span
              className={cx("absolute inset-y-0 rounded-full", d.score >= 0 ? "bg-[var(--status-good)]" : "bg-[var(--status-critical)]")}
              style={d.score >= 0 ? { left: "50%", width: `${50 * d.score}%` } : { right: "50%", width: `${-50 * d.score}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-ink-3">
            <span>−1 bearish</span>
            <span>+1 bullish</span>
          </div>
          <div className="mt-3 text-sm">
            Trend: <span className="font-medium">{d.trend}</span>
          </div>
        </div>
        <div className="rounded-lg border border-line p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-[13px] text-ink-2">RSI (14 days)</span>
            <span className="num text-lg font-semibold">{num(d.rsi_14, 1)}</span>
          </div>
          <div className="relative mt-3 h-2 rounded-full bg-surface-2">
            <span className="absolute inset-y-0 left-0 w-[30%] rounded-l-full bg-up-soft" />
            <span className="absolute inset-y-0 right-0 w-[30%] rounded-r-full bg-down-soft" />
            <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-[var(--series-1)]" style={{ left: `${rsi}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-ink-3">
            <span>30 oversold</span>
            <span>70 overbought</span>
          </div>
        </div>
        <div>
          <div className="mb-2 text-[13px] font-medium">What the score is made of</div>
          <ul className="space-y-1 text-sm">
            {d.reasons.map((r) => {
              const bull = /above|positive|oversold/.test(r) && !/overbought/.test(r);
              return (
                <li key={r} className="flex gap-2">
                  <span className={bull ? "text-up" : "text-down"} aria-hidden>
                    {bull ? "▲" : "▼"}
                  </span>
                  <span>{r[0].toUpperCase() + r.slice(1)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div>
        <Row label={`Close of ${day(d.as_of, false)}`}>{price(d.close, currency)}</Row>
        <Row label="Change, 1 day / 20 days">
          <span className="inline-flex gap-2">
            <Delta pct={d.change_1d_pct} />
            <Delta pct={d.change_20d_pct} />
          </span>
        </Row>
        <Row label="20-day average">{price(d.sma_20, currency)}</Row>
        <Row label="50-day average">{price(d.sma_50, currency)}</Row>
        <Row label="200-day average">{price(d.sma_200, currency)}</Row>
        <Row label="Support" hint="nearest swing low below the price">
          {price(d.support, currency)}
        </Row>
        <Row label="Resistance" hint="nearest swing high above the price">
          {price(d.resistance, currency)}
        </Row>
      </div>
      <div>
        {d.macd && (
          <>
            <Row label="MACD line / signal">
              {num(d.macd.line)} / {num(d.macd.signal)}
            </Row>
            <Row label="MACD histogram">
              <span className={d.macd.histogram > 0 ? "text-up" : "text-down"}>
                {d.macd.histogram > 0 ? "▲" : "▼"} {num(d.macd.histogram)}
              </span>
            </Row>
          </>
        )}
        {d.bollinger && (
          <>
            <Row label="Bollinger upper / lower">
              {price(d.bollinger.upper, currency)} / {price(d.bollinger.lower, currency)}
            </Row>
            <Row label="Bollinger %B" hint="0 = lower band, 1 = upper band">
              {num(d.bollinger.percent_b)}
            </Row>
          </>
        )}
        <Row label="ATR (14 days)" hint="average daily range">
          {price(d.atr_14, currency)} ({num(d.atr_pct)}%)
        </Row>
        {d.volume_vs_20d != null && <Row label="Volume vs 20-day average">{num(d.volume_vs_20d)}×</Row>}
        <Row label="52-week high / low">
          {price(d.high_52w, currency)} / {price(d.low_52w, currency)}
        </Row>
      </div>
    </div>
  );
}

const FACTS: { key: string; label: string; kind: "money" | "price" | "ratio" | "pct" | "x" }[] = [
  { key: "market_cap", label: "Market capitalisation", kind: "money" },
  { key: "pe_trailing", label: "P/E (trailing)", kind: "x" },
  { key: "pe_forward", label: "P/E (forward)", kind: "x" },
  { key: "price_to_book", label: "Price / book", kind: "x" },
  { key: "eps_trailing", label: "EPS (trailing)", kind: "price" },
  { key: "book_value", label: "Book value per share", kind: "price" },
  { key: "return_on_equity", label: "Return on equity", kind: "pct" },
  { key: "profit_margin", label: "Profit margin", kind: "pct" },
  { key: "operating_margin", label: "Operating margin", kind: "pct" },
  { key: "revenue_growth_yoy", label: "Revenue growth (year on year)", kind: "pct" },
  { key: "earnings_growth_yoy", label: "Earnings growth (year on year)", kind: "pct" },
  { key: "debt_to_equity", label: "Debt / equity", kind: "ratio" },
  { key: "dividend_yield", label: "Dividend yield", kind: "pct" },
  { key: "beta", label: "Beta", kind: "ratio" },
  { key: "revenue_ttm", label: "Revenue (last 12 months)", kind: "money" },
  { key: "total_debt", label: "Total debt", kind: "money" },
  { key: "total_cash", label: "Total cash", kind: "money" },
];

export function FundamentalsTab({ symbol }: { symbol: string }) {
  const f = useApi(() => api.tool<Fundamentals>("fundamental.snapshot", { symbol }), [symbol]);
  if (f.error) return <ErrorNote message={f.error} onRetry={f.reload} />;
  if (!f.data) return <Loading />;
  const d = f.data;
  if (d.applicable === false) return <Empty title="Company fundamentals do not apply">{d.reason ? d.reason[0].toUpperCase() + d.reason.slice(1) : ""}.</Empty>;
  const facts = d.facts || {};
  const show = (k: string, kind: string) => {
    const v = facts[k];
    if (v === undefined) return null;
    if (kind === "money") return bigMoney(v, d.currency);
    if (kind === "price") return price(v, d.currency || "INR");
    // Yahoo gives dividend yield in percent already, the other ratios as fractions.
    if (kind === "pct") return k === "dividend_yield" ? `${num(v, 2)}%` : pct(v, 1);
    if (kind === "x") return `${num(v, 1)}×`;
    return num(v, 2);
  };
  const rows = FACTS.map((x) => ({ ...x, text: show(x.key, x.kind) })).filter((x) => x.text !== null);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-base font-semibold">{d.name}</span>
        {d.sector && <Badge>{d.sector}</Badge>}
        {d.industry && <Badge>{d.industry}</Badge>}
      </div>
      <FundamentalHealthCard symbol={d.symbol || symbol} />
      <div className="mb-1 text-[13px] font-medium text-ink">Reported figures</div>
      {!rows.length ? (
        <Empty title="No figures reported">Yahoo Finance has no fundamentals for this instrument.</Empty>
      ) : (
        <div className="grid gap-x-10 md:grid-cols-2">
          {rows.map((x) => (
            <Row key={x.key} label={x.label}>
              {x.text}
            </Row>
          ))}
        </div>
      )}
      <p className="mt-3 text-xs text-ink-3">
        {d.source}
        {d.converted_from ? `. Amounts reported in ${d.converted_from}, shown in rupees at the latest exchange rate.` : ""}
      </p>
    </div>
  );
}

export function NewsTab({ symbol }: { symbol: string }) {
  const [days, setDays] = useState(7);
  const n = useApi(() => api.tool<News>("news.sentiment", { symbol, days, limit: 25 }), [symbol, days]);
  return (
    <div>
      <NewsSentimentCard symbol={symbol} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          size="sm"
          value={days}
          onChange={setDays}
          label="News period"
          options={[
            { value: 3, label: "3 days" },
            { value: 7, label: "7 days" },
            { value: 30, label: "30 days" },
          ]}
        />
        {n.data?.scored_by && <span className="text-xs text-ink-3">Scored by {n.data.scored_by}</span>}
      </div>
      {n.error ? (
        <ErrorNote message={n.error} onRetry={n.reload} />
      ) : !n.data ? (
        <Loading label="Reading and scoring the headlines…" />
      ) : !n.data.headlines.length ? (
        <Empty title="No headlines">No news about this instrument in the last {n.data.days} days.</Empty>
      ) : (
        <div className={cx("grid gap-6 lg:grid-cols-3", n.loading && "opacity-60")}>
          <div className="rounded-lg border border-line p-4">
            <div className="text-[13px] text-ink-2">Overall news sentiment</div>
            <div className="mt-1 text-lg font-semibold">{titleCase(n.data.summary.label)}</div>
            <div className="num text-sm text-ink-2">average score {n.data.summary.score > 0 ? "+" : ""}{n.data.summary.score.toFixed(2)} (−1 to +1)</div>
            {n.data.summary.counts && (
              <>
                <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full">
                  {(["positive", "neutral", "negative"] as const).map((k) => (
                    <span
                      key={k}
                      style={{ width: `${(100 * (n.data!.summary.counts![k] || 0)) / Math.max(1, n.data!.summary.texts || 1)}%` }}
                      className={k === "positive" ? "bg-[var(--status-good)]" : k === "negative" ? "bg-[var(--status-critical)]" : "bg-surface-3"}
                    />
                  ))}
                </div>
                <div className="mt-2 space-y-1 text-xs text-ink-2">
                  <div>▲ Positive: {n.data.summary.counts.positive || 0}</div>
                  <div>– Neutral: {n.data.summary.counts.neutral || 0}</div>
                  <div>▼ Negative: {n.data.summary.counts.negative || 0}</div>
                </div>
              </>
            )}
          </div>
          <ul className="divide-y divide-line lg:col-span-2">
            {n.data.headlines.map((h, i) => (
              <li key={i} className="flex items-start justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <div className="text-sm text-ink">{h.title}</div>
                  <div className="mt-0.5 text-xs text-ink-3">
                    {h.source} · {ago(h.published)}
                  </div>
                </div>
                <Badge tone={h.label === "positive" ? "up" : h.label === "negative" ? "down" : "neutral"}>
                  {h.label === "positive" ? "▲" : h.label === "negative" ? "▼" : "–"} {h.label}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function RiskTab({ symbol, horizon }: { symbol: string; horizon: number }) {
  const r = useApi(() => api.tool<Risk>("risk.assess", { symbol, horizon_days: horizon }), [symbol, horizon]);
  if (r.error) return <ErrorNote message={r.error} onRetry={r.reload} />;
  if (!r.data) return <Loading />;
  const d = r.data;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="rounded-lg border border-line p-4">
        <div className="text-[13px] text-ink-2">Risk level</div>
        <div className="mt-2">
          <RiskBadge level={d.risk_level} />
        </div>
        <p className="mt-3 text-sm text-ink-2">From yearly volatility: low below 15%, medium 15–30%, high above 30%.</p>
        <div className="mt-3 text-sm">
          Volatility is <span className="font-medium">{d.volatility_regime}</span>
          {d.volatility_regime === "rising" ? " (20-day well above 60-day)" : d.volatility_regime === "falling" ? " (20-day well below 60-day)" : ""}.
        </div>
      </div>
      <div>
        <Row label="Volatility, 20 days (yearly)">{pct(d.volatility_20d_annual)}</Row>
        <Row label="Volatility, 60 days (yearly)">{pct(d.volatility_60d_annual)}</Row>
        <Row label="Volatility, 1 year">{pct(d.volatility_1y_annual)}</Row>
        {d.beta_1y !== undefined && (
          <Row label="Beta vs the Nifty 50" hint="1 = moves with the index">
            {num(d.beta_1y)}
          </Row>
        )}
      </div>
      <div>
        <Row label={`Value at risk, ${d.horizon_days} day(s), 95%`} hint="loss exceeded in only 5% of past windows">
          {pct(d.var_95_horizon)}
        </Row>
        <Row label={`Worst ${d.horizon_days}-day loss, 3 years`}>{d.worst_horizon_loss_3y !== null ? pct(d.worst_horizon_loss_3y) : "—"}</Row>
        <Row label="Biggest fall from a peak, 1 year">{pct(d.max_drawdown_1y)}</Row>
      </div>
    </div>
  );
}

const STRATEGIES = [
  { value: "sma_cross", label: "Moving-average cross" },
  { value: "rsi_reversion", label: "RSI reversion" },
  { value: "trend_200", label: "200-day trend" },
  { value: "buy_hold", label: "Buy and hold" },
];

export function StrategyTab({ symbol }: { symbol: string }) {
  const [strategy, setStrategy] = useState("sma_cross");
  const [years, setYears] = useState(3);
  const [cost, setCost] = useState(10);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<StrategyResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      setRes(await api.tool<StrategyResult>("backtest.strategy", { symbol, strategy, years, cost_bps: cost }));
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-[13px] text-ink-2">
          Rule
          <select value={strategy} onChange={(e) => setStrategy(e.target.value)} className="mt-1 block h-9 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink">
            {STRATEGIES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[13px] text-ink-2">
          Years
          <select value={years} onChange={(e) => setYears(Number(e.target.value))} className="mt-1 block h-9 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink">
            {[1, 2, 3, 4, 5].map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <label className="text-[13px] text-ink-2">
          Cost per trade side (bps)
          <input type="number" min={0} max={100} value={cost} onChange={(e) => setCost(Math.max(0, Math.min(100, Number(e.target.value))))} className="mt-1 block h-9 w-28 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink" />
        </label>
        <Button variant="primary" icon={<Play className="size-4" />} busy={busy} onClick={run}>
          Run paper backtest
        </Button>
      </div>
      {err && <ErrorNote message={err} className="mt-4" />}
      {res && (
        <div className={cx("mt-5", busy && "opacity-60")}>
          <p className="mb-3 text-sm text-ink-2">
            Rule: <span className="text-ink">{res.rule}</span> · {res.days} trading days to {day(res.to)} · {res.cost_bps} bps per side
          </p>
          <div className="table-wrap rounded-lg border border-line">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs text-ink-2">
                <tr>
                  <th className="px-3 py-2 font-medium" />
                  <th className="px-3 py-2 text-right font-medium">Total return</th>
                  <th className="px-3 py-2 text-right font-medium">Yearly (CAGR)</th>
                  <th className="px-3 py-2 text-right font-medium">Sharpe</th>
                  <th className="px-3 py-2 text-right font-medium">Biggest fall</th>
                </tr>
              </thead>
              <tbody className="num">
                {[
                  ["This rule", res.result],
                  ["Buy and hold", res.buy_and_hold],
                ].map(([label, s]) => {
                  const st = s as StrategyResult["result"];
                  return (
                    <tr key={label as string} className="border-t border-line">
                      <td className="px-3 py-2 font-medium">{label as string}</td>
                      <td className="px-3 py-2 text-right">{signedPct(100 * st.total_return, 1)}</td>
                      <td className="px-3 py-2 text-right">{st.cagr !== null ? signedPct(100 * st.cagr, 1) : "—"}</td>
                      <td className="px-3 py-2 text-right">{st.sharpe ?? "—"}</td>
                      <td className="px-3 py-2 text-right">{pct(st.max_drawdown, 1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
            <div className="rounded-lg bg-surface-2 px-3 py-2">
              <div className="text-xs text-ink-2">Time in the market</div>
              <div className="font-semibold">{pct(res.time_in_market, 0)}</div>
            </div>
            <div className="rounded-lg bg-surface-2 px-3 py-2">
              <div className="text-xs text-ink-2">Round trips</div>
              <div className="font-semibold">{res.round_trips}</div>
            </div>
            <div className="rounded-lg bg-surface-2 px-3 py-2">
              <div className="text-xs text-ink-2">Winning trades</div>
              <div className="font-semibold">{res.win_rate !== null ? pct(res.win_rate, 0) : "—"}</div>
            </div>
          </div>
          <p className="mt-3 text-xs text-ink-3">Paper backtest on daily closes, decided at the close and held from the next day. Past results do not predict future ones.</p>
        </div>
      )}
    </div>
  );
}

export function ReliabilityTab({ symbol }: { symbol: string }) {
  const v = useApi(getLatestValidation, []);
  if (v.error) return <ErrorNote message={v.error} onRetry={v.reload} />;
  if (v.loading && !v.data) return <Loading />;
  const rep = v.data?.report;
  if (!rep) return <Empty title="No validation yet">Run a model validation to see how each model did on this instrument.</Empty>;
  const mine = rep.by_symbol[symbol];
  if (!mine)
    return (
      <Empty title="Not in the latest validation" action={<Link to="/validation" className="text-sm font-medium text-accent hover:underline">See the validation</Link>}>
        {symbol} was not one of the {rep.data.symbols_used.length} instruments tested.
      </Empty>
    );
  const hs = Object.keys(mine).sort((a, b) => Number(a) - Number(b));
  return (
    <div>
      <Notice tone="neutral" className="mb-4">
        Each figure rests on only {mine[hs[0]]?.price_forecasts ?? rep.params.origins} past forecasts per model, so one instrument's “best model” is often luck. A model counts as beating “no
        change” here only when its whole 95% interval is below 1.
      </Notice>
      <div className="table-wrap rounded-lg border border-line">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-2 text-xs text-ink-2">
            <tr>
              <th className="px-3 py-2 font-medium">Days ahead</th>
              <th className="px-3 py-2 font-medium">Lowest error</th>
              <th className="px-3 py-2 text-right font-medium">Error vs “no change”</th>
              <th className="px-3 py-2 text-right font-medium">95% interval</th>
              <th className="px-3 py-2 font-medium">Beats “no change”?</th>
              <th className="px-3 py-2 font-medium">Best up/down model</th>
            </tr>
          </thead>
          <tbody className="num">
            {hs.map((h) => {
              const x = mine[h];
              const best = x.best_price_model ? x.models[x.best_price_model] : undefined;
              return (
                <tr key={h} className="border-t border-line">
                  <td className="px-3 py-2 font-medium">{h}</td>
                  <td className="px-3 py-2">{x.best_price_model ? modelName(x.best_price_model) : "—"}</td>
                  <td className="px-3 py-2 text-right">{best?.mase != null ? best.mase.toFixed(3) : "—"}</td>
                  <td className="px-3 py-2 text-right text-ink-2">{best?.mase_ci ? `${best.mase_ci[0].toFixed(2)} – ${best.mase_ci[1].toFixed(2)}` : "too few"}</td>
                  <td className="px-3 py-2">{x.beats_random_walk ? <Badge tone="up">✓ Yes</Badge> : <Badge>✗ Not proven</Badge>}</td>
                  <td className="px-3 py-2">{x.best_direction_model ? modelName(x.best_direction_model) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Link to="/validation" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
        All models across the Nifty 50 <ExternalLink className="size-3.5" />
      </Link>
    </div>
  );
}
