// Extended live paper trading's API and types (Backend app/trading/paperrun.py): a paper run with its pass marks set
// before any result, each session's health minute by minute, the replay check of each session and the scorecard.

import { http } from "./api";

const { get, post } = http;

export type RunSettings = { sessions: number; min_trades: number; min_uptime_pct: number; note?: string };

export type Fingerprint = {
  digest: string;
  summary: { capital: number | null; risk_per_trade_pct: number | null; strategies_on: number; use_models: boolean | null; unvalidated: string | null; llm_mode: string | null };
};

export type PaperRun = RunSettings & {
  id: string;
  agent_id: string;
  agent: string;
  status: "running" | "done" | "ended";
  started_at: number;
  first_day: string;
  capital: number | null;
  max_drawdown_pct: number | null;
  fingerprint: Fingerprint;
  ended_at: number | null;
  end_reason: string | null;
};

export type HealthSpan = { kind: "data" | "stuck" | "down"; from: string; to: string; minutes: number; why: string | null; positions_without_price: number };

export type HealthSummary = {
  minutes: number;
  ok: number;
  data_gap: number;
  stuck: number;
  not_watched: number;
  uptime_pct: number | null;
  blind_minutes: number;
  spans: HealthSpan[];
};

export type ReplayCheck = {
  status: "running" | "done" | "failed" | "skipped";
  replay?: string;
  verdict?: "close" | "differs" | "no_live";
  why?: string | null;
  summary?: { live_trades: number; replay_trades: number; matched: number; only_live: number; only_replay: number; agreement: number | null; avg_r_diff: number | null };
};

export type RunSession = {
  day: string;
  state: "done" | "in session" | "to come";
  watched: boolean | null;
  health: HealthSummary | null;
  starts: string[];
  trades: number;
  net: number;
  avg_r: number | null;
  with_gaps: number;
  price_pending: number;
  regime: string | null;
  check: ReplayCheck | null;
};

export type Outcome = { trades: number; avg_r: number | null; win_rate: number | null; ci90: [number | null, number | null] };

export type RunVerdict = "too_early" | "losing" | "edge" | "no_edge_yet" | "pass" | "fail" | "inconclusive";

export type Scorecard = {
  run: PaperRun | null;
  past: PaperRun[];
  progress?: { sessions_done: number; sessions: number; trades: number; min_trades: number; watched_sessions: number; uptime_pct: number | null };
  verdict?: RunVerdict;
  why?: string;
  results?: {
    clean: Outcome;
    all_priced: Outcome;
    with_gaps: number;
    price_pending: number;
    net: number;
    return_pct: number;
    charges: number;
    profit_factor: number | null;
    drawdown: { rupees: number; pct: number | null };
    trades_needed: number | null;
    edge_r: number;
  };
  by_strategy?: (Outcome & { strategy: string })[];
  by_regime?: (Outcome & { regime: string })[];
  replay_check?: { days: number; median_agreement: number | null; close: number; differs: number };
  sessions?: RunSession[];
  changes?: { day: string; what: string[] }[];
  storage_warning?: string | null;
};

export type SessionHealth = {
  day: string;
  open: string;
  close: string;
  minutes: string; // one letter a minute: o watched with prices, d no quotes, s the trader stuck, - not watched
  upto: number | null;
  summary: HealthSummary;
  starts: string[];
  final: boolean;
};

export const paperRunApi = {
  view: (agentId: string) => get<Scorecard>(`/v1/trading/agents/${agentId}/run`),
  start: (agentId: string, s: RunSettings) => post<Scorecard>(`/v1/trading/agents/${agentId}/run`, s),
  end: (agentId: string) => post<Scorecard>(`/v1/trading/agents/${agentId}/run/end`),
  health: (agentId: string, day?: string) => get<{ health: SessionHealth | null }>(`/v1/trading/agents/${agentId}/health${day ? `?day=${day}` : ""}`),
};
