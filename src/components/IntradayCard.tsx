import { AlertTriangle, CheckCircle2, LineChart, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, friendlyError } from "../lib/api";
import { modelName, price } from "../lib/format";
import { useApi, useElapsed } from "../lib/hooks";
import type { IntradayForecast } from "../lib/types";
import type { ChartInterval, IntradayPath } from "./charts/TradingChart";
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Notice, Segmented, Spinner, cx } from "./ui";

/** Bar sizes with a forecast, the bars ahead offered for each (the ones the intraday validation tests), and their minutes. */
const SIZES = { "5m": { minutes: 5, ahead: [1, 3, 6, 12] }, "15m": { minutes: 15, ahead: [1, 2, 4, 8] }, "1h": { minutes: 60, ahead: [1, 2, 3, 6] } } as const;
type Size = keyof typeof SIZES;
const isSize = (v: string): v is Size => v in SIZES;

const span = (bars: number, size: Size) => {
  const m = bars * SIZES[size].minutes;
  return m >= 60 ? `${+(m / 60).toFixed(1)} h` : `${m} min`;
};
const clock = (t: number) => new Date(t * 1000).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });
const dayClock = (t: number) =>
  new Date(t * 1000).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });

/**
 * The next few 5-minute, 15-minute or hourly bars, with what the intraday validation found at that horizon. Research: the
 * page says plainly when nothing is proven, and the path is drawn on the price chart of the same bar size.
 */
