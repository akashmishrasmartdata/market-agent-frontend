import { AlertTriangle, CheckCircle2, CircleDashed, Server, XCircle } from "lucide-react";
import { Badge, Card, CardHeader, ErrorNote, Loading, Notice, PageHeader, Row, cx } from "../components/ui";
import { api } from "../lib/api";
import { modelName } from "../lib/format";
import { useApi } from "../lib/hooks";

const TASKS: Record<string, string> = {
  "price-forecast": "Price forecast",
  direction: "Up / down probability",
  sentiment: "News sentiment",
  "financial-llm": "Financial language model",
};

export default function System() {
  const health = useApi(api.health, []);
  const models = useApi(api.models, []);
  const h = health.data;
  return (
    <div>
      <PageHeader title="System" subtitle="The services behind the dashboard and the finance models the agents use. These models serve only this system, never the main orchestration." />
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Services" icon={<Server className="size-4" />} />
          {health.error ? (
            <ErrorNote message={health.error} onRetry={health.reload} />
          ) : !h ? (
            <Loading />
          ) : (
            <>
              <Row label="Backend">
                <Status ok={h.ok} text={h.ok ? `Running v${h.version}` : "Problem"} />
              </Row>
              <Row label="Database">
                <Status ok={h.database === "ok"} text={h.database === "ok" ? "Connected" : h.database} />
              </Row>
              <Row label="ML server (finance models)">
                <Status ok={Boolean(h.ml_server?.reachable)} text={h.ml_server?.reachable ? `Reachable${h.ml_server.version ? ` v${String(h.ml_server.version)}` : ""}` : `Not reachable${h.ml_server?.error ? ` (${String(h.ml_server.error)})` : ""}`} />
              </Row>
              <Row label="Market data">
                {h.market_data ? (
                  <span className="text-right" title={h.market_data.covers}>
                    <Status
                      ok={h.market_data.ok !== false}
                      text={
                        h.market_data.provider === "upstox"
                          ? h.market_data.ok !== false
                            ? "Upstox (NSE, BSE, MCX, NSE currency; live) + Yahoo company facts"
                            : `Upstox failing, Yahoo in use: ${h.market_data.error || ""}`
                          : "Yahoo Finance (no MCX)"
                      }
                    />
                  </span>
                ) : (
                  "—"
                )}
              </Row>
              <Row label="AI model (agents)">{h.llm?.model ? `${String(h.llm.model)} · ${String(h.llm.provider)}` : "—"}</Row>
              <Row label="Scheduler">
                <Status ok={h.scheduler} text={h.scheduler ? "Running" : "Off"} neutral={!h.scheduler} />
              </Row>
              <Row label="Trading">
                <Badge tone="up">Paper only</Badge>
              </Row>
              {h.paper_run_watch && (
                <Row
                  label="Session watch"
                  hint={
                    h.paper_run_watch.channels.length
                      ? `Alerts also go to ${h.paper_run_watch.channels.join(", ")}`
                      : "Alerts reach this dashboard only: set up Telegram or email in the backend's environment to get them away from it"
                  }
                >
                  <Status
                    ok={h.paper_run_watch.on && !h.paper_run_watch.problems.length}
                    neutral={!h.paper_run_watch.on}
                    text={
                      !h.paper_run_watch.on
                        ? "Off"
                        : h.paper_run_watch.problems.length
                          ? h.paper_run_watch.problems.map((p) => `${p.kind} since ${p.since}`).join(", ")
                          : "Watching the running traders"
                    }
                  />
                </Row>
              )}
            </>
          )}
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Finance models" subtitle="Hosted on the SmartAgentic ML Server" />
          {models.error ? (
            <ErrorNote message={models.error} onRetry={models.reload} />
          ) : !models.data ? (
            <Loading />
          ) : (
            <div className="table-wrap rounded-lg border border-line">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-2 text-xs text-ink-2">
                  <tr>
                    <th className="px-3 py-2 font-medium">Model</th>
                    <th className="px-3 py-2 font-medium">Does</th>
                    <th className="px-3 py-2 font-medium">Reads</th>
                    <th className="px-3 py-2 font-medium">Licence</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {models.data.models.map((m) => (
                    <tr key={m.name} className="border-t border-line align-top">
                      <td className="px-3 py-2.5">
                        <div className="font-medium">{modelName(m.name)}</div>
                        <div className="text-xs text-ink-3">
                          {m.params ? `${m.params} parameters` : m.shared ? "shared pre-trained forecaster" : m.trained || ""}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">{TASKS[m.task] || m.task}</td>
                      <td className="px-3 py-2.5 text-ink-2">{m.reads ? m.reads.replace(/->/g, "→") : "—"}</td>
                      <td className="px-3 py-2.5">
                        {m.license || "—"}
                        {m.non_commercial && (
                          <div className="mt-1">
                            <Badge tone="warn">
                              <AlertTriangle className="size-3" /> Non-commercial
                            </Badge>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <ModelStatus status={m.status} error={m.error} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Notice className="mt-4">
            FinBERT's weights are for non-commercial use only. Before commercial use, switch it off on the ML server (<code className="font-mono text-xs">FINBERT_ENABLED=off</code>);
            the AI model then scores the headlines.
          </Notice>
        </Card>
      </div>
    </div>
  );
}

function Status({ ok, text, neutral }: { ok: boolean; text: string; neutral?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5", neutral ? "text-ink-2" : ok ? "text-up" : "text-down")}>
      {neutral ? <CircleDashed className="size-3.5" /> : ok ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
      {text}
    </span>
  );
}

function ModelStatus({ status, error }: { status: string; error?: string | null }) {
  const s = status.toLowerCase();
  const label = { ready: "Ready", loading: "Loading", on_demand: "Loads when first used", not_hosted: "Not hosted", disabled: "Off", failed: "Failed" }[s] || status;
  const tone = s === "ready" ? "up" : s === "failed" ? "down" : s === "loading" || s === "on_demand" ? "accent" : "neutral";
  return (
    <div>
      <Badge tone={tone}>{label}</Badge>
      {error && <div className="mt-1 max-w-[260px] text-xs text-ink-3">{error}</div>}
    </div>
  );
}
