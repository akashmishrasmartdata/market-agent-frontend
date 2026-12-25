import { CheckCircle2, Clock, RefreshCw, XCircle } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useFeedback } from "../components/feedback";
import { Badge, Button, Card, CardHeader, DirectionBadge, Empty, ErrorNote, Loading, Meter, PageHeader, Segmented, Stat, cx } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { dateTime, day, num, pct, plain, price, shortSymbol } from "../lib/format";
import { useApi } from "../lib/hooks";

export default function Predictions() {
  const { toast } = useFeedback();
  const [days, setDays] = useState(90);
  const [filter, setFilter] = useState<"all" | "checked" | "waiting">("all");
  const tr = useApi(() => api.trackRecord(undefined, days), [days]);
  const list = useApi(() => api.predictions({ limit: 300, checked: filter === "all" ? undefined : filter === "checked" }), [filter]);
  const [busy, setBusy] = useState(false);

  const check = async () => {
    setBusy(true);
    try {
      const r = await api.evaluatePredictions();
      const n = (r.checked as number | undefined) ?? (r.evaluated as number | undefined);
      toast(n !== undefined ? `Checked ${n} prediction(s) against the real close.` : "Due predictions checked against the real close.", "ok");
      tr.reload();
      list.reload();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const t = tr.data;
  return (
    <div>
      <PageHeader
        title="Predictions and track record"
        subtitle="Every prediction the agents and this dashboard make is stored, then checked against the real close once its date has passed (every hour, or now)."
        right={
          <>
            <Segmented
              value={days}
              onChange={setDays}
              label="Period"
              options={[
                { value: 30, label: "30 days" },
                { value: 90, label: "90 days" },
                { value: 365, label: "1 year" },
              ]}
            />
            <Button icon={<RefreshCw className="size-4" />} busy={busy} onClick={check}>
              Check due predictions
            </Button>
          </>
        }
      />
      {tr.error && <ErrorNote message={tr.error} onRetry={tr.reload} className="mb-4" />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Card>
          <Stat label="Predictions" value={t ? t.predictions : "—"} sub={t ? `${t.checked} checked · ${t.waiting} waiting` : ""} />
        </Card>
        <Card>
          <Stat label="Direction right" value={t?.direction_hit_rate !== undefined ? pct(t.direction_hit_rate, 0) : "—"} sub={t?.direction_calls !== undefined ? `of ${t.direction_calls} up/down calls` : "no calls checked yet"} />
        </Card>
        <Card>
          <Stat label="Average error" value={t?.mean_error_pct !== undefined ? `${num(t.mean_error_pct, 2)}%` : "—"} sub="predicted vs real close" />
        </Card>
        <Card>
          <Stat label="Inside the range" value={t?.inside_range_rate !== undefined ? pct(t.inside_range_rate, 0) : "—"} sub="80% would be right" />
        </Card>
        <Card>
          <Stat label="Brier score" value={t?.brier !== undefined ? num(t.brier, 3) : "—"} sub="0 perfect · 0.25 coin toss" />
        </Card>
        <Card>
          <Stat label="Period" value={`${days} days`} sub={t?.symbol === "all" ? "all instruments" : t?.symbol} />
        </Card>
      </div>
      {t?.note && <p className="mt-3 text-sm text-ink-2">{t.note}</p>}

      {t?.hit_rate_by_confidence && Object.keys(t.hit_rate_by_confidence).length > 0 && (
        <Card className="mt-6">
          <CardHeader title="Direction hit rate by confidence" subtitle="Higher confidence should mean more hits; if it does not, the confidence rules need work." />
          <div className="space-y-3">
            {["high", "medium", "low", "unrated"]
              .filter((k) => t.hit_rate_by_confidence![k])
              .map((k) => {
                const v = t.hit_rate_by_confidence![k];
                return (
                  <div key={k} className="grid grid-cols-[110px_1fr_120px] items-center gap-3 text-sm">
                    <span className="capitalize text-ink-2">{k}</span>
                    <Meter value={v.hit_rate} label={`${k} confidence hit rate`} />
                    <span className="num text-right">
                      <span className="font-semibold">{pct(v.hit_rate, 0)}</span> <span className="text-ink-3">of {v.calls}</span>
                    </span>
                  </div>
                );
              })}
          </div>
        </Card>
      )}

      <Card className="mt-6" pad={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
          <h2 className="text-[15px] font-semibold">All predictions</h2>
          <Segmented
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All" },
              { value: "checked", label: "Checked" },
              { value: "waiting", label: "Waiting" },
            ]}
          />
        </div>
        {list.error ? (
          <div className="px-5 pb-5">
            <ErrorNote message={list.error} onRetry={list.reload} />
          </div>
        ) : !list.data ? (
          <Loading />
        ) : !list.data.predictions.length ? (
          <Empty title="No predictions yet">
            Open an instrument and run a prediction, or ask the <Link className="text-accent hover:underline" to="/assistant">assistant</Link>.
          </Empty>
        ) : (
          <div className={cx("table-wrap", list.loading && "opacity-60")}>
            <table className="w-full text-left text-sm">
              <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Instrument</th>
                  <th className="px-3 py-2.5 font-medium">Made</th>
                  <th className="px-3 py-2.5 font-medium">For</th>
                  <th className="px-3 py-2.5 text-right font-medium">Then</th>
                  <th className="px-3 py-2.5 text-right font-medium">Predicted</th>
                  <th className="px-3 py-2.5 text-right font-medium">Range</th>
                  <th className="px-3 py-2.5 font-medium">Call</th>
                  <th className="px-3 py-2.5 text-right font-medium">Real close</th>
                  <th className="px-5 py-2.5 font-medium">Outcome</th>
                </tr>
              </thead>
              <tbody className="num">
                {list.data.predictions.map((p) => (
                  <tr key={p.id} className="border-b border-line last:border-b-0">
                    <td className="px-5 py-2.5">
                      <Link to={`/instrument/${encodeURIComponent(p.symbol)}`} className="font-medium text-ink hover:text-accent">
                        {shortSymbol(p.symbol)}
                      </Link>
                      <div className="text-xs text-ink-3">{p.horizon_days} day(s) ahead</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-ink-2">{dateTime(p.made_at)}</td>
                    <td className="px-3 py-2.5">{day(p.target_date)}</td>
                    <td className="px-3 py-2.5 text-right">{price(p.last_close, p.currency)}</td>
                    <td className="px-3 py-2.5 text-right font-medium">{price(p.likely, p.currency)}</td>
                    <td className="px-3 py-2.5 text-right text-xs text-ink-2">
                      {price(p.low, p.currency, 0)} – {plain(p.high, p.currency, 0)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col items-start gap-1">
                        <DirectionBadge direction={p.direction} />
                        <span className="text-xs text-ink-3">
                          {pct(p.prob_up, 0)} up · {p.confidence}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">{p.actual_close !== null ? price(p.actual_close, p.currency) : <span className="text-ink-3">—</span>}</td>
                    <td className="px-5 py-2.5">
                      {p.outcome ? (
                        <div className="flex flex-col items-start gap-1 text-xs">
                          {p.outcome.direction_hit === true && (
                            <Badge tone="up">
                              <CheckCircle2 className="size-3" /> Direction right
                            </Badge>
                          )}
                          {p.outcome.direction_hit === false && (
                            <Badge tone="down">
                              <XCircle className="size-3" /> Direction wrong
                            </Badge>
                          )}
                          <span className="text-ink-2">
                            error {num(p.outcome.error_pct, 2)}% · {p.outcome.inside_range ? "inside range" : "outside range"}
                          </span>
                        </div>
                      ) : (
                        <Badge>
                          <Clock className="size-3" /> Waiting for {day(p.target_date, false)}
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
