import { useState } from "react";
import { friendlyError } from "../lib/api";
import { num, price } from "../lib/format";
import { useApi } from "../lib/hooks";
import { NOT_DEPLOYED, tiError, tradeIntel, type TiSnapshot } from "../lib/tradeIntel";
import { Sparkline } from "./charts/Sparkline";
import { Badge, Loading, Notice, Row, Segmented, cx } from "./ui";

// The views shared by the Trade intelligence page and the options trial's trade drawer: the market at one moment (a
// snapshot's core and its breadth, sectors and near-the-money chain), and one trade's whole record.

export const rs2 = (x: number | null | undefined) => price(x, "INR", 2);
export const tone = (x: number | null | undefined) => (x == null ? "text-ink-2" : x > 0 ? "text-up" : x < 0 ? "text-down" : "text-ink");
export const signed = (x: number | null | undefined, d = 2) => (x == null ? "—" : `${x > 0 ? "+" : x < 0 ? "−" : ""}${num(Math.abs(x), d)}%`);
export const signTone = (x: number | null | undefined) => (x == null ? "text-ink-3" : x > 0 ? "text-up" : x < 0 ? "text-down" : "text-ink-2");
export const share = (x: number | null | undefined) => (x == null ? "—" : `${num(100 * x, 0)}%`);
export const score = (x: number | null | undefined) => (x == null ? "—" : Math.abs(x) < 0.005 ? "0.00" : `${x > 0 ? "+" : "−"}${num(Math.abs(x), 2)}`);
const pts = (x: number | null | undefined) => (x == null ? "—" : `${x < 0 ? "−" : ""}${num(Math.abs(x), 1)}`);
export const istToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const daysBefore = (d: string, n: number) =>
  new Date(new Date(`${d}T12:00:00+05:30`).getTime() - n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const dayText = (d?: string | null) => (d ? new Date(`${d}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const RESULT_TONE = { WIN: "up", LOSS: "down", BREAKEVEN: "neutral" } as const;

export function ResultBadge({ r }: { r: string | null | undefined }) {
  if (!r) return <span className="text-ink-3">—</span>;
  return <Badge tone={(RESULT_TONE as Record<string, "up" | "down" | "neutral">)[r] ?? "neutral"}>{r.toLowerCase()}</Badge>;
}

/** The market at one moment, as the recorder read it. A part not read is said so, never filled in. */
export function MarketCore({ m, title, why }: { m: TiSnapshot | null | undefined; title: string; why?: string }) {
  if (!m) {
    return (
      <div>
        <h4 className="mb-1 text-[13px] font-semibold text-ink">{title}</h4>
        <p className="text-xs text-ink-3">{why || "Not recorded."}</p>
      </div>
    );
  }
  const n = m.nifty, f = n.future, b = m.breadth, o = m.options, rg = m.regime, se = m.sentiment, nw = m.news;
  const bp = m.parts?.breadth, sp = m.parts?.sectors;
  const mover = (x: { symbol: string; sector?: string; change_pct?: number }) => (
    <div key={x.symbol} className="flex justify-between gap-2">
      <span className="truncate text-ink-2" title={x.sector}>{x.symbol}</span>
      <span className={cx("tabular-nums", signTone(x.change_pct))}>{signed(x.change_pct)}</span>
    </div>
  );
  return (
    <div>
      <h4 className="mb-1 text-[13px] font-semibold text-ink">
        {title}{" "}
        <span className="font-normal text-ink-3">
          · {m.time} IST, {m.weekday}
          {m.kind === "event" ? " (right after it)" : m.kind === "periodic" ? " (the last minute's snapshot: what was known)" : ""}
        </span>
      </h4>
      <Row label="NIFTY futures" hint={f ? `gap ${signed(f.gap_pct)} · from open ${signed(f.from_open_pct)} · vs VWAP ${signed(f.vs_vwap_pct)}` : undefined}>
        {f ? (
          <>
            {num(f.ltp, 2)} <span className={signTone(f.change_pct)}>{signed(f.change_pct)}</span>
          </>
        ) : "not read"}
      </Row>
      <Row label="NIFTY spot · VIX" hint={n.basis != null ? `futures basis ${num(n.basis, 2)}${n.realized?.hv20_pct != null ? ` · HV20 ${num(n.realized.hv20_pct, 1)}%` : ""}` : undefined}>
        {n.spot ? num(n.spot.ltp, 2) : "—"} · {n.vix ? (
          <>
            {num(n.vix.ltp, 2)} <span className={signTone(n.vix.change_pct)}>{signed(n.vix.change_pct)}</span>
          </>
        ) : "not read"}
      </Row>
      <Row label="NIFTY 50 breadth" hint={b ? `A/D ${b.ad_ratio != null ? num(b.ad_ratio, 2) : "—"} · above VWAP ${share(b.above_vwap_pct)} · weighted ${share(b.weighted_breadth)}` : undefined}>
        {b ? `${b.advancing} up · ${b.declining} down (${share(b.pct_up)} up)` : "not read"}
      </Row>
      {(bp || b) && (
        <div className="grid grid-cols-2 gap-3 border-b border-line py-2.5 text-xs">
          <div>
            <div className="mb-0.5 text-ink-3">Top 5</div>
            {bp ? bp.top_gainers.map(mover) : b?.top_gainers.map((s) => <div key={s} className="text-ink-2">{s}</div>)}
          </div>
          <div>
            <div className="mb-0.5 text-ink-3">Bottom 5</div>
            {bp ? bp.top_losers.map(mover) : b?.top_losers.map((s) => <div key={s} className="text-ink-2">{s}</div>)}
          </div>
          {bp && bp.top_contributors.length > 0 && (
            <div className="col-span-2 text-ink-3">
              Points added (published weights):{" "}
              {bp.top_contributors.slice(0, 3).map((x) => `${x.symbol} ${pts(x.contribution_pts)}`).join(", ")}
              {bp.top_negative_contributors.length > 0 && ` · taken: ${bp.top_negative_contributors.slice(0, 3).map((x) => `${x.symbol} ${pts(x.contribution_pts)}`).join(", ")}`}
            </div>
          )}
        </div>
      )}
      {m.sectors && (
        <Row label="Sectors" hint={m.sectors.weakest ? `weakest: ${m.sectors.weakest} ${signed(m.sectors.change_pct[m.sectors.weakest])}` : undefined}>
          <span className="font-normal">
            strongest: {m.sectors.strongest ?? "—"}{" "}
            {m.sectors.strongest && <span className={signTone(m.sectors.change_pct[m.sectors.strongest])}>{signed(m.sectors.change_pct[m.sectors.strongest])}</span>}
          </span>
        </Row>
      )}
      {sp && sp.rows.length > 0 && (
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 border-b border-line py-2 text-xs">
          {[...sp.rows].sort((a, z) => (a.rank ?? 99) - (z.rank ?? 99)).map((r) => (
            <span key={r.sector} className="text-ink-2" title={r.trend ? `trend ${r.trend}${r.rank_change ? ` · rank ${r.rank_change > 0 ? "up" : "down"} ${Math.abs(r.rank_change)}` : ""}` : undefined}>
              {r.sector.replace("NIFTY ", "")} <span className={signTone(r.change_pct)}>{signed(r.change_pct)}</span>
            </span>
          ))}
        </div>
      )}
      <Row label="Regime" hint={rg.trend_strength != null ? `5-minute ADX ${num(rg.trend_strength, 1)}${rg.direction ? ` · ${rg.direction}` : ""}` : undefined}>
        {rg.labels.length ? rg.labels.join(", ") : "not computed yet"}
      </Row>
      <Row label="Option chain" hint={o ? `expiry ${dayText(o.expiry)} · max pain ${o.max_pain ?? "—"} · OI support ${o.support ?? "—"} / resistance ${o.resistance ?? "—"}${o.fut_oi_buildup ? ` · futures ${o.fut_oi_buildup}` : ""}` : undefined}>
        {o
          ? `PCR ${o.pcr_oi != null ? num(o.pcr_oi, 2) : "—"} · ATM IV ${o.atm_iv != null ? num(o.atm_iv, 1) : "—"}${o.iv_rank != null ? ` (rank ${num(o.iv_rank, 0)})` : " (rank: too little IV history)"}${o.skew_iv_pts != null ? ` · skew ${num(o.skew_iv_pts, 1)}` : ""}`
          : "not read"}
      </Row>
      <Row
        label="Sentiment"
        hint={`news ${score(se.news)} · technical ${score(se.technical)} · options ${score(se.options)} · breadth ${score(se.breadth)} · global ${score(se.global)} · sectors ${score(se.sector)} (${se.confidence})`}
      >
        {se.nifty_sentiment ?? "unknown"} {se.overall != null && <span className={signTone(se.overall)}>({score(se.overall)})</span>}
      </Row>
      <Row label="News" hint={nw ? `${nw.news_24h ?? 0} headlines in 24 h${nw.shock ? ` · shock: ${nw.shock}` : ""}` : undefined}>
        {nw ? `${nw.label ?? "unknown"}${nw.score != null ? ` (${score(nw.score)})` : ""}` : "not read"}
      </Row>
      {m.global && Object.keys(m.global).length > 0 && (
        <Row label="Global (last trade)">
          <span className="text-xs font-normal">
            {["S&P 500", "Nasdaq", "Nikkei 225", "Hang Seng", "Brent crude", "USD/INR"].filter((k) => k in (m.global ?? {})).map((k) => (
              <span key={k} className="mr-2">
                {k} <span className={signTone(m.global?.[k])}>{signed(m.global?.[k])}</span>
              </span>
            ))}
          </span>
        </Row>
      )}
      {m.event && <Row label="Event">{m.event}</Row>}
      {m.missing.length > 0 && <p className="pt-2 text-xs text-warn">Not read: {m.missing.join("; ")}</p>}
    </div>
  );
}

type Side = "entry" | "exit";

/** One trade's whole record: its market at the decision and the exit, legs, events, the premium path and the analysis. */
export function TradeIntel({ id, open }: { id: string; open: boolean }) {
  const r = useApi(() => tradeIntel.trade(id).catch((e) => Promise.reject(new Error(tiError(e, friendlyError)))), [id, open]);
  const [side, setSide] = useState<Side>("entry");
  if (r.loading && !r.data) return <Loading />;
  if (!r.data) return r.error === NOT_DEPLOYED ? <Notice>{NOT_DEPLOYED}</Notice> : <p className="text-sm text-ink-3">{r.error}</p>;
  const { trade: t, legs, events, marks, market, learning } = r.data;
  const pnl = marks.flatMap((x) => x.pnl).filter((x): x is number => x != null);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<Side>
          size="sm"
          value={side}
          onChange={setSide}
          options={[
            { value: "entry", label: "Market at entry" },
            { value: "exit", label: "Market at exit", disabled: t.open },
          ]}
        />
        {pnl.length > 1 && (
          <span className="ml-auto flex items-center gap-2 text-xs text-ink-3">
            P&L path ({marks.length} min) <Sparkline values={pnl} width={140} height={28} label="The trade's P&L every look" />
            best {rs2(t.mfe_rs)} · worst {rs2(t.mae_rs)}
          </span>
        )}
      </div>
      {side === "entry" ? (
        <div className="grid gap-x-8 lg:grid-cols-2">
          <MarketCore m={market.decision} title="When it decided" why="No snapshot was recorded before this entry." />
          <MarketCore m={market.entry} title="Right after the entry" why="Not recorded." />
        </div>
      ) : (
        <div className="grid gap-x-8 lg:grid-cols-2">
          <MarketCore m={market.exit_decision} title="When it decided to exit" why="Not recorded." />
          <MarketCore m={market.exit} title="Right after the exit" why="Not recorded." />
        </div>
      )}
      {legs.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs tabular-nums">
            <thead>
              <tr className="border-b border-line text-left text-ink-3">
                <th className="py-1.5 pr-3 font-medium">Leg</th>
                <th className="py-1.5 pr-3 font-medium">Moneyness</th>
                <th className="py-1.5 pr-3 text-right font-medium" title="Upstox's delta and IV at the entry">Δ · IV</th>
                <th className="py-1.5 pr-3 text-right font-medium">In (mid)</th>
                <th className="py-1.5 pr-3 text-right font-medium">Out (mid)</th>
                <th className="py-1.5 pr-3 text-right font-medium" title="Against the mid of the bid and offer">Slippage</th>
                <th className="py-1.5 text-right font-medium">Gross</th>
              </tr>
            </thead>
            <tbody>
              {legs.map((l) => (
                <tr key={l._id} className="border-b border-line">
                  <td className="py-1.5 pr-3 text-ink">{l.direction} {l.strike} {l.option_type}</td>
                  <td className="py-1.5 pr-3">{l.moneyness ?? "—"}</td>
                  <td className="py-1.5 pr-3 text-right">{l.delta_at_entry != null ? num(l.delta_at_entry, 2) : "—"} · {l.iv_at_entry != null ? num(l.iv_at_entry, 1) : "—"}</td>
                  <td className="py-1.5 pr-3 text-right">{num(l.entry_premium, 2)} <span className="text-ink-3">({l.entry_mid != null ? num(l.entry_mid, 2) : "—"})</span></td>
                  <td className="py-1.5 pr-3 text-right">{l.exit_premium != null ? num(l.exit_premium, 2) : "—"} <span className="text-ink-3">({l.exit_mid != null ? num(l.exit_mid, 2) : "—"})</span></td>
                  <td className="py-1.5 pr-3 text-right">{rs2((l.entry_slippage_rs ?? 0) + (l.exit_slippage_rs ?? 0))}</td>
                  <td className={cx("py-1.5 text-right", tone(l.gross))}>{l.gross != null ? rs2(l.gross) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {learning && (
        <div className="rounded-lg border border-line p-3 text-xs">
          <div className="mb-1 font-semibold text-ink">After the trade</div>
          <div className="grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
            <div>
              <span className="text-ink-3">Kept of its best open profit:</span> {learning.profit_captured != null ? share(learning.profit_captured) : "—"}
            </div>
            <div>
              <span className="text-ink-3">Costs (charges + slippage):</span> {rs2(learning.cost_impact_rs)}
              {learning.cost_pct_of_gross != null ? ` (${num(learning.cost_pct_of_gross, 0)}% of gross)` : ""}
            </div>
            <div>
              <span className="text-ink-3">IV change (estimate):</span> {learning.iv_impact_rs != null ? rs2(learning.iv_impact_rs) : "—"}
            </div>
            <div>
              <span className="text-ink-3">Time decay (estimate):</span> {learning.theta_impact_rs != null ? rs2(learning.theta_impact_rs) : "—"}
            </div>
          </div>
          {learning.possible_success_factors.length > 0 && <p className="mt-1.5 text-up">For it: {learning.possible_success_factors.join("; ")}.</p>}
          {learning.possible_failure_factors.length > 0 && <p className="mt-1 text-down">Against it: {learning.possible_failure_factors.join("; ")}.</p>}
          {learning.improvement_opportunities.length > 0 && <p className="mt-1 text-ink-2">To study: {learning.improvement_opportunities.join("; ")}.</p>}
          <p className="mt-1.5 text-ink-3">{cap(learning.note)}. {cap(learning.quality_note)}.</p>
        </div>
      )}
      {events.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-ink-2">Events ({events.length})</summary>
          <ul className="mt-1 space-y-0.5">
            {events.map((e) => (
              <li key={e._id}>
                <span className="tabular-nums text-ink-3">{e.time}</span> <Badge>{e.kind.replace("_", " ")}</Badge> {e.text}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
