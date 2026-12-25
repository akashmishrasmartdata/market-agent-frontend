import { ExternalLink, Gauge, Newspaper, RotateCw, Zap } from "lucide-react";
import { api } from "../lib/api";
import { ago, day, titleCase } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import type { FundamentalHealth, HealthPart, NewsSentimentView, SentimentHeadline } from "../lib/types";
import { Badge, Button, ErrorNote, Loading, Meter, Notice, cx } from "./ui";

// Fundamental health and news sentiment for one instrument: scores computed by rules on the backend, shown with the
// numbers behind them.

const scoreTone = (s: number): "up" | "accent" | "warn" | "down" => (s >= 60 ? "up" : s >= 40 ? "accent" : s >= 25 ? "warn" : "down");
const gradeTone = (g: string | null): "up" | "accent" | "warn" | "down" | "neutral" =>
  g === "A" || g === "B" ? "up" : g === "C" ? "accent" : g === "D" ? "warn" : g === "E" ? "down" : "neutral";

function PartRow({ p }: { p: HealthPart }) {
  const scored = p.status === "ok" && p.score !== null;
  return (
    <li className="py-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium text-ink">
          {p.label} <span className="font-normal text-ink-3">· weight {p.weight}%</span>
        </span>
        <span className="num text-sm font-semibold text-ink">
          {scored ? Math.round(p.score!) : p.status === "not_applicable" ? "Not applicable" : "Not enough data"}
        </span>
      </div>
      {scored && (
        <div className="mt-1.5">
          <Meter value={p.score! / 100} tone={scoreTone(p.score!)} label={`${p.label}: ${Math.round(p.score!)} out of 100`} />
        </div>
      )}
      <p className={cx("mt-1.5 text-[13px]", scored ? "text-ink-2" : "text-ink-3")}>{p.sentence}</p>
    </li>
  );
}

/** The fundamental health score of a company: grade, five parts with their numbers and one sentence each. */
export function FundamentalHealthCard({ symbol }: { symbol: string }) {
  const h = useApi(() => api.fundamentalHealth(symbol), [symbol]);
  if (h.error) return <ErrorNote message={h.error} onRetry={h.reload} className="mb-5" />;
  if (!h.data) return <Loading label="Scoring the company’s figures…" />;
  const d: FundamentalHealth = h.data;
  if (d.status === "not_applicable") return null; // the tab says so itself
  if (d.status === "unavailable")
    return (
      <Notice tone="warn" className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>Fundamental health could not be scored: {d.reason}</span>
          <Button size="sm" icon={<RotateCw className="size-3.5" />} onClick={h.reload}>
            Try again
          </Button>
        </div>
      </Notice>
    );
  const age =
    d.latest_quarter && d.data_age_days !== null && d.data_age_days !== undefined
      ? `Latest quarter ended ${day(d.latest_quarter)} (${d.data_age_days} days ago)`
      : "Quarter date not given";
  return (
    <div className="mb-6 grid gap-6 rounded-lg border border-line p-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <div>
        <div className="flex items-center gap-2 text-[13px] text-ink-2">
          <Gauge className="size-4" aria-hidden /> Fundamental health
        </div>
        {d.score !== null ? (
          <>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="num text-4xl font-semibold text-ink">{Math.round(d.score)}</span>
              <span className="text-sm text-ink-2">/ 100</span>
              <Badge tone={gradeTone(d.grade)} className="ml-1">
                Grade {d.grade} · {d.grade_label}
              </Badge>
            </div>
            <div className="mt-3">
              <Meter value={d.score / 100} tone={scoreTone(d.score)} label={`Fundamental health ${Math.round(d.score)} out of 100`} />
            </div>
          </>
        ) : (
          <div className="mt-2 text-lg font-semibold text-ink">Not enough data</div>
        )}
        <p className="mt-3 text-[13px] text-ink-2">{d.summary || d.reason}</p>
        <p className="mt-3 text-xs text-ink-3">
          Scored on {d.parts_scored ?? 0} of {d.parts_applicable ?? d.parts_total ?? 5} parts. {age}. Read {ago(d.fetched_at)} from Yahoo Finance; ratios are compared with
          the whole market, not the company’s sector.
        </p>
      </div>
      <ul className="divide-y divide-line">
        {d.parts.map((p) => (
          <PartRow key={p.key} p={p} />
        ))}
      </ul>
    </div>
  );
}

function signedScore(s: number | null): string {
  if (s === null || s === undefined) return "—";
  return `${s > 0 ? "+" : s < 0 ? "−" : ""}${Math.abs(s).toFixed(2)}`;
}

