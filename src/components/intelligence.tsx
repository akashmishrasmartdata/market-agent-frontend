// Market intelligence pieces shared by the Market intelligence page and the Strategies page: how a strategy uses each
// engine (the modes editor), an engine's status badge, a snapshot section, and the two studies' tables (feature
// contribution, pattern performance). Nothing here trades or switches a strategy on.
import { FlaskConical, Lock, Save, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useFeedback } from "./feedback";
import { Badge, Button, Empty, ErrorNote, Field, Loading, Notice, Segmented, cx, inputClass } from "./ui";
import { friendlyError } from "../lib/api";
import { pct } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import {
  MODE_LABEL,
  QUALITY_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  intel,
  type Contribution,
  type ContributionRow,
  type EngineStatus,
  type IntelCatalog,
  type IntelMode,
  type PatternRow,
  type PatternStudy,
  type Quality,
  type StudyStatus,
} from "../lib/intelligence";
import type { TradingStrategy } from "../lib/types";

const TF_MIN: Record<string, number> = { "1m": 1, "3m": 3, "5m": 5, "10m": 10, "15m": 15, "30m": 30, "1h": 60, "1d": 1440 };

export function StatusBadge({ status, why }: { status: EngineStatus | null | undefined; why?: string | null }) {
  if (!status) return <Badge>Unknown</Badge>;
  return (
    <Badge tone={STATUS_TONE[status]} title={why || undefined}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

export function QualityBadge({ quality }: { quality: Quality }) {
  return <Badge tone={quality === "EXACT" ? "neutral" : quality === "APPROXIMATE" ? "warn" : "accent"}>{QUALITY_LABEL[quality]}</Badge>;
}

const r = (x: number | null | undefined, d = 2) => (x == null ? "—" : `${x > 0 ? "+" : ""}${x.toFixed(d)} R`);
const p = (x: number | null | undefined) => (x == null ? "—" : x < 0.001 ? "<0.001" : x.toFixed(3));

// --- a strategy's modes ------------------------------------------------------------------------------------------------

/** How this strategy uses each engine. Saving makes a new version (not validated until it passes research and is
 * approved); a frozen strategy's modes go to a separate research copy. */
export function ModesEditor({ s, onSaved }: { s: TradingStrategy; onSaved: (copy?: TradingStrategy) => void }) {
  const { toast, confirm } = useFeedback();
  const cat = useApi(() => intel.catalog(), []);
  const [modes, setModes] = useState<Record<string, IntelMode>>(s.intelligence || {});
  const [tf, setTf] = useState<string>(s.intelligence_tf || "");
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setModes(s.intelligence || {});
    setTf(s.intelligence_tf || "");
  }, [s.id, s.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const frozen = s.id === "atps-stocks" || s.id === "atps-index";
  const own = TF_MIN[s.timeframe] || 5;
  const tfs = Object.entries(TF_MIN).filter(([k, m]) => m > own && (k === "1d" || m % own === 0));
  const changed = JSON.stringify(clean(modes)) !== JSON.stringify(clean(s.intelligence || {})) || (tf || null) !== (s.intelligence_tf || null);
  const mandatory = Object.entries(modes).filter(([, v]) => v === "mandatory").length;

  const save = async (copy: boolean) => {
    const ok = await confirm({
      title: copy ? "Save as a research copy?" : `Save as version ${(s.version || 1) + 1}?`,
      body: copy
        ? `A new strategy with these modes is made, switched off. ${s.name}'s own versions stay exactly as they are.`
        : "A new version of these rules. It is not validated until it is backtested and approved" +
          (s.trading ? "; while switched on it is watched in shadow only (no paper trade) until a version is approved." : ".") +
          (mandatory ? " Mandatory engines reject every trade their condition does not allow, and every trade while they are warming up or have no data." : ""),
      confirmLabel: copy ? "Make the copy" : "Save the version",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const out = await intel.setModes(s.id, { intelligence: clean(modes), intelligence_tf: tf || null, why, research_copy: copy });
      toast(copy ? `Research copy made: ${out.name}. It is switched off.` : out.version !== s.version ? `Saved as version ${out.version}.` : "Nothing changed.", "ok");
      setWhy("");
      onSaved(copy ? out : undefined);
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  if (cat.error) return <ErrorNote message={cat.error} onRetry={cat.reload} />;
  if (!cat.data) return <Loading label="Reading the engines…" />;
  return (
    <div className="space-y-4">
      <Notice tone="neutral">
        Every engine runs for every strategy; this says how this one uses each. <b>Research only</b> (the default) records it with each decision; <b>Context</b> also
        shows it in the decision's notes; <b>Confirmation</b> gives its numbers to the trade-outcome model (they count only once that model is validated);{" "}
        <b>Mandatory</b> rejects any trade its condition does not allow. Run the feature contribution study before making one mandatory.
      </Notice>
      {frozen && (
        <Notice tone="accent" icon={<Lock className="size-4" />}>
          This strategy is frozen: its versions are kept as they are. Your modes are saved as a separate research copy (switched off).
        </Notice>
      )}
      <div className="divide-y divide-line rounded-xl border border-line">
        {cat.data.modules.map((m) => {
          const v = modes[m.id] || "research_only";
          return (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0 max-w-xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-ink">{m.label}</span>
                  <QualityBadge quality={m.quality} />
                </div>
                <div className="mt-0.5 text-xs text-ink-3">
                  {v === "mandatory" && m.mandatory
                    ? `Mandatory: ${s.direction !== "short" ? `buys need ${m.mandatory.long}` : ""}${s.direction === "both" ? "; " : ""}${s.direction !== "long" ? `sales need ${m.mandatory.short}` : ""}.`
                    : m.description}
                  {!m.modes.includes("mandatory") && m.not_mandatory ? ` Cannot be mandatory: ${m.not_mandatory}.` : ""}
                </div>
              </div>
              <Segmented
                size="sm"
                value={v}
                label={`${m.label}: mode`}
                onChange={(x) => setModes((cur) => ({ ...cur, [m.id]: x }))}
                options={(["research_only", "context", "confirmation", "mandatory"] as IntelMode[]).map((k) => ({
                  value: k,
                  label: MODE_LABEL[k],
                  disabled: !m.modes.includes(k),
                  title: !m.modes.includes(k) ? m.not_mandatory || "not available for this engine" : cat.data!.modes.find((x) => x.id === k)?.text,
                }))}
              />
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Mandatory engines read on" hint="Its own chart, or a longer one built from it (only its finished bars count)">
          <select className={cx(inputClass, "w-48")} value={tf} onChange={(e) => setTf(e.target.value)} aria-label="Chart the mandatory engines are read on">
            <option value="">Its own {s.timeframe} chart</option>
            {tfs.map(([k]) => (
              <option key={k} value={k}>
                The {k === "1d" ? "daily" : k} chart
              </option>
            ))}
          </select>
        </Field>
        <Field label="Why (kept with the version)" className="min-w-64 flex-1">
          <input className={inputClass} value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} placeholder="e.g. structure filter, from the contribution study" />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button icon={<Sparkles className="size-4" />} onClick={() => setModes({ ...cat.data!.research_preset })} title="The review's starting point for research: nothing mandatory">
          Research preset
        </Button>
        <Button variant="ghost" onClick={() => setModes({})}>
          All research only
        </Button>
        <span className="flex-1" />
        {!frozen && (
          <Button variant="primary" icon={<Save className="size-4" />} busy={busy} disabled={!changed} onClick={() => save(false)}>
            Save as new version
          </Button>
        )}
        <Button variant={frozen ? "primary" : "secondary"} icon={<FlaskConical className="size-4" />} busy={busy} onClick={() => save(true)}>
          Save as research copy
        </Button>
      </div>
    </div>
  );
}

function clean(m: Record<string, IntelMode>): Record<string, IntelMode> {
  return Object.fromEntries(Object.entries(m).filter(([, v]) => v !== "research_only").sort(([a], [b]) => a.localeCompare(b))) as Record<string, IntelMode>;
}

// --- studies -------------------------------------------------------------------------------------------------------------

const C_VERDICT: Record<ContributionRow["verdict"], { label: string; tone: "up" | "down" | "neutral" | "warn" }> = {
  helps: { label: "Helps", tone: "up" },
  hurts: { label: "Hurts", tone: "down" },
  no_evidence: { label: "No evidence", tone: "neutral" },
  too_few: { label: "Too few trades", tone: "warn" },
};

export function StudyProgress({ st }: { st?: StudyStatus }) {
  if (!st || st.state === "idle") return null;
  if (st.state === "running") return <Loading label={`${st.kind === "patterns" ? "Pattern study" : "Contribution study"}: ${st.step || "working"}… ${Math.round(100 * (st.progress || 0))}%`} />;
  if (st.state === "failed") return <Notice tone="down">The last study failed: {st.error}</Notice>;
  return null;
}

/** One strategy's feature contribution study: start it, follow it, read it. */
export function ContributionPanel({ s }: { s: TradingStrategy }) {
  const { toast } = useFeedback();
  const res = useApi(() => intel.contribution(s.id).catch(() => null as unknown as Contribution), [s.id]);
  const st = useApi(() => intel.studies(), []);
  const running = st.data?.status.state === "running";
  useEvery(
    () => {
      st.refresh();
      if (!running) res.refresh();
    },
    5000,
    running,
  );
  useEffect(() => {
    if (st.data?.status.state === "done" && st.data.status.strategy === s.id) res.refresh();
  }, [st.data?.status.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = async () => {
    try {
      await intel.startContribution(s.id, {});
      toast("Contribution study started: a backtest, then one more with each engine mandatory.", "ok");
      st.reload();
    } catch (e) {
      toast(friendlyError(e), "error");
    }
  };
  const c = res.data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-ink-2">
          Does an engine help this strategy? Its backtest trades split by whether each engine agreed at the signal, tested by session in both halves of the period,
          and the whole backtest re-run with each engine mandatory. A study: it changes nothing.
        </p>
        <Button variant="primary" icon={<FlaskConical className="size-4" />} onClick={start} disabled={running || s.live_only}>
          Run the study
        </Button>
      </div>
      <StudyProgress st={st.data?.status} />
      {c ? <ContributionView c={c} /> : !running && <Empty title="Not studied yet">Run the study (outside market hours) to see each engine's contribution.</Empty>}
    </div>
  );
}

export function ContributionView({ c }: { c: Contribution }) {
  return (
    <div className="space-y-3">
      <div className="text-xs text-ink-3">
        {c.trades} trades over {c.sessions} sessions, {c.days} days, {c.symbols.length} instruments
        {c.base ? ` · the strategy as it is: ${c.base.trades} trades, ${r(c.base.avg_r)} a trade` : ""}
      </div>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-surface-2 text-left text-xs text-ink-3">
            <tr>
              <th className="px-3 py-2">Engine</th>
              <th className="px-3 py-2">Agreed</th>
              <th className="px-3 py-2">Disagreed</th>
              <th className="px-3 py-2">Difference</th>
              <th className="px-3 py-2">Halves</th>
              <th className="px-3 py-2">q</th>
              <th className="px-3 py-2">With it mandatory</th>
              <th className="px-3 py-2">Verdict</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {c.engines.map((e) => (
              <tr key={e.engine} title={e.note || e.why}>
                <td className="px-3 py-2 font-medium text-ink">{e.label}</td>
                <td className="num px-3 py-2">
                  {e.agree.n} · {r(e.agree.avg_r)}
                </td>
                <td className="num px-3 py-2">
                  {e.disagree.n} · {r(e.disagree.avg_r)}
                </td>
                <td className="num px-3 py-2">{r(e.diff_r)}</td>
                <td className="num px-3 py-2">{e.halves.map((h) => r(h)).join(" / ")}</td>
                <td className="num px-3 py-2">{p(e.q)}</td>
                <td className="num px-3 py-2">{e.mandatory_backtest ? `${e.mandatory_backtest.trades} · ${r(e.mandatory_backtest.avg_r)}` : "—"}</td>
                <td className="px-3 py-2">
                  <Badge tone={C_VERDICT[e.verdict].tone} title={e.why}>
                    {C_VERDICT[e.verdict].label}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-ink-3">
        {c.method}. {c.note}
      </p>
    </div>
  );
}

const P_VERDICT: Record<PatternRow["verdict"], { label: string; tone: "up" | "down" | "neutral" | "warn" }> = {
  edge_candidate: { label: "Edge candidate", tone: "up" },
  not_significant: { label: "Not significant", tone: "neutral" },
  no_edge: { label: "No edge", tone: "down" },
  too_few: { label: "Too few", tone: "warn" },
};

export function PatternTable({ s }: { s: PatternStudy }) {
  const [engine, setEngine] = useState<string>("all");
  const engines = useMemo(() => ["all", ...Array.from(new Set(s.events.map((e) => e.engine)))], [s]);
  const rows = s.events.filter((e) => engine === "all" || e.engine === engine);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-3">
        <span>
          {s.symbols} instruments · {s.sessions} sessions · {s.timeframe} · target {String(s.trade.target_atr)} ATR, stop 1 ATR, out after {String(s.trade.horizon_bars)} bars ·{" "}
          {String(s.trade.cost_bps_per_side)} bps a side
        </span>
        <div className="w-56">
        <select className={cx(inputClass, "h-8")} value={engine} onChange={(e) => setEngine(e.target.value)} aria-label="Engine">
          {engines.map((e) => (
            <option key={e} value={e}>
              {e === "all" ? "Every engine" : e.replace(/_/g, " ")}
            </option>
          ))}
        </select>
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-surface-2 text-left text-xs text-ink-3">
            <tr>
              <th className="px-3 py-2">Event</th>
              <th className="px-3 py-2">Side</th>
              <th className="px-3 py-2">Events</th>
              <th className="px-3 py-2">Won</th>
              <th className="px-3 py-2">Average</th>
              <th className="px-3 py-2">vs random</th>
              <th className="px-3 py-2">Out of sample</th>
              <th className="px-3 py-2">q</th>
              <th className="px-3 py-2">Verdict</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((e) => (
              <tr key={e.event}>
                <td className="px-3 py-2 font-medium text-ink">{e.event.replace(/_/g, " ").toLowerCase()}</td>
                <td className="px-3 py-2">{e.side}</td>
                <td className="num px-3 py-2">{e.n}</td>
                <td className="num px-3 py-2">{e.win_rate == null ? "—" : pct(e.win_rate, 0)}</td>
                <td className="num px-3 py-2">{r(e.avg_r)}</td>
                <td className="num px-3 py-2">{r(e.vs_random)}</td>
                <td className="num px-3 py-2">
                  {e.out_of_sample.n} · {r(e.out_of_sample.avg_r)}
                </td>
                <td className="num px-3 py-2">{p(e.q)}</td>
                <td className="px-3 py-2">
                  <Badge tone={P_VERDICT[e.verdict].tone}>{P_VERDICT[e.verdict].label}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-ink-3">
        {s.method}. {s.note}
      </p>
    </div>
  );
}

// --- snapshot sections ---------------------------------------------------------------------------------------------------

/** One engine's part of the snapshot: its status line, then its values (nested ones flattened one level). */
export function SectionCard({ title, sec, children }: { title: string; sec?: Record<string, unknown> & { _meta?: { status: EngineStatus; why: string | null; quality: Quality; timeframe: string; at: string | null } }; children?: ReactNode }) {
  if (!sec) return null;
  const m = sec._meta;
  const entries = Object.entries(sec).filter(([k, v]) => k !== "_meta" && k !== "unavailable" && v !== null && v !== undefined && !(Array.isArray(v) && !v.length));
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="font-medium text-ink">{title}</span>
        {m && <StatusBadge status={m.status} why={m.why} />}
        {m && <QualityBadge quality={m.quality} />}
        {m && <span className="text-xs text-ink-3">{m.timeframe}</span>}
      </div>
      {m && !m.status.startsWith("AVAIL") ? (
        <div className="text-sm text-ink-3">{m.why || "not available"}</div>
      ) : (
        <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          {entries.map(([k, v]) => {
            const text = show(v);
            // A long value (a method note, a level with its details) gets the whole row and wraps, label included.
            const wide = text.length > 28 || k.length > 22;
            return (
              <div key={k} className={cx("flex min-w-0 justify-between gap-3", wide && "flex-col gap-0 sm:col-span-2")}>
                <dt className={cx("text-ink-3", !wide && "truncate")}>{k.replace(/_/g, " ")}</dt>
                <dd className={cx("text-ink", wide ? "text-left text-xs leading-relaxed" : "num truncate text-right")} title={typeof v === "object" ? JSON.stringify(v) : String(v)}>
                  {text}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {children}
    </div>
  );
}

function show(v: unknown): string {
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(Math.abs(v) >= 100 ? 2 : 3);
  if (typeof v === "string") return v.replace(/_/g, " ").toLowerCase();
  if (Array.isArray(v)) return `${v.length} item${v.length === 1 ? "" : "s"}`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const parts = Object.entries(o)
      .filter(([, x]) => x !== null && typeof x !== "object")
      .slice(0, 6)
      .map(([k, x]) => `${k.replace(/_/g, " ")} ${show(x)}`);
    return parts.join(", ") || "—";
  }
  return "—";
}

export type { IntelCatalog };
