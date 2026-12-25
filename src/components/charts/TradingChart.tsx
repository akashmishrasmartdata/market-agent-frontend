import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../lib/api";
import { plain } from "../../lib/format";
import { useApi, useEvery } from "../../lib/hooks";
import { liveStore, useLive, type Tick } from "../../lib/live";
import type { Bar, PathPoint } from "../../lib/types";
import { ErrorNote, Segmented, Spinner, cx } from "../ui";

/**
 * A trading chart (TradingView's open-source lightweight-charts): candles or a line, intervals from 1 minute to a day,
 * zoom with the wheel or a pinch, drag to move, hover for a bar's open/high/low/close. The newest bar moves with every
 * trade pushed by the live stream; the bars are fetched again every minute (every 5 minutes for daily bars).
 */

export const CHART_INTERVALS = [
  { value: "1m", label: "1m", seconds: 60 },
  { value: "3m", label: "3m", seconds: 180 },
  { value: "5m", label: "5m", seconds: 300 },
  { value: "10m", label: "10m", seconds: 600 },
  { value: "15m", label: "15m", seconds: 900 },
  { value: "30m", label: "30m", seconds: 1800 },
  { value: "1h", label: "1h", seconds: 3600 },
  { value: "1d", label: "1D", seconds: 86400 },
  { value: "1w", label: "1W", seconds: 604800 },
  { value: "1mo", label: "1M", seconds: 2592000 },
] as const;
export type ChartInterval = (typeof CHART_INTERVALS)[number]["value"];
type ChartType = "candles" | "line";

const DAY_RANGES = [
  { value: 22, label: "1M" },
  { value: 65, label: "3M" },
  { value: 130, label: "6M" },
  { value: 252, label: "1Y" },
  { value: 756, label: "3Y" },
  { value: 1250, label: "5Y" },
];
const INTRADAY_BARS_SHOWN = 120;

// The chart writes times as UTC, so IST times are moved by +5:30 and its axis reads IST.
const IST_SHIFT = 19_800;
const shown = (t: number) => (t + IST_SHIFT) as UTCTimestamp;
const istDayStart = (t: number) => Math.floor((t + IST_SHIFT) / 86_400) * 86_400 - IST_SHIFT;
const dateShown = (d: string) => (Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 1000) as UTCTimestamp;

const stored = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  const v = localStorage.getItem(key) as T | null;
  return v && allowed.includes(v) ? v : fallback;
};