export function IntradayCard({
  symbol,
  currency,
  chartInterval,
  onPath,
  onShow,
}: {
  symbol: string;
  currency?: string;
  chartInterval: ChartInterval | null;
  onPath: (p: IntradayPath | null) => void;
  onShow: (v: ChartInterval) => void;
}) {
  const [size, setSize] = useState<Size>(() => (chartInterval && isSize(chartInterval) ? chartInterval : "15m"));
  const [ahead, setAhead] = useState<number>(SIZES[size].ahead[2]);
  const [f, setF] = useState<IntradayForecast | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const elapsed = useElapsed(busy);
  const verdict = useApi(() => api.intradayVerdict(size, ahead, symbol), [size, ahead, symbol]);

  // A new instrument starts clean.
  useEffect(() => {
    setF(null);
    setErr(null);
    onPath(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol]);

  const pickSize = (v: Size) => {
    setSize(v);
    setAhead(SIZES[v].ahead[2]);
  };

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.intradayForecast(symbol, size, ahead);
      setF(r);
      onPath({ interval: r.interval, anchor: r.last_bar, points: r.points });
      onShow(r.interval as ChartInterval);
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const end = f?.points[f.points.length - 1];
  const move = f && end ? end.likely / f.last_bar.close - 1 : null;
  const v = f?.validation ?? verdict.data;
  const okModels = f?.models.filter((m) => m.status === "ok") ?? [];
  const failed = f?.models.filter((m) => m.status !== "ok") ?? [];

  return (
    <Card className="mt-6">
      <CardHeader
        title="Intraday forecast (research)"
        subtitle="The next few 5-minute, 15-minute or hourly bars from the same finance models, shown with what their walk-forward test found. Study it; do not trade it unless the test proves an edge."
        right={
          <>
            <Segmented value={size} onChange={pickSize} label="Bar size" options={(Object.keys(SIZES) as Size[]).map((s) => ({ value: s, label: s }))} />
            <Segmented
              value={ahead}
              onChange={setAhead}
              label="Bars ahead"
              options={SIZES[size].ahead.map((a) => ({ value: a, label: `${a} · ${span(a, size)}` }))}
            />
            <Button variant="primary" icon={<Play className="size-4" />} busy={busy} onClick={run}>
              {f ? "Run again" : "Forecast"}
            </Button>
          </>
        }
      />

      {v && (
        <Notice
          className="mb-4"
          tone={v.proven ? "up" : "warn"}
          icon={v.proven ? <CheckCircle2 className="size-4" aria-hidden /> : <AlertTriangle className="size-4" aria-hidden />}
        >
          <div>
            <div className="font-medium text-ink">{v.proven ? "The test found an edge at this horizon" : v.validated ? "The test found no proven edge here" : "Not tested yet"}</div>
            <div className="mt-0.5 text-ink-2">{v.text}</div>
            {!v.validated && (
              <Link to="/validation" className="mt-1 inline-block font-medium text-accent hover:underline">
                Run the intraday validation
              </Link>
            )}
          </div>
        </Notice>
      )}

      {busy && (
        <div className="mb-4 rounded-lg bg-surface-2 px-4 py-3">
          <Spinner label={`Forecasting the next ${ahead} bars of ${size}… ${elapsed} s (usually 5–20 s)`} />
        </div>
      )}
      {err && <ErrorNote message={err} onRetry={run} className="mb-4" />}

      {f && end ? (
        <div className={cx("space-y-4", busy && "opacity-60")}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={f.validation.proven ? "up" : "warn"}>{f.signal}</Badge>
            {chartInterval === f.interval ? (
              <span className="text-xs text-ink-2">Drawn on the {f.interval} chart above (dashed, with its 10–90% range).</span>
            ) : (
              <Button size="sm" variant="ghost" icon={<LineChart className="size-3.5" />} onClick={() => onShow(f.interval as ChartInterval)}>
                Show on the {f.interval} chart
              </Button>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label={`Last finished bar · ${dayClock(f.last_bar.time)}`} value={price(f.last_bar.close, currency)} />
            <Stat
              label={`Likely at ${clock(end.time)} (${f.ahead} bars)`}
              value={price(end.likely, currency)}
              note={move !== null ? `${move >= 0 ? "+" : ""}${(move * 100).toFixed(2)}%` : undefined}
              tone={move === null ? undefined : move >= 0 ? "up" : "down"}
            />
            <Stat label="10–90% range then" value={`${price(end.low, currency)} – ${price(end.high, currency)}`} small />
            <Stat
              label="Chance of a rise"
              value={f.prob_up !== null ? `${Math.round(f.prob_up * 100)}%` : "—"}
              note={f.prob_up !== null && !f.validation.proven ? "not proven better than 50%" : undefined}
            />
          </dl>
          <div className="table-wrap rounded-lg border border-line">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-surface-2 text-xs text-ink-2">
                <tr>
                  <th className="px-3 py-2 font-medium">Bar</th>
                  <th className="px-3 py-2 text-right font-medium">Likely</th>
                  <th className="px-3 py-2 text-right font-medium">Low (10%)</th>
                  <th className="px-3 py-2 text-right font-medium">High (90%)</th>
                </tr>
              </thead>
              <tbody className="num">
                {f.points.map((p, i) => (
                  <tr key={p.time} className="border-t border-line">
                    <td className="px-3 py-1.5">
                      +{i + 1} · {dayClock(p.time)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-medium">{price(p.likely, currency)}</td>
                    <td className="px-3 py-1.5 text-right text-ink-2">{price(p.low, currency)}</td>
                    <td className="px-3 py-1.5 text-right text-ink-2">{price(p.high, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Notice>
            {okModels.length ? `From ${okModels.map((m) => modelName(m.model)).join(" and ")}. ` : ""}
            {failed.length ? `${failed.map((m) => modelName(m.model)).join(", ")} did not answer. ` : ""}
            {f.note}
          </Notice>
        </div>
      ) : (
        !busy &&
        !err && (
          <Empty title="No intraday forecast yet" icon={<LineChart className="size-5" />}>
            Pick a bar size and how many bars ahead, then forecast. It uses today’s and recent sessions’ bars; the line is drawn on the chart of the same bar size.
          </Empty>
        )
      )}
    </Card>
  );
}

function Stat({ label, value, note, tone, small }: { label: string; value: string; note?: string; tone?: "up" | "down"; small?: boolean }) {
  return (
    <div className="rounded-lg bg-surface-2 px-3 py-2.5">
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className={cx("num mt-0.5 font-semibold text-ink", small ? "text-sm" : "text-lg")}>{value}</dd>
      {note && <dd className={cx("num text-xs", tone === "up" ? "text-up" : tone === "down" ? "text-down" : "text-ink-3")}>{note}</dd>}
    </div>
  );
}
