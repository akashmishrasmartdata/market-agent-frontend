import { AlertTriangle, CheckCircle2, CircleDashed, FlaskConical, MinusCircle, Play, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { IntervalChart, TargetBars } from "../components/charts/ValidationCharts";
import { useFeedback } from "../components/feedback";
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Loading, Meter, Notice, PageHeader, Segmented, Tabs, cx } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { forget } from "../lib/cache";
import { BASELINES, dateTime, day, duration, modelName, num, pct, shortSymbol } from "../lib/format";
import { useApi, useInterval } from "../lib/hooks";
import type { ValidationReport, ValidationRun } from "../lib/types";

type Kind = "daily" | "intraday";
const kindOf = (r: ValidationRun): Kind => (r.params.kind === "intraday" ? "intraday" : "daily");
const KIND_KEY = "mi-validation-kind";

export default function Validation() {
  const runs = useApi(() => api.validationRuns().then((r) => r.runs), []);
  const [kind, setKindState] = useState<Kind>(() => (localStorage.getItem(KIND_KEY) === "intraday" ? "intraday" : "daily"));
  const [pick, setPick] = useState<string | null>(null);
  const setKind = (k: Kind) => {
    setKindState(k);
    setPick(null);
    localStorage.setItem(KIND_KEY, k);
  };
  const mine = useMemo(() => (runs.data || []).filter((r) => kindOf(r) === kind), [runs.data, kind]);
  const done = mine.filter((r) => r.status === "done");
  const latestDone = done[0];
  const running = runs.data?.find((r) => r.status === "running");
  const shownId = pick || latestDone?.id;
  const run = useApi(() => (shownId ? api.validationRun(shownId) : Promise.resolve(null)), [shownId]);
  useInterval(runs.reload, 15_000, Boolean(running));
  const wasRunning = useRef<string | null>(null);
  useEffect(() => {
    // When a run finishes, show it: forget the cached list so the new report loads.
    if (wasRunning.current && !running) {
      forget("validation:");
      setPick(null);
    }
    wasRunning.current = running?.id ?? null;
  }, [running]);

  return (
    <div>
      <PageHeader
        title="Model validation"
        subtitle={
          kind === "daily"
            ? "Before a model is trusted, it is tested on the past: walk-forward over the Nifty 50, every horizon, against three simple baselines. Each forecast sees only the data before its date."
            : "The same honest test on intraday bars: walk-forward over recent 5-minute, 15-minute or hourly bars of the Nifty 50, Bank Nifty and eight large NSE stocks, against the same baselines, after costs."
        }
        right={kind === "daily" ? <StartRun running={Boolean(running)} onStarted={runs.reload} /> : <StartIntraday running={Boolean(running)} onStarted={runs.reload} />}
      />
      <div className="mb-4">
        <Segmented
          value={kind}
          onChange={setKind}
          label="Which test"
          options={[
            { value: "daily", label: "Daily (days ahead)" },
            { value: "intraday", label: "Intraday (bars ahead)" },
          ]}
        />
      </div>
      {runs.error && <ErrorNote message={runs.error} onRetry={runs.reload} className="mb-4" />}
      {running && <RunningCard run={running} />}
      {done.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-ink-2">Run:</span>
          <select
            value={shownId || ""}
            onChange={(e) => setPick(e.target.value)}
            className="h-9 rounded-lg border border-line bg-surface px-2.5 text-sm"
            aria-label="Choose a validation run"
          >
            {done.map((r) => (
              <option key={r.id} value={r.id}>
                {dateTime(r.finished_at)} · {r.symbols} instruments ·{kind === "intraday" ? ` ${r.params.interval} bars,` : ""} horizons {r.params.horizons?.join(", ")}
              </option>
            ))}
          </select>
        </div>
      )}
      {runs.loading && !runs.data ? (
        <Loading />
      ) : !latestDone ? (
        !(running && kindOf(running) === kind) && (
          <Card>
            <Empty title={kind === "daily" ? "No validation has finished yet" : "No intraday validation has finished yet"} icon={<FlaskConical className="size-5" />}>
              {kind === "daily"
                ? "Start a run: it tests every model on the Nifty 50 at 1 to 30 days ahead. Until one finishes, treat every forecast as untested."
                : "Start a run: it tests every model a few bars ahead on 5-minute, 15-minute or hourly bars. Until one finishes, every intraday forecast is for study only."}
            </Empty>
          </Card>
        )
      ) : run.error ? (
        <ErrorNote message={run.error} onRetry={run.reload} />
      ) : !run.data?.report ? (
        <Loading label="Loading the report…" />
      ) : (
        <Report key={run.data.id} rep={run.data.report} run={run.data} />
      )}
    </div>
  );
}

