import { Play, Radar } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CentredBar } from "../components/charts/ValidationCharts";
import { Badge, Button, Card, Empty, ErrorNote, Notice, PageHeader, RiskBadge, Segmented, Spinner, cx } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { getDefaultAgent } from "../lib/cache";
import { pct, price, shortSymbol, signedPct } from "../lib/format";
import { useApi, useElapsed } from "../lib/hooks";
import type { Scan as ScanT } from "../lib/types";

export default function Scan() {
  const nav = useNavigate();
  const agent = useApi(getDefaultAgent, []);
  const [horizon, setHorizon] = useState(5);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<ScanT | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const elapsed = useElapsed(busy);
  const list = agent.data?.definition.watchlist || [];

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      setRes(await api.tool<ScanT>("report.watchlist_scan", { horizon_days: horizon }, agent.data?.id));
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const maxAbs = Math.max(0.5, ...(res?.ranked || []).map((r) => Math.abs(r.expected_return_pct || 0)));

  return (
    <div>
      <PageHeader
        title="Watchlist scan"
        subtitle="Ranks the watchlist by forecast return per unit of risk over the chosen horizon. A forecast only counts when its model beat “no change” for that instrument."
        right={
          <>
            <Segmented
              value={horizon}
              onChange={setHorizon}
              label="Days ahead"
              options={[1, 5, 10, 30].map((h) => ({ value: h, label: h === 1 ? "1 day" : `${h} days` }))}
            />
            <Button variant="primary" icon={<Play className="size-4" />} busy={busy} onClick={run} disabled={!agent.data}>
              Run scan
            </Button>
          </>
        }
      />
      {agent.error && <ErrorNote message={agent.error} onRetry={agent.reload} className="mb-4" />}
      {list.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-ink-2">
          <span className="mr-1">Watchlist of {agent.data?.name}:</span>
          {list.slice(0, 10).map((s) => (
            <Badge key={s}>{shortSymbol(s)}</Badge>
          ))}
          {list.length > 10 && <span>(the first 10 are scanned)</span>}
        </div>
      )}
      <Card pad={false}>
        {busy && (
          <div className="border-b border-line px-5 py-4">
            <Spinner label={`Forecasting each instrument… ${elapsed} s (about 5 s per instrument)`} />
          </div>
        )}
        {err && (
          <div className="p-5">
            <ErrorNote message={err} onRetry={run} />
          </div>
        )}
        {!res && !busy && !err && (
          <Empty title="Run a scan" icon={<Radar className="size-5" />}>
            Choose the horizon and run it. Each instrument gets a fresh forecast from the price models.
          </Empty>
        )}
        {res && (
          <div className={cx("table-wrap", busy && "opacity-60")}>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-surface-2 text-xs text-ink-2">
                <tr>
                  <th className="px-5 py-2.5 font-medium">#</th>
                  <th className="px-3 py-2.5 font-medium">Instrument</th>
                  <th className="px-3 py-2.5 text-right font-medium">Last</th>
                  <th className="px-3 py-2.5 text-right font-medium">Forecast</th>
                  <th className="px-3 py-2.5 font-medium">Expected move</th>
                  <th className="px-3 py-2.5 text-right font-medium">Chance up</th>
                  <th className="px-3 py-2.5 text-right font-medium">Per unit of risk</th>
                  <th className="px-3 py-2.5 font-medium">Risk</th>
                  <th className="px-5 py-2.5 font-medium">Models vs “no change”</th>
                </tr>
              </thead>
              <tbody className="num">
                {res.ranked.map((r) => (
                  <tr key={r.symbol} onClick={() => nav(`/instrument/${encodeURIComponent(r.symbol)}`)} className="cursor-pointer border-b border-line last:border-b-0 hover:bg-surface-2">
                    <td className="px-5 py-2.5 text-ink-2">{r.rank}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-ink">{shortSymbol(r.symbol)}</div>
                      <div className="max-w-[220px] truncate text-xs text-ink-3">{r.name}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right">{price(r.last_close, r.currency)}</td>
                    <td className="px-3 py-2.5 text-right font-medium">{price(r.predicted_close, r.currency)}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <CentredBar value={r.expected_return_pct || 0} max={maxAbs} />
                        <span className={cx("w-16 text-right text-[13px] font-medium", (r.expected_return_pct || 0) > 0 ? "text-up" : (r.expected_return_pct || 0) < 0 ? "text-down" : "text-ink-2")}>
                          {(r.expected_return_pct || 0) > 0 ? "▲" : (r.expected_return_pct || 0) < 0 ? "▼" : ""} {signedPct(r.expected_return_pct)}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">{pct(r.prob_up, 0)}</td>
                    <td className="px-3 py-2.5 text-right">{r.risk_adjusted?.toFixed(2)}</td>
                    <td className="px-3 py-2.5">
                      <RiskBadge level={r.risk_level} />
                    </td>
                    <td className="px-5 py-2.5">
                      {r.best_skill === null || r.best_skill === undefined ? (
                        <span className="text-ink-3">not tested</span>
                      ) : r.best_skill > 0.02 ? (
                        <Badge tone="up">✓ beat it ({r.best_skill.toFixed(2)})</Badge>
                      ) : (
                        <Badge title="Treat this forecast as a rough guide">✗ did not ({r.best_skill.toFixed(2)})</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {res.failed.length > 0 && (
              <div className="border-t border-line px-5 py-3 text-sm text-ink-2">
                Could not scan: {res.failed.map((f) => `${shortSymbol(f.symbol)} (${f.error})`).join("; ")}
              </div>
            )}
          </div>
        )}
      </Card>
      {res && (
        <Notice className="mt-4">
          “Per unit of risk” is the expected return divided by the expected volatility over the horizon. When the models did not beat “no change” for an
          instrument, its ranking is noise: no instrument here is a recommendation.
        </Notice>
      )}
    </div>
  );
}
