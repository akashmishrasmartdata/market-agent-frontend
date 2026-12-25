// The single strategy (ATPS, the AI Adaptive Trend Pullback Strategy): its trade quality score as the trader computed it,
// and the strategy card shown where the strategies would otherwise be picked (a single-strategy server trades only the
// strategies switched on on the Strategies page, ATPS or others, within ATPS's risk limits).
import { Check, Lock, ShieldAlert, X } from "lucide-react";
import { Link } from "react-router-dom";
import { useApi } from "../lib/hooks";
import { researchApi } from "../lib/research";
import type { AtpsInfo, AtpsQuality } from "../lib/types";
import { Badge, Notice, cx } from "./ui";

const BAND: Record<string, { label: string; tone: "up" | "accent" | "warn" | "down" }> = {
  "high priority": { label: "High priority", tone: "up" },
  eligible: { label: "Eligible", tone: "accent" },
  watchlist: { label: "Watchlist only", tone: "warn" },
  reject: { label: "Rejected", tone: "down" },
};

export const bandOf = (b: string) => BAND[b] || { label: b, tone: "accent" as const };

/** "Quality 92" next to a decision: the score and its band (90+ first, 80+ traded, 70–79 watchlist only, under 70 rejected). */
export function QualityChip({ q }: { q: AtpsQuality }) {
  const b = bandOf(q.band);
  return (
    <Badge tone={q.failed.length ? "down" : b.tone} title={q.failed.length ? `A mandatory condition failed: ${q.failed[0]}` : `${b.label}: needs ${q.min_score} to trade`}>
      Quality {q.score}
    </Badge>
  );
}

/** The score's parts (points out of their share of 100) and every mandatory condition that failed. */
export function QualityScore({ q }: { q: AtpsQuality }) {
  const b = bandOf(q.band);
  return (
    <div className="space-y-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-ink">
          Trade quality <span className="num">{q.score}</span>
          <span className="text-ink-3">/100</span>
        </span>
        <Badge tone={b.tone}>{b.label}</Badge>
        <span className="text-ink-3">
          needs {q.min_score} to trade · reward to risk 1:{q.rr.toFixed(2)}
          {!q.ai_checked && " · AI not checked (scaled to 100)"}
        </span>
      </div>
      <div className="grid max-w-2xl gap-1.5">
        {q.parts.map((p) => (
          <div key={p.key} className="grid grid-cols-[150px_1fr_64px] items-center gap-3" title={p.why}>
            <span className="flex items-center gap-1 text-ink-2">
              {p.ok ? <Check className="size-3 text-up" aria-label="holds" /> : <X className="size-3 text-down" aria-label="fails" />}
              {p.label}
            </span>
            <span className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <span className={cx("block h-full rounded-full", p.ok ? "bg-accent" : "bg-down")} style={{ width: `${Math.max(2, (p.points / p.max) * 100)}%` }} />
            </span>
            <span className="num text-right text-ink-2">
              {p.points.toFixed(1)}/{p.max}
            </span>
          </div>
        ))}
      </div>
      {!!q.failed.length && (
        <div>
          <div className="font-medium text-down">Mandatory conditions that failed (no trade, whatever the score):</div>
          <ul className="ml-4 list-disc text-ink-2">
            {q.failed.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Where the strategies would be picked: ATPS (on or off, as switched on the Strategies page), its charts and the
 *  limits every trader on this server is held to. */
export function AtpsCard({ info, compact = false }: { info: AtpsInfo; compact?: boolean }) {
  const tf = info.timeframes;
  const of = (k: "stocks" | "index") => info.strategies.find((x) => x.id === info.id[k === "stocks" ? 0 : 1]);
  // where the owner chose it trades (Strategies page)
  const where = (k: "stocks" | "index") => {
    const m = of(k)?.markets;
    if (!m) return null;
    if (k === "index") return m.index === "all" ? "All indices" : m.index.join(", ");
    return m.stocks === "all" ? "All Nifty 500 stocks" : m.stocks.join(", ");
  };
  return (
    <div className="rounded-lg border border-accent bg-accent-soft p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Lock className="size-4 text-accent" aria-hidden />
        <span className="font-semibold text-ink">{info.name}</span>
        <Badge tone="accent">v{info.version}</Badge>
        <span className="text-xs text-ink-2">
          It trades only while switched on (Strategies page), on paper. The limits below hold for every strategy you switch on.
        </span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {(["stocks", "index"] as const).map((k) => (
          <div key={k} className="rounded-md border border-line bg-surface px-3 py-2">
            <div className="flex items-center gap-2 font-medium text-ink">
              {k === "stocks" ? "Stocks" : "NIFTY / BANKNIFTY"}
              {of(k) && <Badge tone={of(k)?.trading ? "up" : "neutral"}>{of(k)?.trading ? "On" : "Off"}</Badge>}
            </div>
            <div className="text-xs text-ink-3">{where(k) || tf[k].watchlist}</div>
            <div className="mt-1 text-xs text-ink-2">
              Trend <span className="num">{tf[k].trend}</span> · confirmation <span className="num">{tf[k].confirm}</span> · entry <span className="num">{tf[k].entry}</span> · held {tf[k].hold} at most
            </div>
          </div>
        ))}
      </div>
      {!compact && (
        <>
          <div className="mt-3 text-xs text-ink-2">
            <span className="font-medium text-ink">How a trade is made: </span>
            {info.flow.join(" → ")}.
          </div>
          <div className="mt-2 text-xs text-ink-2">
            <span className="font-medium text-ink">Quality score: </span>
            {info.weights.map((w) => `${w.label.toLowerCase()} ${w.max}`).join(", ")}. 90+ high priority, 80–89 traded, 70–79 watchlist only, under 70 rejected; a
            failed mandatory condition rejects whatever the score.
          </div>
        </>
      )}
      <ul className="mt-3 grid gap-x-6 gap-y-0.5 text-xs text-ink-2 sm:grid-cols-2">
        {info.locks.map((l) => (
          <li key={l.setting} className="flex items-start gap-1.5">
            <Lock className="mt-0.5 size-3 shrink-0 text-ink-3" aria-hidden />
            {l.rule}
          </li>
        ))}
      </ul>
      <div className="mt-3 text-xs">
        <Link to="/strategies" className="text-accent hover:underline">
          Switch strategies on or off, see their rules and backtests
        </Link>
      </div>
    </div>
  );
}

/** On the auto trader: what trades (the strategies switched on on the Strategies page), or that nothing does because
 *  none is on (asked once; nothing on a server that is not single-strategy or has no strategy research). */
export function ResearchGateNotice({ className }: { className?: string }) {
  const r = useApi(() => researchApi.state(), []);
  const on = r.data?.autonomous?.switched_on;
  if (!on) return null;
  if (!on.length)
    return (
      <Notice tone="warn" icon={<ShieldAlert className="size-4" />} className={className}>
        No strategy is switched on, so the traders open no new trades (replays still work). Switch on the ones to trade, one or several, on the{" "}
        <Link to="/strategies" className="font-medium underline">
          Strategies page
        </Link>
        .
      </Notice>
    );
  return (
    <Notice tone="accent" icon={<Lock className="size-4" />} className={className}>
      Trading only the strategies switched on: <span className="font-medium text-ink">{on.map((x) => x.name).join(", ")}</span>, on paper.{" "}
      <Link to="/strategies" className="font-medium underline">
        Change on the Strategies page
      </Link>
    </Notice>
  );
}