function StartRun({ running, onStarted }: { running: boolean; onStarted: () => void }) {
  const { confirm, toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    const ok = await confirm({
      title: "Start a full validation run?",
      body: (
        <>
          It tests Kronos-mini and Chronos-2 (and the direction models) on all 50 Nifty stocks at 1, 3, 5, 10, 15 and 30 days ahead. On this machine it takes
          about 1–2 hours and keeps the finance models busy, so predictions are slower meanwhile.
        </>
      ),
      confirmLabel: "Start the run",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.startValidation({});
      toast("Validation started. Progress shows here; you can leave this page.", "ok");
      forget("validation:");
      onStarted();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="primary" icon={<Play className="size-4" />} busy={busy} disabled={running} onClick={start} title={running ? "A run is already going" : undefined}>
      {running ? "A run is in progress" : "Start a new run"}
    </Button>
  );
}

const INTERVAL_TEXT: Record<string, string> = {
  "5m": "5-minute bars: the last 60 days, 5 to 60 minutes ahead",
  "15m": "15-minute bars: the last 120 days, 15 minutes to 2 hours ahead",
  "1h": "hourly bars: the last year, 1 to 6 hours ahead",
};

function StartIntraday({ running, onStarted }: { running: boolean; onStarted: () => void }) {
  const { confirm, toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const [interval, setBar] = useState("15m");
  const start = async () => {
    const ok = await confirm({
      title: `Start an intraday validation on ${interval} bars?`,
      body: (
        <>
          It tests Kronos-mini and Chronos-2 (and the direction models) on the Nifty 50, Bank Nifty and eight large NSE stocks, using {INTERVAL_TEXT[interval]}. It takes about 10 minutes and
          keeps the finance models busy meanwhile.
        </>
      ),
      confirmLabel: "Start the run",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.startIntradayValidation({ interval });
      toast("Intraday validation started. Progress shows here; you can leave this page.", "ok");
      forget("validation:");
      onStarted();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={interval}
        onChange={(e) => setBar(e.target.value)}
        disabled={running || busy}
        aria-label="Bar size to test"
        className="h-9 rounded-lg border border-line bg-surface px-2.5 text-sm"
      >
        <option value="5m">5-minute bars</option>
        <option value="15m">15-minute bars</option>
        <option value="1h">Hourly bars</option>
      </select>
      <Button variant="primary" icon={<Play className="size-4" />} busy={busy} disabled={running} onClick={start} title={running ? "A run is already going" : undefined}>
        {running ? "A run is in progress" : "Start a new run"}
      </Button>
    </div>
  );
}

function RunningCard({ run }: { run: ValidationRun }) {
  const p = run.progress || {};
  const frac = p.total ? (p.done || 0) / p.total : 0;
  return (
    <Card className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <CircleDashed className="size-4 animate-spin text-accent" aria-hidden />
          Validation running since {dateTime(run.created_at)}
        </div>
        <span className="num text-sm text-ink-2">
          {p.scoring ? "Scoring the results…" : `${p.done || 0} of ${p.total || run.symbols} instruments${p.symbol ? ` · now ${shortSymbol(p.symbol)}` : ""}`} · {duration(p.seconds)}
        </span>
      </div>
      <div className="mt-3">
        <Meter value={frac} label="Validation progress" />
      </div>
    </Card>
  );
}

function findingKind(f: string): "proven" | "lead" | "warn" | "none" | "info" {
  if (/reliably better|a real edge/.test(f) && !/not reliably/.test(f)) return "proven";
  if (/lead to re-test/.test(f)) return "lead";
  if (/too narrow|more than chance/.test(f)) return "warn";
  if (/not reliably|no reliable edge|no more than chance/.test(f)) return "none";
  return "info";
}

/** How a horizon reads: "5 days", or for intraday bars "4 bars · 1 h". */
function horizonLabel(rep: ValidationReport, h: string): string {
  const it = rep.intraday;
  if (!it) return h === "1" ? "1 day" : `${h} days`;
  const mins = it.horizon_minutes[h] ?? Number(h) * it.bar_minutes;
  const span = mins >= 60 ? `${+(mins / 60).toFixed(1)} h` : `${mins} min`;
  return `${h} ${h === "1" ? "bar" : "bars"} · ${span}`;
}

const unitOf = (rep: ValidationReport) => (rep.intraday ? "bar(s)" : "day(s)");

function Report({ rep, run }: { rep: ValidationReport; run: ValidationRun }) {
  const hs = Object.keys(rep.horizons).sort((a, b) => Number(a) - Number(b));
  const [h, setH] = useState(hs.includes("5") ? "5" : hs[Math.min(1, hs.length - 1)]);
  const intraday = rep.intraday;
  const [tab, setTab] = useState<"models" | "conditions" | "stocks" | "findings">("models");
  const block = rep.horizons[h];
  const anyProven = rep.findings.some((f) => findingKind(f) === "proven");

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card>
          <div className="text-[13px] text-ink-2">Verdict</div>
          <div className="mt-1 flex items-center gap-2">
            {anyProven ? <CheckCircle2 className="size-5 text-up" /> : <AlertTriangle className="size-5 text-warn" />}
            <span className="text-base font-semibold">{anyProven ? "Some proven edge" : "No proven edge"}</span>
          </div>
          <div className="mt-1 text-xs text-ink-2">{anyProven ? "See the findings for where." : "No model reliably beat “no change”."}</div>
        </Card>
        <Card>
          <div className="text-[13px] text-ink-2">Tested</div>
          <div className="mt-1 text-xl font-semibold">
            {rep.data.symbols_used.length} instruments{intraday ? ` · ${intraday.interval}` : ""}
          </div>
          <div className="mt-1 text-xs text-ink-2">
            {intraday ? `${dateTime(rep.data.period.from)} to ${dateTime(rep.data.period.to)}` : `${day(rep.data.period.from)} to ${day(rep.data.period.to)}`}
          </div>
        </Card>
        <Card>
          <div className="text-[13px] text-ink-2">Forecasts scored</div>
          <div className="mt-1 text-xl font-semibold">{rep.data.forecasts.toLocaleString("en-IN")}</div>
          <div className="mt-1 text-xs text-ink-2">
            {rep.params.origins} cut-off {intraday ? "bars" : "dates"} per instrument
          </div>
        </Card>
        <Card>
          <div className="text-[13px] text-ink-2">Run</div>
          <div className="mt-1 text-xl font-semibold">{duration(rep.seconds)}</div>
          <div className="mt-1 text-xs text-ink-2">finished {dateTime(run.finished_at)}</div>
        </Card>
      </div>

      <Card pad={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-3">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "models", label: "Models" },
              { value: "conditions", label: intraday ? "Time of day" : "Market conditions" },
              { value: "stocks", label: "Per stock" },
              { value: "findings", label: "All findings" },
            ]}
          />
          {tab !== "findings" && (
            <Segmented size="sm" value={h} onChange={setH} label={intraday ? "Bars ahead" : "Days ahead"} options={hs.map((x) => ({ value: x, label: horizonLabel(rep, x) }))} />
          )}
        </div>
        <div className="p-5">
          {tab === "models" && <ModelsView rep={rep} h={h} />}
          {tab === "conditions" && <ConditionsView block={block} counts={rep.data.regime_counts} intraday={Boolean(intraday)} />}
          {tab === "stocks" && <StocksView rep={rep} h={h} />}
          {tab === "findings" && <Findings items={rep.findings} />}
        </div>
      </Card>

      <Card>
        <CardHeader title="How to read this" />
        <dl className="grid gap-x-8 gap-y-3 text-sm md:grid-cols-2">
          {howToRead(rep).map(([k, v]) => (
            <div key={k}>
              <dt className="font-medium text-ink">{k}</dt>
              <dd className="text-ink-2">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}

/** The report's own how_to_read is written for API readers (it names JSON fields); this is the same in plain words. */
function howToRead(rep: ValidationReport): [string, string][] {
  const p = rep.params as { cost_bps?: number; origins?: number };
  const it = rep.intraday;
  if (it)
    return [
      ["Bars ahead", `Each horizon is counted in ${it.interval} bars: 1 bar = ${it.bar_minutes} minutes. A forecast made near the close reaches into the next session.`],
      ["Price error vs “no change” (MASE)", "The model's average miss divided by the miss of guessing “the price stays where it is”. Below 1 is better; it counts only when the whole 95% interval is below 1."],
      ["Up/down calls (balanced accuracy)", "0.5 is a coin toss. A model has an edge only when the whole 95% interval is above 0.5."],
      ["Paper trading", `${p.cost_bps ?? 3} bps cost per side: hold for the horizon when the chance of a rise is 55% or more and the expected move beats the costs. Intraday moves are small, so costs eat most edges.`],
      ["Time of day", "Each cut-off is labelled by when the forecast is made: the opening hour, midday or the last hour of the session."],
      ["What the models see", "The bars in order under stand-in dates: price patterns only, not the time of day or the news."],
      ["Why “proven” is strict", "Every model is checked at every horizon, so about 1 check in 20 passes a 95% test by luck. It counts as proven only when it also passes at a neighbouring horizon."],
      ["Limits", `Only the last ${it.days} days (one market period), and the intervals assume different cut-offs are independent. A result can change in another market period.`],
    ];
  return [
    ["Price error vs “no change” (MASE)", "The model's average miss divided by the miss of simply guessing “the price stays where it is”. Below 1 is better than that guess; it counts only when the whole 95% interval is below 1."],
    ["Up/down calls (balanced accuracy)", "0.5 is a coin toss, whatever the mix of up and down days. A model has an edge only when the whole 95% interval is above 0.5."],
    ["Range holds", "How often the real close landed inside the model's 10–90% range. About 80% is right; much less means the model is too sure of itself."],
    ["Paper trading", `A simple rule, ${p.cost_bps ?? 10} bps cost per side: buy for the horizon when the chance of a rise is 55% or more and the expected move beats the costs. ▲ marks a model that beat simply holding over the same days.`],
    ["Why “proven” is strict", "Every model is checked at every horizon, so about 1 check in 20 passes a 95% test by luck. A result counts as proven only when the same model also passes at a neighbouring horizon; a single pass is a lead to re-test."],
    ["Per stock", `Each stock has only ${p.origins ?? 12} forecasts per model, so its intervals are wide. A stock counts as beaten only when its whole interval is below 1, and the page compares that count with what luck alone would give.`],
    ["Limits", "Only today's Nifty 50 members are tested (companies that dropped out are missing), and the intervals assume different cut-off dates are independent."],
  ];
}

function Findings({ items, filter, unit = "day(s)" }: { items: string[]; filter?: string; unit?: string }) {
  const list = filter ? items.filter((f) => f.startsWith(`${filter} ${unit}`)) : items;
  return (
    <ul className="space-y-2">
      {list.map((f, i) => {
        const k = findingKind(f);
        const Icon = k === "proven" ? CheckCircle2 : k === "lead" ? AlertTriangle : k === "warn" ? AlertTriangle : k === "none" ? MinusCircle : CircleDashed;
        return (
          <li key={i} className="flex gap-2.5 text-sm">
            <Icon className={cx("mt-0.5 size-4 shrink-0", k === "proven" ? "text-up" : k === "lead" || k === "warn" ? "text-warn" : "text-ink-3")} aria-hidden />
            <span>
              {k === "proven" && <Badge tone="up" className="mr-1.5">Proven</Badge>}
              {k === "lead" && <Badge tone="warn" className="mr-1.5">Lead to re-test</Badge>}
              {f}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function ModelsView({ rep, h }: { rep: ValidationReport; h: string }) {
  const ms = rep.horizons[h].models;
  const price = Object.entries(ms).filter(([m, s]) => s.mase !== undefined && m !== "random_walk");
  const rows = price
    .sort((a, b) => (a[1].mase ?? 9) - (b[1].mase ?? 9))
    .map(([m, s]) => ({ key: m, label: modelName(m) + (BASELINES.has(m) ? " · baseline" : ""), value: s.mase!, lo: s.mase_ci?.[0], hi: s.mase_ci?.[1], muted: BASELINES.has(m), note: `${s.n} forecasts` }));
  const cov = Object.entries(ms)
    .filter(([, s]) => s.coverage_80 !== undefined)
    .map(([m, s]) => ({ key: m, label: modelName(m) + (BASELINES.has(m) ? " · baseline" : ""), value: s.coverage_80!, muted: BASELINES.has(m) }));
  const dir = Object.entries(ms).filter(([m, s]) => s.balanced_accuracy !== undefined && !BASELINES.has(m));
  const dirRows = dir
    .sort((a, b) => (b[1].balanced_accuracy ?? 0) - (a[1].balanced_accuracy ?? 0))
    .map(([m, s]) => ({ key: m, label: modelName(m), value: s.balanced_accuracy!, lo: s.balanced_accuracy_ci?.[0], hi: s.balanced_accuracy_ci?.[1] }));
  return (
    <div className="space-y-8">
      <Findings items={rep.findings} filter={h} unit={unitOf(rep)} />
      <div className="grid gap-8 xl:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold">Price error vs “no change” (MASE)</h3>
          <p className="mb-3 text-xs text-ink-2">Below 1 beats “the price stays the same”. Bars are 95% intervals; a model is proven better only when its whole bar is left of the line.</p>
          <IntervalChart rows={rows} reference={1} refLabel="1 = as good as “no change”" cap={1.8} />
        </div>
        <div>
          <h3 className="text-sm font-semibold">Up/down calls (balanced accuracy)</h3>
          <p className="mb-3 text-xs text-ink-2">0.5 is a coin toss whatever the mix of up and down days. Proven only when the whole bar is right of the line.</p>
          <IntervalChart rows={dirRows} reference={0.5} refLabel="0.5 = coin toss" format={(x) => x.toFixed(3)} cap={1} />
        </div>
      </div>
      <div className="grid gap-8 xl:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold">Does the 10–90% range hold the real close?</h3>
          <p className="mb-3 text-xs text-ink-2">It should hold it 80% of the time; much less means the range is too narrow.</p>
          <TargetBars rows={cov} target={0.8} targetLabel="80% target" />
        </div>
        <div>
          <h3 className="text-sm font-semibold">Paper trading after costs</h3>
          <p className="mb-3 text-xs text-ink-2">Hold for the horizon when the chance of a rise is 55%+ and the expected move beats the costs ({rep.params.cost_bps} bps per side). ▲ = beat simply holding over the same days.</p>
          <ScoreTable rep={rep} h={h} trading />
        </div>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold">Every score</h3>
        <ScoreTable rep={rep} h={h} />
      </div>
    </div>
  );
}

function ScoreTable({ rep, h, trading }: { rep: ValidationReport; h: string; trading?: boolean }) {
  const ms = Object.entries(rep.horizons[h].models);
  const ci = (c?: [number, number] | null) => (c ? `${c[0].toFixed(2)}–${c[1].toFixed(2)}` : "");
  return (
    <div className="table-wrap rounded-lg border border-line">
      <table className="w-full text-left text-[13px]">
        <thead className="bg-surface-2 text-xs text-ink-2">
          {trading ? (
            <tr>
              <th className="px-3 py-2 font-medium">Model</th>
              <th className="px-3 py-2 text-right font-medium">Trades</th>
              <th className="px-3 py-2 text-right font-medium">Net per trade</th>
              <th className="px-3 py-2 text-right font-medium">Always holding</th>
              <th className="px-3 py-2 text-right font-medium">Wins</th>
              <th className="px-3 py-2 text-right font-medium">Biggest fall</th>
            </tr>
          ) : (
            <tr>
              <th className="px-3 py-2 font-medium">Model</th>
              <th className="px-3 py-2 text-right font-medium">Forecasts</th>
              <th className="px-3 py-2 text-right font-medium">Avg error</th>
              <th className="px-3 py-2 text-right font-medium">MASE (95%)</th>
              <th className="px-3 py-2 text-right font-medium">Range holds</th>
              <th className="px-3 py-2 text-right font-medium">Bal. accuracy (95%)</th>
              <th className="px-3 py-2 text-right font-medium">Brier</th>
              <th className="px-3 py-2 text-right font-medium">Sharpe</th>
            </tr>
          )}
        </thead>
        <tbody className="num">
          {ms
            .filter(([, s]) => !trading || s.trading)
            .map(([m, s]) =>
              trading ? (
                <tr key={m} className="border-t border-line">
                  <td className="px-3 py-2 font-medium">{modelName(m)}</td>
                  <td className="px-3 py-2 text-right">{s.trading!.trades}</td>
                  {(() => {
                    const beats = s.trading!.avg_net_return_pct !== null && (s.trading!.avg_net_return_pct ?? 0) > (s.trading!.always_long_avg_net_return_pct ?? 0);
                    return (
                      <td className={cx("px-3 py-2 text-right", beats && "text-up")} title={beats ? "Beat simply holding over the same days" : undefined}>
                        {beats && <span aria-label="beat holding">▲ </span>}
                        {s.trading!.avg_net_return_pct !== null ? `${num(s.trading!.avg_net_return_pct, 2)}%` : "—"}
                      </td>
                    );
                  })()}
                  <td className="px-3 py-2 text-right text-ink-2">{s.trading!.always_long_avg_net_return_pct !== null ? `${num(s.trading!.always_long_avg_net_return_pct, 2)}%` : "—"}</td>
                  <td className="px-3 py-2 text-right">{s.trading!.win_rate !== null ? pct(s.trading!.win_rate, 0) : "—"}</td>
                  <td className="px-3 py-2 text-right">{s.trading!.max_drawdown !== null ? pct(s.trading!.max_drawdown, 0) : "—"}</td>
                </tr>
              ) : (
                <tr key={m} className="border-t border-line">
                  <td className={cx("px-3 py-2 font-medium", BASELINES.has(m) && "text-ink-2")}>{modelName(m)}</td>
                  <td className="px-3 py-2 text-right">{s.n.toLocaleString("en-IN")}</td>
                  <td className="px-3 py-2 text-right">{s.mae_pct !== undefined ? `${num(s.mae_pct, 2)}%` : "—"}</td>
                  <td className="px-3 py-2 text-right">
                    {s.mase !== undefined ? s.mase.toFixed(3) : "—"} <span className="text-ink-3">{ci(s.mase_ci)}</span>
                  </td>
                  <td className="px-3 py-2 text-right">{s.coverage_80 !== undefined ? pct(s.coverage_80, 0) : "—"}</td>
                  <td className="px-3 py-2 text-right">
                    {s.balanced_accuracy !== undefined ? s.balanced_accuracy.toFixed(3) : "—"} <span className="text-ink-3">{ci(s.balanced_accuracy_ci)}</span>
                  </td>
                  <td className="px-3 py-2 text-right">{s.brier !== undefined ? s.brier.toFixed(3) : "—"}</td>
                  <td className="px-3 py-2 text-right">{s.trading?.sharpe ?? "—"}</td>
                </tr>
              ),
            )}
        </tbody>
      </table>
    </div>
  );
}

function ConditionsView({ block, counts, intraday }: { block: ValidationReport["horizons"][string]; counts: Record<string, number>; intraday?: boolean }) {
  const regimes = Object.keys(block.by_regime);
  const models = Array.from(new Set(regimes.flatMap((r) => Object.keys(block.by_regime[r])))).filter((m) => regimes.some((r) => block.by_regime[r][m]?.mase !== undefined) && m !== "random_walk");
  return (
    <div>
      {intraday ? (
        <Notice className="mb-4">
          Each cut-off is labelled by when the forecast is made: the session's <b>opening hour</b> (9:15–10:15), <b>midday</b>, or its <b>last hour</b> (14:30–15:30). Each cell is
          the error vs “no change” (below 1 is better); each rests on a few hundred forecasts at most, so small differences are noise.
        </Notice>
      ) : (
      <Notice className="mb-4">
        Each cut-off date is labelled from the Nifty 50: <b>volatile</b> when its 20-day volatility is above 1.4 × its 2-year median, else <b>bullish</b> or <b>bearish</b> when the
        60-day return is above +5% or below −5%, else <b>sideways</b>. Each cell is the error vs “no change” (below 1 is better); each rests on a few hundred forecasts at most, so
        small differences are noise.
      </Notice>
      )}
      <div className="table-wrap rounded-lg border border-line">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-2 text-xs text-ink-2">
            <tr>
              <th className="px-3 py-2 font-medium">Model</th>
              {regimes.map((r) => (
                <th key={r} className="px-3 py-2 text-right font-medium capitalize">
                  {r} <span className="font-normal text-ink-3">({counts[r] ?? "?"} {intraday ? "cut-offs" : "dates"})</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="num">
            {models.map((m) => (
              <tr key={m} className="border-t border-line">
                <td className={cx("px-3 py-2 font-medium", BASELINES.has(m) && "text-ink-2")}>{modelName(m)}</td>
                {regimes.map((r) => {
                  const v = block.by_regime[r][m]?.mase;
                  return (
                    <td key={r} className={cx("px-3 py-2 text-right", v !== undefined && v < 1 ? "font-semibold text-ink" : "text-ink-2")}>
                      {v !== undefined ? v.toFixed(3) : "—"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StocksView({ rep, h }: { rep: ValidationReport; h: string }) {
  const [q, setQ] = useState("");
  const [onlyWins, setOnlyWins] = useState(false);
  const rows = useMemo(
    () =>
      Object.entries(rep.by_symbol)
        .map(([sym, hs]) => ({ sym, x: hs[h] }))
        .filter((r) => r.x && (!q || r.sym.toLowerCase().includes(q.toLowerCase())) && (!onlyWins || r.x.beats_random_walk))
        .sort((a, b) => a.sym.localeCompare(b.sym)),
    [rep, h, q, onlyWins],
  );
  const line = rep.findings.find((f) => f.startsWith(`${h} ${unitOf(rep)}, per instrument`));
  return (
    <div>
      {line && <Notice className="mb-4">{line}</Notice>}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter stocks" aria-label="Filter stocks" className="h-9 w-56 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm focus:border-accent focus:outline-none" />
        </div>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={onlyWins} onChange={(e) => setOnlyWins(e.target.checked)} />
          Only where a model beats “no change”
        </label>
      </div>
      <div className="table-wrap rounded-lg border border-line">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-2 text-xs text-ink-2">
            <tr>
              <th className="px-3 py-2 font-medium">Stock</th>
              <th className="px-3 py-2 font-medium">Lowest error</th>
              <th className="px-3 py-2 text-right font-medium">MASE</th>
              <th className="px-3 py-2 text-right font-medium">95% interval</th>
              <th className="px-3 py-2 font-medium">Beats “no change”?</th>
              <th className="px-3 py-2 font-medium">Best up/down model</th>
              <th className="px-3 py-2 text-right font-medium">Its accuracy</th>
            </tr>
          </thead>
          <tbody className="num">
            {rows.map(({ sym, x }) => {
              const best = x.best_price_model ? x.models[x.best_price_model] : undefined;
              const dir = x.best_direction_model ? x.models[x.best_direction_model] : undefined;
              return (
                <tr key={sym} className="border-t border-line">
                  <td className="px-3 py-2">
                    <Link to={`/instrument/${encodeURIComponent(sym)}`} className="font-medium text-ink hover:text-accent">
                      {shortSymbol(sym)}
                    </Link>
                  </td>
                  <td className="px-3 py-2">{x.best_price_model ? modelName(x.best_price_model) : "—"}</td>
                  <td className="px-3 py-2 text-right">{best?.mase != null ? best.mase.toFixed(3) : "—"}</td>
                  <td className="px-3 py-2 text-right text-ink-2">{best?.mase_ci ? `${best.mase_ci[0].toFixed(2)} – ${best.mase_ci[1].toFixed(2)}` : "too few"}</td>
                  <td className="px-3 py-2">{x.beats_random_walk ? <Badge tone="up">✓ Yes</Badge> : <Badge>✗ Not proven</Badge>}</td>
                  <td className="px-3 py-2">{x.best_direction_model ? modelName(x.best_direction_model) : "—"}</td>
                  <td className="px-3 py-2 text-right">{dir?.balanced_accuracy != null ? dir.balanced_accuracy.toFixed(3) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <div className="px-3 py-8 text-center text-sm text-ink-2">No stock matches.</div>}
      </div>
    </div>
  );
}
