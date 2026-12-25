// Market intelligence: what every engine sees in one stock or index now (from Upstox's 1-minute bars, each timeframe
// read at its last finished bar), the engines and the ways a strategy can use them, the predefined strategy library,
// and the pattern performance study. Descriptions of the market, not trade signals: a strategy decides, the risk engine
// allows.
import { Brain, FlaskConical, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PatternTable, QualityBadge, SectionCard, StatusBadge, StudyProgress } from "../components/intelligence";
import { useFeedback } from "../components/feedback";
import { SymbolPicker } from "../components/SymbolPicker";
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, Loading, Notice, PageHeader, Segmented, Stat, Tabs, cx, inputClass } from "../components/ui";
import { friendlyError } from "../lib/api";
import { dateTime, plain } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import { MODE_LABEL, STATUS_LABEL, intel, type IntelSnapshot, type Pct } from "../lib/intelligence";
import type { SearchMatch } from "../lib/types";

type Tab = "snapshot" | "engines" | "library" | "patterns" | "speed";
const TFS = ["1m", "3m", "5m", "15m", "30m", "1h"] as const;
const INDICES = [
  { value: "NIFTY", label: "Nifty" },
  { value: "BANKNIFTY", label: "Bank Nifty" },
];
const QUICK: SearchMatch[] = [
  { symbol: "RELIANCE.NS", name: "Reliance Industries", kind: "stock" },
  { symbol: "HDFCBANK.NS", name: "HDFC Bank", kind: "stock" },
  { symbol: "INFY.NS", name: "Infosys", kind: "stock" },
];
const SECTIONS: [keyof IntelSnapshot, string][] = [
  ["market_structure_detail", "Market structure"],
  ["regime", "Market regime"],
  ["smc", "Smart money concepts"],
  ["fvg", "Fair value gaps"],
  ["liquidity", "Liquidity"],
  ["price_action", "Price action"],
  ["candlestick", "Candlestick patterns"],
  ["chart_pattern", "Chart patterns"],
  ["support_resistance", "Support and resistance"],
  ["supply_demand", "Supply and demand"],
  ["volume_profile", "Volume profile (approximate)"],
  ["order_flow", "Order flow (approximate)"],
];

export default function Intelligence() {
  const [tab, setTab] = useState<Tab>("snapshot");
  return (
    <div>
      <PageHeader
        title="Market intelligence"
        subtitle="What the market is doing, by fixed rules on finished bars: structure, smart money, gaps, liquidity, volume, price action, patterns, levels, regime and options. It describes; a strategy decides when a trade is valid and the risk engine whether it is allowed."
      />
      <div className="mb-5">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "snapshot", label: "Snapshot" },
            { value: "engines", label: "Engines and modes" },
            { value: "library", label: "Strategy library" },
            { value: "patterns", label: "Pattern performance" },
            { value: "speed", label: "Speed and data" },
          ]}
        />
      </div>
      {tab === "snapshot" && <SnapshotTab />}
      {tab === "engines" && <EnginesTab />}
      {tab === "library" && <LibraryTab />}
      {tab === "patterns" && <PatternsTab />}
      {tab === "speed" && <SpeedTab />}
    </div>
  );
}

// --- snapshot --------------------------------------------------------------------------------------------------------------