function css(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function rgba(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  if (h.length !== 6) return hex;
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function palette() {
  return {
    ink2: css("--ink-2"),
    ink3: css("--ink-3"),
    line: css("--line"),
    axis: css("--axis"),
    up: css("--up"),
    down: css("--down"),
    price: css("--series-1"),
    forecast: css("--series-2"),
    ma50: css("--series-3"),
    ma200: css("--series-4"),
  };
}

function sma(values: number[], n: number): (number | undefined)[] {
  const out: (number | undefined)[] = [];
  let sum = 0;
  values.forEach((v, i) => {
    sum += v;
    if (i >= n) sum -= values[i - n];
    out.push(i >= n - 1 ? sum / n : undefined);
  });
  return out;
}

/** Moves the newest bar with a trade, or starts the next one (intraday bars start at the session's open). */
export function applyTick(bars: Bar[], t: Tick, step: number, sessionOpen: string | null | undefined): Bar | null {
  const ts = Math.floor(Date.parse(t.price_time) / 1000);
  const last = bars[bars.length - 1];
  if (!last || !Number.isFinite(ts) || !(t.price > 0)) return null;
  let start: number;
  if (step > 86_400) {
    // A week or month bar: the trade moves the newest bar while it is still in its period (the next one comes with a refetch).
    const d = new Date((last[0] + 19_800) * 1000);
    const next = step === 604_800 ? last[0] + 604_800 : Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 1000 - 19_800;
    if (ts < last[0] || ts >= next) return null;
    start = last[0];
  } else if (step >= 86_400) start = istDayStart(ts);
  else if (istDayStart(ts) === istDayStart(last[0]) && ts >= last[0]) start = last[0] + Math.floor((ts - last[0]) / step) * step;
  else {
    const [h, m] = (sessionOpen || "09:15").split(":").map(Number);
    const open = istDayStart(ts) + h * 3600 + m * 60;
    if (ts < open) return null;
    start = open + Math.floor((ts - open) / step) * step;
  }
  if (start < last[0]) return null;
  const p = t.price;
  const bar: Bar = start === last[0] ? [start, last[1], Math.max(last[2], p), Math.min(last[3], p), p, last[5]] : [start, p, p, p, p, 0];
  if (start === last[0]) bars[bars.length - 1] = bar;
  else bars.push(bar);
  return bar;
}

/** Volume the Indian way: 950, 13.8K, 4.2L (lakh), 1.3Cr (crore). */
const volumeText = (v: number) =>
  v >= 1e7 ? `${(v / 1e7).toFixed(2)}Cr` : v >= 1e5 ? `${(v / 1e5).toFixed(2)}L` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : String(Math.round(v));

type Series = {
  candles: ISeriesApi<"Candlestick">;
  line: ISeriesApi<"Line">;
  volume: ISeriesApi<"Histogram">;
  ma50: ISeriesApi<"Line">;
  ma200: ISeriesApi<"Line">;
  likely: ISeriesApi<"Line">;
  low: ISeriesApi<"Line">;
  high: ISeriesApi<"Line">;
};

/** An intraday forecast drawn on the chart of the same interval: from the last finished bar, next bars' times. */
export type IntradayPath = { interval: string; anchor: { time: number; close: number }; points: { time: number; likely: number; low: number; high: number }[] };

export function TradingChart({
  symbol,
  forecast,
  intraday,
  onInterval,
  goTo,
  height = 440,
  storageKey = "mi-chart",
  showMa200 = false,
}: {
  symbol: string;
  forecast?: PathPoint[];
  intraday?: IntradayPath | null;
  /** Told the chosen interval (on mount and on every change). */
  onInterval?: (v: ChartInterval) => void;
  /** Switches the chart to this interval (a new `at` switches again, e.g. after the reader moved away). */
  goTo?: { interval: ChartInterval; at: number } | null;
  height?: number;
  /** Where the chosen interval and chart type are remembered (each chart keeps its own). */
  storageKey?: string;
  showMa200?: boolean;
}) {
  const [interval, setIntervalValue] = useState<ChartInterval>(() => stored(`${storageKey}-interval`, CHART_INTERVALS.map((i) => i.value), "1d"));
  const [type, setType] = useState<ChartType>(() => stored(`${storageKey}-type`, ["candles", "line"] as const, "candles"));
  const [days, setDays] = useState(252);
  const [ma50, setMa50] = useState(true);
  const [ma200, setMa200] = useState(showMa200);
  const [hover, setHover] = useState<Bar | null>(null);
  const [, setVersion] = useState(0); // re-render after a trade moved the newest bar
  const step = CHART_INTERVALS.find((i) => i.value === interval)!.seconds;
  const daily = interval === "1d" || interval === "1w" || interval === "1mo";

  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<Series | null>(null);
  const bars = useRef<Bar[]>([]);
  const byTime = useRef(new Map<number, Bar>());
  const framed = useRef("");

  const data = useApi(() => api.bars(symbol, interval), [symbol, interval]);
  useEvery(data.refresh, daily ? 300_000 : 60_000);
  const set = data.data && data.data.symbol && data.data.interval === interval ? data.data : undefined;
  const live = useLive([symbol]);
  const tick = liveStore.tick(symbol);
  const hasVolume = useMemo(() => (set?.bars || []).some((b) => b[5] > 0), [set]);

  const choose = (v: ChartInterval) => {
    localStorage.setItem(`${storageKey}-interval`, v);
    setIntervalValue(v);
  };
  useEffect(() => {
    onInterval?.(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interval]);
  useEffect(() => {
    if (goTo) choose(goTo.interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goTo?.interval, goTo?.at]);
  const chooseType = (v: ChartType) => {
    localStorage.setItem(`${storageKey}-type`, v);
    setType(v);
  };

  // The chart, once.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const c = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, fontFamily: "IBM Plex Sans, system-ui, sans-serif", fontSize: 11 },
      crosshair: { mode: CrosshairMode.Normal },
      handleScroll: { vertTouchDrag: false }, // on a phone, an up-down swipe over the chart still scrolls the page
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.08 } },
      timeScale: { borderVisible: false, rightOffset: 4, minBarSpacing: 0.5 },
      localization: { locale: "en-IN", priceFormatter: (p: number) => plain(p, "INR", 2) },
    });
    const s: Series = {
      candles: c.addSeries(CandlestickSeries, { borderVisible: false, priceLineVisible: true }),
      line: c.addSeries(LineSeries, { lineWidth: 2, priceLineVisible: true, crosshairMarkerRadius: 4 }),
      volume: c.addSeries(HistogramSeries, { priceScaleId: "volume", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false }),
      ma50: c.addSeries(LineSeries, { lineWidth: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false }),
      ma200: c.addSeries(LineSeries, { lineWidth: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false }),
      likely: c.addSeries(LineSeries, { lineWidth: 2, lineStyle: LineStyle.Dashed, lastValueVisible: true, priceLineVisible: false, crosshairMarkerVisible: false }),
      low: c.addSeries(LineSeries, { lineWidth: 1, lineStyle: LineStyle.Dotted, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false }),
      high: c.addSeries(LineSeries, { lineWidth: 1, lineStyle: LineStyle.Dotted, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false }),
    };
    c.priceScale("volume").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    const paint = () => {
      const p = palette();
      c.applyOptions({
        layout: { textColor: p.ink3 },
        grid: { vertLines: { color: rgba(p.line, 0.6) }, horzLines: { color: p.line } },
        crosshair: { vertLine: { color: p.axis, labelBackgroundColor: p.ink2 }, horzLine: { color: p.axis, labelBackgroundColor: p.ink2 } },
      });
      s.candles.applyOptions({ upColor: p.up, downColor: p.down, wickUpColor: p.up, wickDownColor: p.down });
      s.line.applyOptions({ color: p.price });
      s.ma50.applyOptions({ color: p.ma50 });
      s.ma200.applyOptions({ color: p.ma200 });
      s.likely.applyOptions({ color: p.forecast });
      s.low.applyOptions({ color: rgba(p.forecast, 0.55) });
      s.high.applyOptions({ color: rgba(p.forecast, 0.55) });
    };
    paint();
    const theme = new MutationObserver(paint);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    const onMove = (param: MouseEventParams<Time>) => setHover(param.time !== undefined ? byTime.current.get(param.time as number) || null : null);
    c.subscribeCrosshairMove(onMove);
    chart.current = c;
    series.current = s;
    return () => {
      theme.disconnect();
      c.unsubscribeCrosshairMove(onMove);
      c.remove();
      chart.current = null;
      series.current = null;
    };
  }, []);

  // The bars, averages and forecast.
  useEffect(() => {
    const c = chart.current;
    const s = series.current;
    if (!c || !s || !set) return;
    const p = palette();
    c.applyOptions({ timeScale: { timeVisible: !daily, secondsVisible: false } });
    bars.current = set.bars.map((b) => [...b] as Bar);
    byTime.current = new Map(bars.current.map((b) => [shown(b[0]) as number, b]));
    const ohlc = bars.current.map((b) => ({ time: shown(b[0]), open: b[1], high: b[2], low: b[3], close: b[4] }));
    s.candles.setData(ohlc);
    s.line.setData(bars.current.map((b) => ({ time: shown(b[0]), value: b[4] })));
    s.candles.applyOptions({ visible: type === "candles" });
    s.line.applyOptions({ visible: type === "line" });
    s.volume.setData(hasVolume ? bars.current.map((b) => ({ time: shown(b[0]), value: b[5], color: rgba(b[4] >= b[1] ? p.up : p.down, 0.35) })) : []);
    const closes = bars.current.map((b) => b[4]);
    const line = (values: (number | undefined)[]) =>
      values.flatMap((v, k) => (v === undefined ? [] : [{ time: shown(bars.current[k][0]), value: v }]));
    s.ma50.setData(ma50 ? line(sma(closes, 50)) : []);
    s.ma200.setData(ma200 ? line(sma(closes, 200)) : []);

    // The forecast (daily) leaves from the close of the day it was made from; an intraday one from its last bar.
    const path = interval === "1d" && forecast?.length ? forecast : [];
    const ipath = !daily && intraday && intraday.interval === interval && intraday.points.length ? intraday : null;
    if (path.length) {
      const first = dateShown(path[0].date);
      const anchor = [...bars.current].reverse().find((b) => shown(b[0]) < first);
      const start = anchor ? [{ time: shown(anchor[0]), value: anchor[4] }] : [];
      s.likely.setData([...start, ...path.map((x) => ({ time: dateShown(x.date), value: x.likely }))]);
      s.low.setData([...start, ...path.map((x) => ({ time: dateShown(x.date), value: x.low }))]);
      s.high.setData([...start, ...path.map((x) => ({ time: dateShown(x.date), value: x.high }))]);
    } else if (ipath) {
      const start = [{ time: shown(ipath.anchor.time), value: ipath.anchor.close }];
      const pts = ipath.points.filter((x) => x.time > ipath.anchor.time);
      s.likely.setData([...start, ...pts.map((x) => ({ time: shown(x.time), value: x.likely }))]);
      s.low.setData([...start, ...pts.map((x) => ({ time: shown(x.time), value: x.low }))]);
      s.high.setData([...start, ...pts.map((x) => ({ time: shown(x.time), value: x.high }))]);
    } else {
      s.likely.setData([]);
      s.low.setData([]);
      s.high.setData([]);
    }

    // Frame the view only for a new symbol, interval, range or forecast (a refresh keeps the user's zoom).
    const ahead = path.length || ipath?.points.length || 0;
    const frame = `${set.symbol}|${interval}|${days}|${ahead}`;
    if (frame !== framed.current) {
      framed.current = frame;
      const n = bars.current.length;
      const count = interval === "1d" ? Math.min(days, n) : daily ? n : Math.min(INTRADAY_BARS_SHOWN, n);
      c.timeScale().setVisibleLogicalRange({ from: n - count, to: n - 1 + (ahead ? ahead + 4 : 4) });
    }
  }, [set, type, ma50, ma200, forecast, intraday, daily, days, interval, hasVolume]);

  // Every pushed trade moves the newest bar.
  useEffect(() => {
    const s = series.current;
    if (!s || !set || !tick || (tick.currency ?? "") !== (set.currency ?? "")) return;
    const b = applyTick(bars.current, tick, step, set.session_open);
    if (!b) return;
    byTime.current.set(shown(b[0]), b);
    s.candles.update({ time: shown(b[0]), open: b[1], high: b[2], low: b[3], close: b[4] });
    s.line.update({ time: shown(b[0]), value: b[4] });
    if (hasVolume) s.volume.update({ time: shown(b[0]), value: b[5], color: rgba(b[4] >= b[1] ? palette().up : palette().down, 0.35) });
    setVersion((v) => v + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick?.price_time, tick?.price, set]);

  const shownBar = hover || bars.current[bars.current.length - 1];
  const prevBar = shownBar ? bars.current[bars.current.indexOf(shownBar) - 1] : undefined;
  const change = shownBar && prevBar ? shownBar[4] - prevBar[4] : undefined;
  const cur = set?.currency;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented size="sm" value={interval} onChange={choose} options={CHART_INTERVALS.map((i) => ({ value: i.value, label: i.label }))} label="Interval" />
        <Segmented
          size="sm"
          value={type}
          onChange={chooseType}
          options={[
            { value: "candles", label: "Candles" },
            { value: "line", label: "Line" },
          ]}
          label="Chart type"
        />
        <label className="flex items-center gap-1.5 text-xs text-ink-2">
          <input type="checkbox" checked={ma50} onChange={(e) => setMa50(e.target.checked)} className="accent-[var(--series-3)]" />
          MA 50
        </label>
        <label className="flex items-center gap-1.5 text-xs text-ink-2">
          <input type="checkbox" checked={ma200} onChange={(e) => setMa200(e.target.checked)} className="accent-[var(--series-4)]" />
          MA 200
        </label>
        {interval === "1d" && <Segmented size="sm" value={days} onChange={setDays} options={DAY_RANGES} label="Range" />}
        <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-ink-2">
          {live ? (
            <>
              <span className="size-2 rounded-full bg-[var(--status-good)]" aria-hidden />
              Live: the newest bar moves with every trade
            </>
          ) : (
            "Updated every minute"
          )}
        </span>
      </div>

      <div className="mb-1 flex min-h-5 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-ink-2">
          {shownBar && (
            <>
              <span className="font-medium text-ink">
                {set?.name || symbol} · {CHART_INTERVALS.find((i) => i.value === interval)!.label}
              </span>
              <span className="num">O {plain(shownBar[1], cur)}</span>
              <span className="num">H {plain(shownBar[2], cur)}</span>
              <span className="num">L {plain(shownBar[3], cur)}</span>
              <span className="num">C {plain(shownBar[4], cur)}</span>
              {change !== undefined && prevBar && (
                <span className={cx("num", change >= 0 ? "text-up" : "text-down")}>
                  {change >= 0 ? "+" : "−"}
                  {plain(Math.abs(change), cur)} ({change >= 0 ? "+" : "−"}
                  {Math.abs((100 * change) / prevBar[4]).toFixed(2)}%)
                </span>
              )}
              {hasVolume && <span className="num">Vol {volumeText(shownBar[5])}</span>}
            </>
          )}
      </div>
      <div className="relative" style={{ height }}>
        <div ref={box} className="absolute inset-0" />
        {!set && !data.error && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Spinner label="Loading the chart…" />
          </div>
        )}
        {data.error && !set && (
          <div className="absolute inset-x-0 top-10">
            <ErrorNote message={data.error} onRetry={data.reload} />
          </div>
        )}
      </div>
      {set?.unit && <p className="mt-1 text-xs text-ink-3">Price {set.unit}.</p>}
    </div>
  );
}
