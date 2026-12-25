import { ArrowRight, CircleSlash, Info, ShieldAlert, TrendingDown, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { day, modelName, pct, price, signedPct } from "../lib/format";
import type { PredictionReport } from "../lib/types";
import { Badge, ConfidenceBadge, DirectionBadge, Meter, RiskBadge, cx } from "./ui";

// The prediction report the Recommendation Agent's rules produce: verdict, numbers, ranges, reasons and the models'
// own track in their backtests. Nothing here is computed by the AI.

export function SignalBox({ signal }: { signal: string }) {
  const s = signal.toLowerCase();
  const kind = s.startsWith("no signal") ? "none" : s.startsWith("bullish") ? "up" : s.startsWith("bearish") ? "down" : "wait";
  const Icon = kind === "up" ? TrendingUp : kind === "down" ? TrendingDown : kind === "none" ? CircleSlash : Info;
  return (
    <div
      className={cx(
        "flex items-start gap-3 rounded-lg px-4 py-3",
        kind === "up" ? "bg-up-soft" : kind === "down" ? "bg-down-soft" : "bg-surface-2",
      )}
    >
      <Icon className={cx("mt-0.5 size-4 shrink-0", kind === "up" ? "text-up" : kind === "down" ? "text-down" : "text-ink-2")} aria-hidden />
      <div>
        <div className="text-xs font-medium uppercase tracking-wide text-ink-2">Paper signal</div>
        <div className="text-sm font-semibold text-ink">{signal}</div>
      </div>
    </div>
  );
}

/** The two 10–90% ranges (models', and the instrument's own volatility) on one scale, with today's price, the
 *  predicted close, support and resistance. */
export function RangeCompare({ r }: { r: PredictionReport }) {
  const vals = [...r.range_models, ...r.range_volatility, r.last_close, r.predicted_close];
  if (r.support) vals.push(r.support);
  if (r.resistance) vals.push(r.resistance);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const pad = (hi - lo) * 0.06 || 1;
  const P = (v: number) => `${(100 * (v - (lo - pad))) / (hi - lo + 2 * pad)}%`;
  const W = (a: number, b: number) => `${(100 * (b - a)) / (hi - lo + 2 * pad)}%`;
  const bands = [
    { label: "Models' range", a: r.range_models[0], b: r.range_models[1], color: "var(--series-2)" },
    { label: "Own volatility", a: r.range_volatility[0], b: r.range_volatility[1], color: "var(--ink-3)" },
  ];
  return (
    <div className="text-xs">
      {bands.map((b) => (
        <div key={b.label} className="grid grid-cols-[104px_1fr] items-center gap-3 py-1.5">
          <span className="text-ink-2">{b.label}</span>
          <div className="relative h-7">
            <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
            {r.support !== null && <span className="absolute inset-y-1 w-px bg-axis" style={{ left: P(r.support) }} title={`Support ${price(r.support, r.currency)}`} />}
            {r.resistance !== null && <span className="absolute inset-y-1 w-px bg-axis" style={{ left: P(r.resistance) }} title={`Resistance ${price(r.resistance, r.currency)}`} />}
            <span className="absolute top-1/2 h-3 -translate-y-1/2 rounded" style={{ left: P(b.a), width: W(b.a, b.b), background: b.color, opacity: 0.35 }} />
            <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-[var(--series-1)]" style={{ left: P(r.last_close) }} title={`Now ${price(r.last_close, r.currency)}`} />
            <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-surface bg-[var(--series-2)]" style={{ left: P(r.predicted_close) }} title={`Predicted ${price(r.predicted_close, r.currency)}`} />
          </div>
        </div>
      ))}
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 pl-[116px] text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-[var(--series-1)]" /> Now {price(r.last_close, r.currency)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rotate-45 bg-[var(--series-2)]" /> Predicted {price(r.predicted_close, r.currency)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-px bg-axis" /> Support / resistance
        </span>
      </div>
    </div>
  );
}

const SIGNAL_NAMES: Record<string, string> = { technical: "Technical", news: "News", price_models: "Price models", direction_models: "Direction models" };

export function PredictionCard({ r, compact = false }: { r: PredictionReport; compact?: boolean }) {
  const priceBeats = (r.models.price.best_skill_vs_random_walk ?? -1) > 0.02;
  const dirBeats = (r.models.direction?.edge ?? -1) > 0.02;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <DirectionBadge direction={r.direction} />
        <ConfidenceBadge confidence={r.confidence} />
        <RiskBadge level={r.risk?.risk_level} />
        <span className="text-xs text-ink-2">
          {r.horizon_days === 1 ? "Next trading day" : `Next ${r.horizon_days} trading days`} · to {day(r.target_date)}
        </span>
      </div>

      <SignalBox signal={r.signal} />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <div className="text-[13px] text-ink-2">Now{r.unit ? ` (${r.unit})` : ""}</div>
          <div className="mt-0.5 text-lg font-semibold">{price(r.last_close, r.currency)}</div>
          <div className="text-xs text-ink-3">close of {day(r.as_of, false)}</div>
        </div>
        <div>
          <div className="text-[13px] text-ink-2">Predicted close{r.unit ? ` (${r.unit})` : ""}</div>
          <div className="mt-0.5 text-lg font-semibold">{price(r.predicted_close, r.currency)}</div>
          <div className={cx("num text-xs font-medium", r.expected_return > 0 ? "text-up" : r.expected_return < 0 ? "text-down" : "text-ink-2")}>
            {r.expected_return > 0 ? "▲" : r.expected_return < 0 ? "▼" : "–"} {signedPct(100 * r.expected_return)}
          </div>
        </div>
        <div className="col-span-2">
          <div className="flex items-baseline justify-between text-[13px] text-ink-2">
            <span>Chance of a higher close</span>
            <span className="num text-lg font-semibold text-ink">{pct(r.prob_up, 0)}</span>
          </div>
          <div className="mt-2">
            <Meter value={r.prob_up} label="Chance of a higher close" />
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-ink-3">
            <span>0%</span>
            <span>50% = coin toss</span>
            <span>100%</span>
          </div>
        </div>
      </div>

      <div>
        <div className="mb-1 text-[13px] font-medium text-ink">Expected range (10–90%)</div>
        <RangeCompare r={r} />
        {!compact && (
          <p className="mt-2 text-xs text-ink-3">
            In backtests the models' ranges held the real close {r.models.price.band_coverage_in_backtest !== null ? pct(r.models.price.band_coverage_in_backtest, 0) : "—"} of the time (80% would be
            right), so the range from the instrument's own volatility is shown next to it.
          </p>
        )}
      </div>

      <div className={cx("grid gap-5", !compact && "lg:grid-cols-2")}>
        <div>
          <div className="mb-2 text-[13px] font-medium text-ink">Why this confidence</div>
          <ul className="space-y-1.5 text-sm text-ink">
            {r.why.map((w, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-ink-3" />
                <span>{w[0].toUpperCase() + w.slice(1)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-ink-2" aria-hidden />
            <span>
              <span className="text-ink-2">Proven wrong by: </span>
              <span className="font-medium">{r.invalidation}</span>
            </span>
          </div>
        </div>
        <div>
          <div className="mb-2 text-[13px] font-medium text-ink">Signals</div>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(r.signals).map(([k, v]) => {
              const unproven = (k === "price_models" && !priceBeats) || (k === "direction_models" && !dirBeats);
              return (
                <div key={k} className="rounded-lg border border-line px-3 py-2" title={unproven ? "Shown, but not counted: this model did not beat its baseline in the backtest" : undefined}>
                  <div className="text-xs text-ink-2">{SIGNAL_NAMES[k] || k}</div>
                  <div className={cx("text-sm font-semibold", v === 1 ? "text-up" : v === -1 ? "text-down" : "text-ink-2")}>
                    {v === null ? "Not available" : v === 1 ? "▲ Bullish" : v === -1 ? "▼ Bearish" : "– Neutral"}
                  </div>
                  {unproven && v !== null && <div className="text-[11px] text-ink-3">not counted (unproven)</div>}
                </div>
              );
            })}
          </div>
          {r.news?.label && (
            <p className="mt-2 text-xs text-ink-2">
              News: {r.news.label} ({r.news.texts ?? 0} headlines, {r.news.scored_by?.split(" ")[0] || "scored"}). Technical: {r.technical?.trend || "—"}.
            </p>
          )}
        </div>
      </div>

      {!compact && (
        <div className="grid gap-5 lg:grid-cols-2">
          <ModelTable
            title="Price models (Kronos, Chronos-2)"
            note={`Skill = 1 − error ÷ error of “no change” in the backtest. Above 0 beats it.${r.models.price.weight_basis ? ` Weights: ${r.models.price.weight_basis}.` : ""}`}
            head={["Model", "Likely close", "Skill", "Weight"]}
            rows={r.models.price.per_model.map((m) => [
              modelName(m.model) + (m.status !== "ok" ? ` (${m.status})` : ""),
              price(m.likely, r.currency),
              <SkillCell key="s" value={m.skill} />,
              r.models.price.weights?.[m.model] !== undefined ? pct(r.models.price.weights[m.model], 0) : "—",
            ])}
          />
          {r.models.direction ? (
            <ModelTable
              title="Direction models (LightGBM, XGBoost)"
              note="Trained on this instrument's own history; edge = accuracy above always guessing the more common move."
              head={["Model", "Chance up", "Accuracy", "Edge"]}
              rows={r.models.direction.per_model.map((m) => [
                modelName(m.model),
                pct(m.prob_up, 0),
                m.accuracy != null ? pct(m.accuracy, 0) : "—",
                <SkillCell key="e" value={m.edge ?? undefined} pctPoints />,
              ])}
            />
          ) : (
            <div className="rounded-lg border border-line p-4 text-sm text-ink-2">The direction models did not answer for this request.</div>
          )}
        </div>
      )}

      {compact && (
        <Link to={`/instrument/${encodeURIComponent(r.symbol)}`} className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
          Open the full analysis of {r.name} <ArrowRight className="size-3.5" />
        </Link>
      )}

      <p className="text-xs text-ink-3">{r.disclaimer}</p>
    </div>
  );
}

function SkillCell({ value, pctPoints }: { value?: number | null; pctPoints?: boolean }) {
  if (value === undefined || value === null) return <span className="text-ink-3">—</span>;
  const good = value > 0.02;
  const text = pctPoints ? `${value > 0 ? "+" : ""}${(100 * value).toFixed(1)} pts` : `${value > 0 ? "+" : ""}${value.toFixed(2)}`;
  return (
    <Badge tone={good ? "up" : value < 0 ? "down" : "neutral"} title={good ? "Beat its baseline" : "Did not beat its baseline"}>
      {good ? "✓" : "✗"} {text}
    </Badge>
  );
}

function ModelTable({ title, note, head, rows }: { title: string; note: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <div>
      <div className="mb-2 text-[13px] font-medium text-ink">{title}</div>
      <div className="table-wrap rounded-lg border border-line">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-surface-2 text-xs text-ink-2">
            <tr>
              {head.map((h, i) => (
                <th key={h} className={cx("px-3 py-2 font-medium", i > 0 && "text-right")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="num">
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-line">
                {r.map((c, j) => (
                  <td key={j} className={cx("px-3 py-2", j > 0 ? "text-right" : "font-medium")}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-xs text-ink-3">{note}</p>
    </div>
  );
}