function SnapshotTab() {
  const [symbol, setSymbol] = useState<string>("NIFTY");
  const [stock, setStock] = useState<SearchMatch | null>(null);
  const [tf, setTf] = useState<(typeof TFS)[number]>("5m");
  const [showFeatures, setShowFeatures] = useState(false);
  const snap = useApi(() => intel.snapshot(symbol, tf), [symbol, tf]);
  useEvery(snap.refresh, 60_000);
  const s = snap.data;
  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Index">
            <Segmented
              value={INDICES.some((i) => i.value === symbol) ? symbol : ""}
              onChange={(v) => {
                setStock(null);
                setSymbol(v);
              }}
              options={INDICES}
              label="Index"
            />
          </Field>
          <Field label="or a stock" className="w-72">
            <SymbolPicker
              value={stock}
              onPick={(m) => {
                setStock(m);
                setSymbol(m ? m.symbol : "NIFTY");
              }}
              label="Stock"
              placeholder="e.g. Reliance"
              quick={QUICK}
              allow={(m) => (m.symbol.endsWith(".NS") ? null : "Indian stocks only (NSE)")}
            />
          </Field>
          <Field label="Detailed engines on">
            <Segmented value={tf} onChange={setTf} options={TFS.map((t) => ({ value: t, label: t }))} label="Timeframe" />
          </Field>
          <Button icon={<RefreshCw className="size-4" />} onClick={snap.reload} busy={snap.loading}>
            Refresh
          </Button>
        </div>
      </Card>
      {snap.error && <ErrorNote message={snap.error} onRetry={snap.reload} />}
      {!s ? (
        !snap.error && <Loading label="Reading the 1-minute bars and every engine…" />
      ) : !s.available ? (
        <Notice tone="down">The bars did not pass the checks, so nothing was read: {(s.why || []).join("; ")}.</Notice>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Card>
              <Stat label={s.symbol} value={plain(s.price, "INR", 2)} sub={`Last finished ${s.timeframe} bar ${dateTime(s.timestamp)}`} />
            </Card>
            <Card>
              <Stat label="Regime" value={(s.market_regime || "unknown").replace(/_/g, " ").toLowerCase()} sub={`on the ${s.timeframe} chart`} />
            </Card>
            <Card>
              <Stat
                label="Freshness"
                value={s.freshness.stale ? "Stale" : s.freshness.age_s == null ? "—" : `${Math.round(s.freshness.age_s / 60)} min old`}
                sub={s.freshness.stale ? "the last bar is older than it should be while the market is open" : "age of the last finished bar"}
              />
            </Card>
            <Card>
              <Stat label="Volume" value={String(s.data_quality.volume || "—").replace("FROM ", "from ")} sub={`computed in ${s.compute_ms ?? "—"} ms`} />
            </Card>
          </div>

          <Card pad={false}>
            <CardHeader
              title="Every timeframe"
              subtitle="Each longer chart from its own bars (with the history it needs), else built from the 1-minute bars; read at its last finished bar. Missing bars are counted, never filled."
            />
            <div className="overflow-x-auto px-5 pb-5">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs text-ink-3">
                  <tr>
                    <th className="py-2">Timeframe</th>
                    <th className="py-2">Structure</th>
                    <th className="py-2">Regime</th>
                    <th className="py-2">Last finished bar</th>
                    <th className="py-2">Bars</th>
                    <th className="py-2">Sessions</th>
                    <th className="py-2">Bars checked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {Object.entries(s.data_quality.timeframes || {}).map(([k, v]) => (
                    <tr key={k}>
                      <td className="py-2 font-medium text-ink">{k}</td>
                      <td className="py-2">{s.market_structure[k] ? s.market_structure[k]!.toLowerCase() : <StatusBadge status={v.market_structure} />}</td>
                      <td className="py-2">{s.market_regime_by_timeframe[k] ? s.market_regime_by_timeframe[k]!.replace(/_/g, " ").toLowerCase() : <StatusBadge status={v.market_regime} />}</td>
                      <td className="py-2 text-ink-2">
                        {dateTime(v.last_finished)} {v.stale && <Badge tone="warn">stale</Badge>}
                      </td>
                      <td className="num py-2">{v.bars}</td>
                      <td className="py-2" title={v.history?.why || v.source || undefined}>
                        {v.history ? (
                          <span className="flex items-center gap-1.5">
                            <span className="num">
                              {v.history.sessions} of {v.history.need}
                            </span>
                            {!v.history.ok && <Badge tone="warn">warming up</Badge>}
                          </span>
                        ) : (
                          "—"
                        )}
                        {v.source && <div className="text-xs text-ink-3">{v.source}</div>}
                      </td>
                      <td className="py-2 text-xs" title={(v.candle_check?.problems || []).join("; ") || undefined}>
                        {!v.candle_check ? (
                          "—"
                        ) : v.candle_check.status === "VALID" ? (
                          <Badge tone="up">valid</Badge>
                        ) : (
                          <span className="text-ink-2">{(v.candle_check.problems || [v.candle_check.why || v.candle_check.status]).join("; ")}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card pad={false}>
            <CardHeader title="Engine status" subtitle="Unknown is shown as unknown, never as neutral: an engine warming up or without data gives no values" />
            <div className="grid grid-cols-1 gap-2 px-5 pb-5 sm:grid-cols-2 xl:grid-cols-3">
              {Object.entries(s.engine_status).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-sm" title={v.why || undefined}>
                  <span className="truncate text-ink">{k.replace(/_/g, " ")}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <QualityBadge quality={v.quality} />
                    <StatusBadge status={v.status} why={v.why} />
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {SECTIONS.map(([k, title]) => (
              <SectionCard key={k} title={title} sec={s[k] as never} />
            ))}
          </div>

          {s.options !== null && (
            <Card>
              <CardHeader title="Options" subtitle="From the live option chain (Upstox): open interest, PCR, max pain, IV and its percentile, writing, skew. No history to backtest it." />
              {s.options?.available === false ? (
                <div className="text-sm text-ink-3">Not available: {s.options.why}</div>
              ) : (
                <SectionCard title={`${String(s.options?.underlying || "")} ${String(s.options?.expiry || "")}`} sec={{ ...(s.options as object), _meta: undefined } as never} />
              )}
            </Card>
          )}

          <Card pad={false}>
            <CardHeader
              title="Features"
              subtitle={`${s.features.length} numbers, full precision, each with its engine, timeframe, time and status (what research and the outcome model read)`}
              right={
                <Button size="sm" variant="ghost" onClick={() => setShowFeatures((x) => !x)}>
                  {showFeatures ? "Hide" : "Show"}
                </Button>
              }
            />
            {showFeatures && (
              <div className="max-h-[480px] overflow-auto px-5 pb-5">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-surface text-left text-xs text-ink-3">
                    <tr>
                      <th className="py-2">Feature</th>
                      <th className="py-2">Engine</th>
                      <th className="py-2 text-right">Value</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {s.features.map((f) => (
                      <tr key={f.feature}>
                        <td className="py-1.5 font-mono text-xs text-ink">{f.feature}</td>
                        <td className="py-1.5 text-ink-2">{f.engine.replace(/_/g, " ")}</td>
                        <td className="num py-1.5 text-right">{f.value == null ? "unknown" : f.value.toPrecision(6)}</td>
                        <td className="py-1.5 text-xs text-ink-3">{f.status ? STATUS_LABEL[f.status] : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <p className="break-all text-xs text-ink-3">Engines {s.engine_version.replace(/\|/g, " · ")}</p>
        </>
      )}
    </div>
  );
}

// --- engines -------------------------------------------------------------------------------------------------------------

function EnginesTab() {
  const cat = useApi(() => intel.catalog(), []);
  if (cat.error) return <ErrorNote message={cat.error} onRetry={cat.reload} />;
  if (!cat.data) return <Loading />;
  const c = cat.data;
  return (
    <div className="space-y-6">
      <Notice tone="neutral">{c.principle}</Notice>
      <Card pad={false}>
        <CardHeader title="How a strategy can use an engine" subtitle="Set per strategy on the Strategies page (Market intelligence tab). Research only is the default." />
        <div className="grid grid-cols-1 gap-3 px-5 pb-5 md:grid-cols-2 xl:grid-cols-4">
          {c.modes.map((m) => (
            <div key={m.id} className="rounded-lg border border-line p-3">
              <div className="font-medium text-ink">{MODE_LABEL[m.id]}</div>
              <div className="mt-1 text-sm text-ink-2">{m.text}</div>
            </div>
          ))}
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {c.modules.map((m) => (
          <Card key={m.id}>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="font-medium text-ink">{m.label}</span>
              <QualityBadge quality={m.quality} />
              <Badge>v{m.version}</Badge>
              {c.research_preset[m.id] && <Badge tone="accent" title="The research preset's starting mode">preset: {MODE_LABEL[c.research_preset[m.id]].toLowerCase()}</Badge>}
            </div>
            <p className="text-sm text-ink-2">{m.description}</p>
            <div className="mt-2 text-xs text-ink-3">
              {m.modes.includes("mandatory") && m.mandatory
                ? `Mandatory means — buy: ${m.mandatory.long}; sell short: ${m.mandatory.short}.`
                : `Cannot be mandatory: ${m.not_mandatory}.` + (m.mandatory ? ` Studied as — buy: ${m.mandatory.long}; sell short: ${m.mandatory.short}.` : "")}
              {m.per_bar ? ` Warm-up ${m.warmup_bars} bars${m.warmup_sessions ? ` and ${m.warmup_sessions} full session` : ""}.` : " Read from live data only."}
              {m.needs_volume ? " Needs volume." : ""}
            </div>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader title="Not computed" subtitle="What the data this app gets cannot give (said rather than guessed)" />
        <ul className="space-y-1 text-sm text-ink-2">
          {c.unavailable.map((u) => (
            <li key={u.name}>
              <span className="font-medium text-ink">{u.name}</span> <QualityBadge quality={u.quality} /> — {u.why}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

// --- library ---------------------------------------------------------------------------------------------------------------

function LibraryTab() {
  const lib = useApi(() => intel.library(), []);
  if (lib.error) return <ErrorNote message={lib.error} onRetry={lib.reload} />;
  if (!lib.data) return <Loading />;
  return (
    <div className="space-y-6">
      <Notice tone="neutral">{lib.data.note}</Notice>
      {lib.data.concepts.map((c) => (
        <Card key={c.concept} pad={false}>
          <CardHeader title={c.concept} subtitle={`${c.strategies.length} strateg${c.strategies.length === 1 ? "y" : "ies"}`} />
          <div className="divide-y divide-line px-5 pb-3">
            {c.strategies.map((s) => (
              <div key={s.code} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge>{s.code}</Badge>
                    <span className="font-medium text-ink">{s.title}</span>
                    {s.frozen && <Badge tone="accent">Frozen</Badge>}
                  </div>
                  <div className="mt-0.5 text-xs text-ink-3">
                    {s.name || s.strategy_id} · {s.timeframe || "—"} ·{" "}
                    {Object.keys(s.modes).length ? Object.entries(s.modes).map(([k, v]) => `${k.replace(/_/g, " ")} ${MODE_LABEL[v].toLowerCase()}`).join(", ") : "every engine research only"}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={s.trading ? "up" : "neutral"}>{s.trading ? "Trading (paper)" : "Off"}</Badge>
                  <Badge tone={s.validated ? "up" : "warn"}>{s.validated ? "Validated" : s.verdict}</Badge>
                  <Link to={`/strategies?open=${encodeURIComponent(s.strategy_id)}`} className="text-sm text-accent hover:underline">
                    Open
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

// --- pattern performance ------------------------------------------------------------------------------------------------

function PatternsTab() {
  const { toast } = useFeedback();
  const st = useApi(() => intel.studies(), []);
  const [days, setDays] = useState(60);
  const [tf, setTf] = useState<"5m" | "15m">("5m");
  const running = st.data?.status.state === "running";
  useEvery(st.refresh, 5000, running);
  const start = async () => {
    try {
      await intel.startPatterns({ days, timeframe: tf });
      toast("Pattern study started: every event followed by the same fixed trade, against random entries.", "ok");
      st.reload();
    } catch (e) {
      toast(friendlyError(e), "error");
    }
  };
  const res = st.data?.patterns;
  const edges = useMemo(() => (res ? res.events.filter((e) => e.verdict === "edge_candidate").length : 0), [res]);
  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-end gap-4">
          <p className="max-w-2xl flex-1 text-sm text-ink-2">
            Does an event lead anywhere? Every candle pattern, sweep, breakout, retest, change of character, order block, gap and chart pattern confirmation on past
            bars, followed by the same trade (stop 1 ATR, target 2 ATR, after charges), compared with that trade from random bars, in and out of sample. A study: it
            changes nothing.
          </p>
          <Field label="Days">
            <select className={cx(inputClass, "w-28")} value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Days of bars">
              {[30, 60, 120, 250].map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
          </Field>
          <Field label="Chart">
            <Segmented value={tf} onChange={setTf} options={[{ value: "5m", label: "5m" }, { value: "15m", label: "15m" }]} label="Chart" />
          </Field>
          <Button variant="primary" icon={<FlaskConical className="size-4" />} onClick={start} disabled={running}>
            Run the study
          </Button>
        </div>
      </Card>
      <StudyProgress st={st.data?.status} />
      {st.error && <ErrorNote message={st.error} onRetry={st.reload} />}
      {res ? (
        <Card>
          <CardHeader
            title="Pattern performance"
            icon={<Brain className="size-4" />}
            subtitle={`${dateTime(new Date(res.at * 1000).toISOString())} · ${edges} edge candidate${edges === 1 ? "" : "s"} of ${res.events.length} events`}
          />
          <PatternTable s={res} />
        </Card>
      ) : (
        !running && st.data && <Empty title="No study yet">Run it outside market hours (after 15:45 or before 08:45 IST, or at the weekend).</Empty>
      )}
    </div>
  );
}

// --- speed and data ------------------------------------------------------------------------------------------------------

const TARGET_LABEL: Record<string, string> = {
  index_eval: "Index signal, engines", stock_eval: "Stock signal, engines", full_scan_502: "Full scan, 502 stocks", position_monitoring: "Open positions, one look",
  cached_retrieval: "Cached answer",
};

function pct(p?: Pct | null): string {
  if (!p || p.p50 == null) return "—";
  return `${p.p50} / ${p.p95 ?? "—"} / ${p.p99 ?? "—"} ms`;
}

function SpeedTab() {
  const perf = useApi(() => intel.performance(), []);
  const rec = useApi(() => intel.optionsRecorder(), []);
  useEvery(perf.reload, 15000);
  const p = perf.data;
  const r = rec.data;
  return (
    <div className="space-y-6">
      {perf.error && <ErrorNote message={perf.error} onRetry={perf.reload} />}
      {p && (
        <>
          <Card pad={false}>
            <CardHeader
              title="Engine workers"
              subtitle={`${p.pool.workers} worker threads, at most ${p.pool.queue_max} jobs waiting (more are refused at once, so a mandatory engine fails closed). Index signals go first.`}
            />
            <div className="grid grid-cols-2 gap-3 px-5 pb-4 md:grid-cols-4">
              <Stat label="Waiting / running" value={`${p.pool.queued} / ${p.pool.running}`} sub={`${p.pool.submitted} jobs so far`} />
              <Stat label="Refused / timed out" value={`${p.pool.refused} / ${p.pool.timeouts}`} sub={`${p.pool.errors} errors`} />
              <Stat label="Answered from cache" value={String(p.pool.cache_hits)} sub={`${p.pool.shared} shared with a running job`} />
              <Stat
                label="Process"
                value={p.pool.process.rss_mb == null ? "—" : `${Math.round(p.pool.process.rss_mb)} MB`}
                sub={`${p.pool.process.threads} threads · load ${(p.pool.process.load_avg || []).join(" ") || "—"} · ${p.pool.process.cpus ?? "—"} CPUs`}
              />
            </div>
            <div className="overflow-x-auto px-5 pb-5">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs text-ink-3">
                  <tr>
                    <th className="py-2">Kind</th>
                    <th className="py-2">Jobs</th>
                    <th className="py-2">Waited (p50 / p95 / p99)</th>
                    <th className="py-2">Ran</th>
                    <th className="py-2">Answered</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {Object.entries(p.pool.by_kind).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-3 text-ink-3">
                        No engine jobs yet on this server (they run at a strategy's signal while a trader runs).
                      </td>
                    </tr>
                  ) : (
                    Object.entries(p.pool.by_kind).map(([k, v]) => (
                      <tr key={k}>
                        <td className="py-2 font-medium text-ink">{k}</td>
                        <td className="num py-2">{v.jobs}</td>
                        <td className="num py-2">{pct(v.wait_ms)}</td>
                        <td className="num py-2">{pct(v.run_ms)}</td>
                        <td className="num py-2">{pct(v.answer_ms)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
          <Card>
            <CardHeader title="Targets" subtitle="What each step should take at most. Measured figures are in the trader's speed (Auto trader page) and above." />
            <div className="flex flex-wrap gap-2">
              {Object.entries(p.targets_ms).map(([k, v]) => (
                <Badge key={k} tone="neutral">
                  {TARGET_LABEL[k] || k}: under {v >= 1000 ? `${v / 1000} s` : `${v} ms`}
                </Badge>
              ))}
            </div>
            <div className="mt-3 text-xs text-ink-3">
              Incremental walks kept: {p.incremental.walks ?? 0} of {p.incremental.max ?? "—"} · continued {p.incremental.continued ?? 0} · started again{" "}
              {p.incremental.restarted ?? 0}
            </div>
          </Card>
        </>
      )}
      {rec.error && <ErrorNote message={rec.error} onRetry={rec.reload} />}
      {r && (
        <Card pad={false}>
          <CardHeader
            title="Options data recorded"
            subtitle={`Near-the-money chains every ${Math.round(r.interval_s / 60)} minutes in market hours, kept ${r.keep_days} days; daily IV, the futures' open interest and India VIX. ${r.running ? "Recording on this server." : "Not recording on this server."}`}
          />
          <div className="overflow-x-auto px-5 pb-3">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs text-ink-3">
                <tr>
                  <th className="py-2">Index</th>
                  <th className="py-2">Days of chains</th>
                  <th className="py-2">Snapshots</th>
                  <th className="py-2">From – to</th>
                  <th className="py-2">Daily IV days</th>
                  <th className="py-2">Futures OI days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {Object.entries(r.underlyings).map(([k, v]) => (
                  <tr key={k}>
                    <td className="py-2 font-medium text-ink">{k}</td>
                    <td className="num py-2">{v.snapshot_days}</td>
                    <td className="num py-2">{v.snapshots}</td>
                    <td className="py-2 text-ink-2">{v.first_day ? `${v.first_day} – ${v.last_day}` : "none yet"}</td>
                    <td className="num py-2">
                      {v.iv_days}
                      {v.iv_days < r.iv_percentile_after_days && <span className="text-xs text-ink-3"> (IV percentile after {r.iv_percentile_after_days})</span>}
                    </td>
                    <td className="num py-2">{v.futures_oi_days}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-5 pb-5 text-xs text-ink-3">
            India VIX days: {r.vix_days}. Historical options accuracy: {r.historical_accuracy}.
            {r.last?.last_error && <span className="text-down"> Last problem: {r.last.last_error}</span>}
          </div>
        </Card>
      )}
    </div>
  );
}