function HeadlineItem({ h }: { h: SentimentHeadline }) {
  const tone = h.score === null ? "neutral" : h.score > 0.15 ? "up" : h.score < -0.15 ? "down" : "neutral";
  return (
    <li className="flex items-start justify-between gap-4 py-2">
      <div className="min-w-0">
        {h.link ? (
          <a href={h.link} target="_blank" rel="noopener noreferrer" className="text-sm text-ink hover:text-accent">
            {h.title} <ExternalLink className="inline size-3 text-ink-3" aria-hidden />
          </a>
        ) : (
          <span className="text-sm text-ink">{h.title}</span>
        )}
        <div className="mt-0.5 text-xs text-ink-3">
          {h.source || "News"} · {h.published ? ago(h.published) : "time not given"}
        </div>
      </div>
      <Badge tone={tone} title="FinBERT score, −1 (negative) to +1 (positive)">
        {h.score === null ? "not scored" : `${tone === "up" ? "▲" : tone === "down" ? "▼" : "–"} ${signedScore(h.score)}`}
      </Badge>
    </li>
  );
}

/** News sentiment (FinBERT on recent headlines), how busy the news is, and the news-shock flag. */
export function NewsSentimentCard({ symbol }: { symbol?: string }) {
  const n = useApi(() => api.newsSentiment(symbol), [symbol]);
  useEvery(n.refresh, 10 * 60_000);
  if (n.error) return <ErrorNote message={n.error} onRetry={n.reload} className="mb-5" />;
  if (!n.data) return <Loading label="Reading and scoring the latest headlines…" />;
  const d: NewsSentimentView = n.data;
  const s = d.score;
  const labelText = d.label === "unknown" ? "Unknown" : d.label === "no_news" ? "No news" : titleCase(d.label);
  const shockTone = d.shock.cluster === "negative" ? "down" : d.shock.cluster === "positive" ? "up" : "warn";
  return (
    <div className="mb-6 rounded-lg border border-line p-4">
      {d.shock.active && (
        <Notice tone={shockTone} icon={<Zap className={cx("size-4", shockTone === "down" ? "text-down" : shockTone === "up" ? "text-up" : "text-warn")} />} className="mb-4">
          <span className="font-medium">News shock. </span>
          {d.shock.reason}
        </Notice>
      )}
      {d.model_ok === false && d.note && (
        <Notice tone="warn" className="mb-4">
          {d.note}
        </Notice>
      )}
      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div>
          <div className="flex items-center gap-2 text-[13px] text-ink-2">
            <Newspaper className="size-4" aria-hidden /> News sentiment, last 7 days
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-ink">{labelText}</span>
            <span className="num text-sm text-ink-2">{signedScore(s)}</span>
          </div>
          <div className="relative mt-3 h-2 rounded-full bg-surface-2" role="meter" aria-valuemin={-1} aria-valuemax={1} aria-valuenow={s ?? 0} aria-label="News sentiment, −1 to +1">
            <span className="absolute inset-y-[-3px] left-1/2 w-px bg-axis" />
            {s !== null && (
              <span
                className={cx("absolute inset-y-0 rounded-full", s >= 0 ? "bg-[var(--status-good)]" : "bg-[var(--status-critical)]")}
                style={s >= 0 ? { left: "50%", width: `${50 * s}%` } : { right: "50%", width: `${-50 * s}%` }}
              />
            )}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-ink-3">
            <span>−1 negative</span>
            <span>+1 positive</span>
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            {(
              [
                ["Last hour", d.counts.last_1h],
                ["24 hours", d.counts.last_24h],
                ["7 days", d.counts.last_7d],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="rounded-md bg-surface-2 px-2 py-1.5">
                <dt className="text-[11px] text-ink-3">{k}</dt>
                <dd className="num text-sm font-semibold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-ink-3">
            {d.shock.active ? "" : `${d.shock.reason} `}
            {d.scored_by ? `Scored by ${d.scored_by}, newer headlines count more. ` : ""}
            Updated {ago(d.fetched_at)}.
          </p>
        </div>
        <div className="min-w-0">
          <div className="mb-1 text-[13px] font-medium text-ink">{d.top.length ? "Strongest headlines" : "Latest headlines"}</div>
          {(d.top.length ? d.top : d.headlines.slice(0, 5)).length ? (
            <ul className="divide-y divide-line">
              {(d.top.length ? d.top : d.headlines.slice(0, 5)).map((h, i) => (
                <HeadlineItem key={`${h.title}-${i}`} h={h} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-2">{d.note || "No headlines in the last 7 days."}</p>
          )}
        </div>
      </div>
    </div>
  );
}
