// Strategy research: ATPS v1.0 loses on real bars, so the research searches for a better version (v1.1) and proves it
// with gates before it may trade. Autonomous trading stays off until a version passed the research, a shadow paper test
// and the owner's approval. This page shows where each ATPS strategy stands, starts a research run, opens its report,
// and takes the owner's approve / reject / rollback (each confirmed first).
import { Microscope, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AuditTable, RunControl, RunsTable, StrategyCard, kindLabel } from "../components/research";
import { ReportView } from "../components/researchReport";
import { Button, Card, Empty, ErrorNote, Loading, Notice, PageHeader } from "../components/ui";
import { useApi, useEvery } from "../lib/hooks";
import { researchApi } from "../lib/research";
import type { ResearchState } from "../lib/research";

export default function Research() {
  const v = useApi(() => researchApi.state(), []);
  const d = v.data;
  const running = d?.status.state === "running";
  // While a run goes, its progress every 4 s; otherwise the shadow paper's daily step and others' decisions every minute.
  useEvery(v.refresh, running ? 4_000 : 60_000);
  const [params, setParams] = useSearchParams();
  const rid = params.get("run") || d?.runs[0]?.id || null;
  const reportRef = useRef<HTMLDivElement>(null);
  const open = (id: string) => {
    setParams({ run: id });
    window.setTimeout(() => reportRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Strategy research"
        subtitle="ATPS v1.0 loses money on real bars. The research looks for a better version, proves it with gates on sessions it never saw, then a shadow paper test and your approval. What trades is what you switch on on the Strategies page."
        right={
          <div className="flex gap-2">
            <Button icon={<RefreshCw className="size-4" />} onClick={v.refresh} aria-label="Refresh">
              Refresh
            </Button>
            <Link to="/strategies">
              <Button>Strategies</Button>
            </Link>
            <Link to="/autotrader">
              <Button>Auto trader</Button>
            </Link>
          </div>
        }
      />
      {v.loading && !d && <Loading />}
      {v.error && <ErrorNote message={v.error} onRetry={v.reload} />}
      {d && (
        <>
          <AutonomousBanner d={d} />
          <div className="grid gap-5 xl:grid-cols-2">
            {d.strategies.map((s) => (
              <StrategyCard key={s.strategy} s={s} acceptance={d.acceptance} onOpenRun={open} onChanged={v.refresh} />
            ))}
          </div>
          {!d.strategies.length && (
            <Card>
              <Empty title="No ATPS strategy on this server" icon={<Microscope className="size-5" />}>
                The research works on the two built-in ATPS strategies (stocks and index). Check the Strategies page.
              </Empty>
            </Card>
          )}
          <RunControl status={d.status} acceptance={d.acceptance} onStarted={v.refresh} onOpenRun={open} />
          <RunsTable runs={d.runs} selected={rid} onOpen={open} />
          <div ref={reportRef} className="scroll-mt-20">
            {rid && <ReportView rid={rid} acceptance={d.acceptance} />}
          </div>
          <AuditTable rows={d.audit} strategies={d.strategies} />
        </>
      )}
    </div>
  );
}

function AutonomousBanner({ d }: { d: ResearchState }) {
  const a = d.autonomous;
  // What trades is what the owner switched on (Strategies page): switching a strategy on is the approval.
  if (a.switched_on)
    return (
      <Notice tone={a.switched_on.length ? "accent" : "warn"} icon={a.switched_on.length ? <ShieldCheck className="size-4" /> : <ShieldAlert className="size-4" />}>
        <div className="font-medium">
          {a.switched_on.length ? `Trading only the strategies switched on: ${a.switched_on.map((x) => x.name).join(", ")}.` : "No strategy is switched on: no new trades."}
        </div>
        <div className="mt-0.5 text-ink-2">
          The traders take trades only from the strategies you switch on, on the{" "}
          <Link to="/strategies" className="font-medium underline">
            Strategies page
          </Link>
          . The research below looks for a better ATPS version; one you approve becomes its next version.
        </div>
      </Notice>
    );
  if (a.gate_on && !a.any_validated)
    return (
      <Notice tone="warn" icon={<ShieldAlert className="size-4" />}>
        <div className="font-medium">Autonomous trading is off: no validated strategy.</div>
        <div className="mt-0.5 text-ink-2">
          No ATPS version has passed the research, the shadow paper test and your approval, so the traders open no new trades on their own. Replays of past days
          still work. Run the research below; a candidate that passes every gate goes to the shadow paper test, then to you.
        </div>
      </Notice>
    );
  if (a.gate_on)
    return (
      <Notice tone="up" icon={<ShieldCheck className="size-4" />}>
        <span className="font-medium">Autonomous trading is on for the validated version only: </span>
        {d.strategies
          .filter((s) => s.validated)
          .map((s) => `${kindLabel(s.kind)} (ATPS v${s.label || "?"}, version ${s.version ?? "—"})`)
          .join("; ")}
        . {d.strategies.some((s) => !s.validated) && "The other strategy opens no new trades until a version of it is approved."}
      </Notice>
    );
  return (
    <Notice icon={<ShieldCheck className="size-4" />}>
      {a.note ? `${a.note.charAt(0).toUpperCase()}${a.note.slice(1)}.` : "The validation gate is off on this server."} Every version of ATPS trades, validated or not.
    </Notice>
  );
}
