import { CheckCircle2, CircleDashed, Layers3, ShieldCheck, XCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useFeedback } from "../components/feedback";
import { Badge, Button, Card, CardHeader, ErrorNote, Field, Loading, Notice, PageHeader, Stat, Switch, cx, inputClass } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { num, pct, signed } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import { APPROVE_PHRASE, NIFTY_OPTIONS_ID, niftyOptions, type Layer4, type LiveLayers, type Overview, type Part, type Stats } from "../lib/niftyOptions";

// NIFTY Options 5-Layer: one strategy for NIFTY options. What each layer sees now, its switch and what it may do, its
// record on the option premiums (never the index's points) and the owner's approval once that record passed every gate.

type Tone = "neutral" | "accent" | "up" | "down" | "warn";
const VERDICT_TONE: Record<string, Tone> = {
  BULLISH: "up", BEARISH: "down", SIDEWAYS: "neutral", CHOPPY: "warn",
  "POTENTIAL BUY": "up", "POTENTIAL SELL": "down", "NO TRADE": "neutral",
  "ENTRY READY": "up", WAIT: "neutral", REJECT: "warn",
  "ELIGIBLE OPTION CONTRACT": "up", "TRADE APPROVED": "up", "CHECKED AT THE TRADE": "accent",
};
const MODE_TEXT: Record<string, string> = {
  paper: "Paper-trades on its own (approved version)",
  shadow: "Shadow only: every signal checked, the would-be trade recorded, nothing placed",
  off: "Off: it reads nothing",
};
const SIDE: Record<string, string> = { long: "Buy (CE)", short: "Sell (PE)" };
const time = (s?: number | null) => (s ? new Date(s * 1000).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—");
const dayTime = (s?: number | null) =>
  s ? new Date(s * 1000).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—";

function Verdict({ v }: { v?: string }) {
  return <Badge tone={VERDICT_TONE[v || ""] || "neutral"}>{v || "—"}</Badge>;
}

function Check({ p }: { p: Part }) {
  return (
    <li className="flex items-start gap-2 text-[13px] leading-5">
      {p.ok === true ? (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-up" aria-label="met" />
      ) : p.ok === false ? (
        <XCircle className="mt-0.5 size-4 shrink-0 text-ink-3" aria-label="not met" />
      ) : (
        <CircleDashed className="mt-0.5 size-4 shrink-0 text-warn" aria-label="unknown" />
      )}
      <span className={cx(p.ok ? "text-ink" : "text-ink-2")}>{p.check}</span>
    </li>
  );
}

function LayerRow({ n, title, chart, verdict, children }: { n: number; title: string; chart?: string; verdict?: string; children?: ReactNode }) {
  return (
    <div className="grid gap-3 border-t border-line py-4 first:border-t-0 first:pt-0 md:grid-cols-[220px_1fr]">
      <div>
        <div className="text-[12px] font-medium uppercase tracking-wide text-ink-3">Layer {n}{chart ? ` · ${chart} chart` : ""}</div>
        <div className="mt-0.5 text-[14px] font-semibold text-ink">{title}</div>
        <div className="mt-2">
          <Verdict v={verdict} />
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function Contracts({ l4 }: { l4: Layer4 }) {
  if (!l4.considered?.length) return <p className="text-[13px] text-ink-2">{l4.why || "No contract in the chain."}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-[13px] tabular-nums">
        <thead>
          <tr className="text-left text-ink-3">
            <th className="py-1 pr-3 font-medium">Contract</th>
            <th className="py-1 pr-3 text-right font-medium">Premium</th>
            <th className="py-1 pr-3 text-right font-medium">Delta</th>
            <th className="py-1 pr-3 text-right font-medium">IV</th>
            <th className="py-1 pr-3 text-right font-medium">Theta</th>
            <th className="py-1 pr-3 text-right font-medium">Spread</th>
            <th className="py-1 pr-3 text-right font-medium">OI (lots)</th>
            <th className="py-1 font-medium">Verdict</th>
          </tr>
        </thead>
        <tbody>
          {l4.considered.map((c) => (
            <tr key={`${c.symbol}`} className="border-t border-line align-top">
              <td className="py-1.5 pr-3">
                {c.symbol} <span className="text-ink-3">({c.moneyness})</span>
              </td>
              <td className="py-1.5 pr-3 text-right">{c.premium != null ? `₹${num(c.premium, 2)}` : "—"}</td>
              <td className="py-1.5 pr-3 text-right">{num(c.delta, 2)}</td>
              <td className="py-1.5 pr-3 text-right">{c.iv != null ? num(c.iv, 1) : "—"}</td>
              <td className="py-1.5 pr-3 text-right">{c.theta != null ? num(c.theta, 2) : "—"}</td>
              <td className="py-1.5 pr-3 text-right">{c.spread_pct != null ? `${num(c.spread_pct, 2)}%` : "—"}</td>
              <td className="py-1.5 pr-3 text-right">{c.oi_lots != null ? c.oi_lots.toLocaleString("en-IN") : "—"}</td>
              <td className="py-1.5">{c.ok ? (l4.chosen === c.symbol ? <Badge tone="up">chosen</Badge> : <Badge>eligible</Badge>) : <span className="text-ink-2">{c.why.join("; ")}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FiveLayers({ live }: { live: LiveLayers }) {
  if (!live.available) return <Notice tone="warn">{live.why}</Notice>;
  const l1 = live.layer1!, l2 = live.layer2!, l3 = live.layer3!, l4 = live.layer4 || {}, l5 = live.layer5;
  const sides = Object.keys(l2.setups || {});
  return (
    <div>
      <p className="mb-4 text-[13px] text-ink-2">
        {live.future} · last finished minute {time(live.bar_time)} IST{live.age_s != null && live.age_s > 180 ? ` (${Math.round(live.age_s / 60)} minutes ago: the market is closed or the data stopped)` : ""} · refreshed every 30 seconds
      </p>
      <LayerRow n={1} title="Market direction" chart={l1.chart} verdict={l1.verdict}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-1 text-[12px] font-medium text-ink-3">For BULLISH</div>
            <ul className="space-y-1">{l1.bullish.map((p) => <Check key={p.check} p={p} />)}</ul>
          </div>
          <div>
            <div className="mb-1 text-[12px] font-medium text-ink-3">For BEARISH</div>
            <ul className="space-y-1">{l1.bearish.map((p) => <Check key={p.check} p={p} />)}</ul>
          </div>
        </div>
        {l1.verdict === "SIDEWAYS" && (
          <p className="mt-2 text-[13px] text-ink-2">{l1.range_trades ? "The 15m regime reads sideways: only liquidity sweep reversals are looked for." : "No direction: no setup is looked for."}</p>
        )}
      </LayerRow>
      <LayerRow n={2} title="Opportunity" chart={l2.chart} verdict={l2.verdict}>
        {sides.length === 0 && <p className="text-[13px] text-ink-2">{l2.why}</p>}
        {sides.map((side) => (
          <div key={side} className="mb-3 last:mb-0">
            <div className="mb-1 text-[12px] font-medium text-ink-3">{SIDE[side]}</div>
            <div className="grid gap-4 lg:grid-cols-3">
              {Object.entries(l2.setups[side]).map(([k, s]) => (
                <div key={k} className={cx("rounded-lg border p-3", s.ok ? "border-up/40 bg-up/5" : "border-line")}>
                  <div className="mb-1.5 text-[13px] font-medium text-ink">{s.name}</div>
                  <ul className="space-y-1">{s.parts.map((p) => <Check key={p.check} p={p} />)}</ul>
                </div>
              ))}
            </div>
          </div>
        ))}
      </LayerRow>
      <LayerRow n={3} title="Entry timing" chart={l3.chart} verdict={l3.verdict}>
        {l3.parts.length ? <ul className="space-y-1">{l3.parts.map((p) => <Check key={p.check} p={p} />)}</ul> : <p className="text-[13px] text-ink-2">{l3.why}</p>}
        {l3.parts.length > 0 && l3.why && <p className="mt-2 text-[13px] text-ink-2">{l3.why}</p>}
      </LayerRow>
      <LayerRow n={4} title="Option contract" verdict={l2.side ? l4[l2.side]?.verdict : "NO TRADE"}>
        {Object.entries(l4).map(([side, x]) => (
          <div key={side} className="mb-3 last:mb-0">
            <div className="mb-1 text-[12px] font-medium text-ink-3">
              {SIDE[side]} · <Verdict v={x.verdict} />
            </div>
            <Contracts l4={x} />
          </div>
        ))}
        {!l2.side && <p className="mt-2 text-[13px] text-ink-2">Shown for reference: no setup yet, so no contract would be bought.</p>}
      </LayerRow>
      <LayerRow n={5} title="AI and risk validation" verdict={l5?.verdict}>
        <p className="text-[13px] text-ink-2">{l5?.why}</p>
        <p className="mt-1 text-[13px] text-ink-2">The AI's target, stop and false-breakout chances are recorded only; they are used after this strategy is validated.</p>
      </LayerRow>
    </div>
  );
}

function StatsRow({ s, label }: { s: Stats; label: string }) {
  return (
    <tr className="border-t border-line">
      <td className="py-1.5 pr-3">{label}</td>
      <td className="py-1.5 pr-3 text-right">{s.trades}</td>
      <td className="py-1.5 pr-3 text-right">{s.sessions ?? "—"}</td>
      <td className={cx("py-1.5 pr-3 text-right", (s.avg_net_r ?? 0) > 0 ? "text-up" : (s.avg_net_r ?? 0) < 0 ? "text-down" : "")}>{s.trades ? signed(s.avg_net_r, 2) + "R" : "—"}</td>
      <td className="py-1.5 pr-3 text-right">{s.trades ? pct(s.win_rate, 0) : "—"}</td>
      <td className="py-1.5 pr-3 text-right">{s.profit_factor != null ? num(s.profit_factor, 2) : "—"}</td>
      <td className="py-1.5 pr-3 text-right">{s.max_drawdown_r != null ? `${num(s.max_drawdown_r, 1)}R` : "—"}</td>
      <td className="py-1.5 text-right">{s.p_avg_gt0 != null ? num(s.p_avg_gt0, 3) : "—"}</td>
    </tr>
  );
}

function Record({ d, onChanged }: { d: Overview; onChanged: () => void }) {
  const { toast, confirm } = useFeedback();
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const v = d.validation;
  const g = v.gates;
  const op = v.option_premiums;
  const approve = async () => {
    if (phrase.trim() !== APPROVE_PHRASE) return toast(`Type ${APPROVE_PHRASE} to approve paper trading.`, "error");
    const sure = await confirm({
      title: `Approve version ${d.version} for paper trading?`,
      body: <>Switched on, it then opens paper trades on its own, within the risk limits. Real orders stay off. You can revoke this at any time.</>,
      confirmLabel: "Approve paper trading",
    });
    if (!sure) return;
    setBusy(true);
    try {
      await niftyOptions.approve(phrase.trim());
      toast(`Version ${d.version} is approved for paper trading.`, "ok");
      setPhrase("");
      onChanged();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };
  const revoke = async () => {
    setBusy(true);
    try {
      await niftyOptions.revoke();
      toast("Approval revoked: shadow only again.", "ok");
      onChanged();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader
        title="Shadow record on option premiums"
        subtitle={`Version ${d.version}: would-be trades priced on each contract's own 1-minute bars, after charges and the spread`}
        right={<Badge tone={v.state === "passed" ? "up" : v.state === "failed" ? "down" : "neutral"}>{v.state === "collecting" ? "collecting" : v.state === "passed" ? "passed" : "failed"}</Badge>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Priced trades" value={`${op.trades} / ${g.min_trades}`} />
        <Stat label="Sessions" value={`${op.sessions ?? 0} / ${g.min_sessions}`} />
        <Stat label="Average after costs" value={op.trades ? `${signed(op.avg_net_r, 2)}R` : "—"} sub={op.avg_net_r_costs_x1_5 != null ? `costs ×1.5: ${signed(op.avg_net_r_costs_x1_5, 2)}R` : undefined} />
        <Stat label="Profit factor" value={op.profit_factor != null ? num(op.profit_factor, 2) : "—"} sub={`needs ${g.min_profit_factor}`} />
      </div>
      <p className="mb-4 text-[13px] text-ink-2">{v.why}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px] tabular-nums">
          <thead>
            <tr className="text-left text-ink-3">
              <th className="py-1 pr-3 font-medium">Setup</th>
              <th className="py-1 pr-3 text-right font-medium">Trades</th>
              <th className="py-1 pr-3 text-right font-medium">Sessions</th>
              <th className="py-1 pr-3 text-right font-medium">Avg after costs</th>
              <th className="py-1 pr-3 text-right font-medium">Win rate</th>
              <th className="py-1 pr-3 text-right font-medium">PF</th>
              <th className="py-1 pr-3 text-right font-medium">Drawdown</th>
              <th className="py-1 text-right font-medium">p</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(v.by_setup).map(([k, s]) => <StatsRow key={k} s={s} label={s.name} />)}
            <StatsRow s={op} label="All setups (option premiums)" />
            <StatsRow s={v.underlying_points} label="The index's points (not evidence of option profits)" />
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12px] text-ink-3">{v.note}{v.unpriced ? ` ${v.unpriced} would-be trade(s) could not be priced on their contract's bars and do not count.` : ""}</p>
      <div className="mt-4 border-t border-line pt-4">
        {d.approved && d.approved.version === d.version ? (
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone="up">Approved for paper trading</Badge>
            <Button onClick={revoke} busy={busy}>Revoke approval</Button>
          </div>
        ) : v.state === "passed" ? (
          <div className="flex flex-wrap items-end gap-3">
            <Field label={`Type ${APPROVE_PHRASE}`} className="w-72">
              <input className={inputClass} value={phrase} onChange={(e) => setPhrase(e.target.value)} aria-label="Approval phrase" />
            </Field>
            <Button variant="primary" onClick={approve} busy={busy} icon={<ShieldCheck className="size-4" />}>Approve paper trading</Button>
          </div>
        ) : (
          <p className="text-[13px] text-ink-2">
            Approval opens once this version's record passes every gate: at least {g.min_trades} priced trades over {g.min_sessions} sessions, average above 0 after
            costs with p at most {g.max_p}, profit factor at least {g.min_profit_factor}, drawdown under {g.max_drawdown_r}R (10% at 0.5% a trade) and still positive
            with costs ×{g.cost_stress}.
          </p>
        )}
      </div>
    </Card>
  );
}

function Decisions({ d }: { d: Overview }) {
  if (!d.decisions.length && !d.shadow_trades.length) return null;
  return (
    <Card>
      <CardHeader title="Recent signals" subtitle="Each signal the live trader read today, with the layer that stopped it, and the would-be trades followed to their end" />
      {d.decisions.length > 0 && (
        <div className="mb-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead>
              <tr className="text-left text-ink-3">
                <th className="py-1 pr-3 font-medium">Time</th>
                <th className="py-1 pr-3 font-medium">Side</th>
                <th className="py-1 pr-3 font-medium">Setups</th>
                <th className="py-1 pr-3 font-medium">Contract</th>
                <th className="py-1 font-medium">What happened</th>
              </tr>
            </thead>
            <tbody>
              {d.decisions.map((x) => (
                <tr key={`${x.at}-${x.side}`} className="border-t border-line align-top">
                  <td className="py-1.5 pr-3 tabular-nums">{dayTime(x.at)}</td>
                  <td className="py-1.5 pr-3">{SIDE[x.side] || x.side}</td>
                  <td className="py-1.5 pr-3">{(x.setups || []).map((s) => d.rules.setups[s]?.split(" (")[0] || s).join(", ") || "—"}</td>
                  <td className="py-1.5 pr-3">{x.traded || "—"}</td>
                  <td className="py-1.5 text-ink-2">{x.result === "rejected" ? x.reason : x.result || x.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {d.shadow_trades.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13px] tabular-nums">
            <thead>
              <tr className="text-left text-ink-3">
                <th className="py-1 pr-3 font-medium">Day</th>
                <th className="py-1 pr-3 font-medium">Contract</th>
                <th className="py-1 pr-3 text-right font-medium">Entry</th>
                <th className="py-1 pr-3 text-right font-medium">Exit</th>
                <th className="py-1 pr-3 font-medium">How</th>
                <th className="py-1 pr-3 text-right font-medium">On the premium</th>
                <th className="py-1 text-right font-medium">On the index</th>
              </tr>
            </thead>
            <tbody>
              {d.shadow_trades.map((t, i) => {
                const net = t.option_gross_r != null ? t.option_gross_r - (t.option_cost_r || 0) : null;
                return (
                  <tr key={i} className="border-t border-line">
                    <td className="py-1.5 pr-3">{t.day}</td>
                    <td className="py-1.5 pr-3">{t.option_symbol || "—"}</td>
                    <td className="py-1.5 pr-3 text-right">{t.option_entry != null ? `₹${num(t.option_entry, 2)}` : "—"}</td>
                    <td className="py-1.5 pr-3 text-right">{t.option_exit != null ? `₹${num(t.option_exit, 2)}` : "—"}</td>
                    <td className="py-1.5 pr-3">{t.option_exit_reason || "not priced"}</td>
                    <td className={cx("py-1.5 pr-3 text-right", net != null && (net > 0 ? "text-up" : "text-down"))}>{net != null ? `${signed(net, 2)}R` : "—"}</td>
                    <td className="py-1.5 text-right text-ink-3">{t.r != null ? `${signed(t.r, 2)}R` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Rules({ d }: { d: Overview }) {
  const r = d.rules;
  const setups = Object.keys(r.setups);
  const tone = (x: string): Tone => (x === "primary" || x === "required" ? "accent" : x === "supporting" ? "neutral" : "neutral");
  return (
    <Card>
      <CardHeader title="The rules (research version 1.0)" subtitle="Every engine is available; no setup needs all of them. Research decides the final configuration." />
      <p className="mb-4 text-[13px] text-ink-2">{d.description}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="text-left text-ink-3">
              <th className="py-1 pr-3 font-medium">Engine</th>
              {setups.map((s) => (
                <th key={s} className="py-1 pr-3 font-medium">{r.setups[s].split(" (")[0]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(r.engine_roles).map(([eng, roles]) => (
              <tr key={eng} className="border-t border-line">
                <td className="py-1.5 pr-3">{eng.replace(/_/g, " ")}</td>
                {setups.map((s) => (
                  <td key={s} className="py-1.5 pr-3">
                    <Badge tone={tone(roles[s])}>{roles[s]}</Badge>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[13px] text-ink-2">
        Contract: {r.contract.strikes.join(" or ")}, delta {r.contract.min_delta}–{r.contract.max_delta} (nearest {r.contract.best_delta} preferred), spread at most{" "}
        {r.contract.max_spread_pct}%, at least {r.contract.min_oi_lots} lots open, premium at least ₹{r.contract.min_premium}, nearest expiry after today. Costs at most{" "}
        {r.max_cost_r}R, 1:2 on the premium, {r.risk_pct}% of capital at risk, {r.max_hold_minutes} minutes at most.
      </p>
    </Card>
  );
}

export default function NiftyOptions() {
  const { toast, confirm } = useFeedback();
  const ov = useApi(() => niftyOptions.overview(), []);
  useEvery(ov.refresh, 30_000);
  const [busy, setBusy] = useState(false);
  const d = ov.data;

  const flip = async (on: boolean) => {
    if (!d) return;
    let sure = false;
    if (on && d.governance.status !== "approved" && d.validated_gate) {
      sure = await confirm({
        title: "Watch NIFTY Options 5-Layer in shadow?",
        body: (
          <>
            It is not validated yet, so it may not paper-trade on its own. Switched on, the auto trader reads every NIFTY signal through the five layers and records each
            would-be option trade, priced on the contract's own quotes. No trade is placed, on paper or real. You can switch it off at any time.
          </>
        ),
        confirmLabel: "Watch in shadow",
      });
      if (!sure) return;
    }
    setBusy(true);
    try {
      await api.switchStrategy(NIFTY_OPTIONS_ID, on, sure);
      toast(on ? (d.governance.status === "approved" ? "On: it paper-trades NIFTY options." : "On, in shadow only: its would-be trades are recorded, none placed.") : "Off: it opens no new trades.", "ok");
      ov.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="NIFTY Options 5-Layer"
        subtitle="One strategy for NIFTY options: direction, opportunity, entry, contract, then risk. It trades only when every layer agrees, and otherwise takes no trade."
        right={
          d && (
            <div className="flex items-center gap-3">
              <span className="text-[13px] text-ink-2">{d.trading ? "On" : "Off"}</span>
              <Switch on={d.trading} onChange={flip} disabled={busy} label={d.trading ? "Switch NIFTY Options 5-Layer off" : "Switch NIFTY Options 5-Layer on"} />
            </div>
          )
        }
      />
      {ov.loading && !d && <Loading />}
      {ov.error && !d && <ErrorNote message={ov.error} onRetry={ov.refresh} />}
      {d && (
        <div className="space-y-5">
          <Notice tone={d.governance.mode === "paper" ? "up" : "neutral"} icon={<Layers3 className="size-4" />}>
            <b>{d.governance.mode === "paper" && d.governance.status !== "approved" ? "Paper-trades (validation gate off on this server)" : MODE_TEXT[d.governance.mode]}.</b> {d.governance.why} Real orders: {d.real_orders ? "allowed by the server" : "off"}. Where it trades: NIFTY options only.{" "}
            <Link to={`/strategies?open=${NIFTY_OPTIONS_ID}`} className="text-accent underline">Open on the Strategies page</Link>
          </Notice>
          <Card>
            <CardHeader title="The five layers now" subtitle="NIFTY's front-month futures give the volume and VWAP; the option chain gives the contracts. Finished bars only." />
            {d.live ? <FiveLayers live={d.live} /> : <Loading />}
          </Card>
          <Record d={d} onChanged={ov.refresh} />
          <Decisions d={d} />
          <Rules d={d} />
        </div>
      )}
    </div>
  );
}
