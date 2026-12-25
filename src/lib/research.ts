// Strategy research for ATPS v1.1 (Backend app/trading/discovery.py): the search for a better version of the single
// strategy, its gates, the shadow paper test and the owner's approval or rollback. Reports from older runs, and runs
// that ended in NO VALID STRATEGY, lack parts: every field past the run's identity is optional here.

import { http } from "./api";

const { get, post } = http;

export type ResearchKind = "stocks" | "index";
export type Ci = [number | null, number | null];

/** The numbers inside every metrics dict (discovery.metrics, plus evaluate()'s extras). */
export type ResearchMetrics = {
  trades?: number;
  sessions?: number;
  trades_per_day?: number;
  win_rate?: number | null;
  avg_r?: number | null;
  median_r?: number | null;
  avg_r_ci90?: Ci;
  avg_gross_r?: number | null;
  cost_r?: number | null;
  profit_factor?: number | null;
  net_rupees?: number | null;
  return_pct?: number | null;
  sharpe?: number | null;
  max_dd_pct?: number | null;
  compounding_dd_pct?: number | null;
  daily_sharpe?: number | null;
  signals?: number;
  refused?: Record<string, number>;
  suspended_on?: string | null;
  error?: string;
};

export type Effect = { avg_r_diff?: number | null; diff_ci90?: Ci; verdict?: string };

export type BreakdownRow = { group: string; trades: number; win_rate?: number | null; avg_r?: number | null; profit_factor?: number | null };
export const BREAKDOWN_DIMS = ["regime", "side", "time", "month", "weekday", "volatility"] as const;
export type BreakdownDim = (typeof BREAKDOWN_DIMS)[number];
export type Breakdown = Partial<Record<BreakdownDim, BreakdownRow[]>> & { stop_pct_cuts?: number[] };

export type RandomBaseline = {
  runs?: number;
  rows?: { avg_r?: number | null; sharpe?: number | null; trades?: number; profit_factor?: number | null }[];
  avg_r_median?: number | null;
  avg_r_p95?: number | null;
  sharpe_p95?: number | null;
};

export type Params = Record<string, string | number | boolean | null>;

export type AblationRow = ResearchMetrics & { key: string; label: string; params?: Params; vs_ema?: Effect; vs_ema_volume?: Effect };
export type LeaveOneOutRow = ResearchMetrics & { without: string; params?: Params; against?: string; full_vs_without?: Effect; keep?: boolean };
export type ReportedOnlyRow = ResearchMetrics & { label: string; params?: Params };

export type Ablation = { tests?: AblationRow[]; leave_one_out?: LeaveOneOutRow[]; reported_only?: ReportedOnlyRow[]; removal_candidates?: string[] };

export type SearchTrial = { trial: number; objective: number; params?: Params; trades?: number; avg_r?: number | null; profit_factor?: number | null; sharpe?: number | null; win_rate?: number | null };

export type SearchReport = {
  sampler?: string;
  trials?: number;
  distinct?: number;
  objective?: string;
  space?: Record<string, (string | number | boolean | null)[]>;
  quality_choices?: (number | null)[];
  all?: SearchTrial[];
  positive_share?: number | null;
  minimum_trades?: { train?: number; valid?: number; oos?: number };
};

export type ValidationRow = { trial?: number; params?: Params; changes?: string[]; train?: ResearchMetrics; valid?: ResearchMetrics; passed?: boolean; why?: string };

export type WalkFold = {
  fold: number;
  train_to?: string;
  test?: [string, string];
  params?: Params | null;
  train_sharpe?: number | null;
  test_metrics?: ResearchMetrics | null;
  note?: string;
};

export type WalkForward = { folds?: WalkFold[]; positive?: number; of?: number; trials_per_fold?: number; efficiency?: number | null };

export type StabilityRow = { change: string; avg_r?: number | null; sharpe?: number | null; trades?: number; holds?: boolean };

export type DeflatedSharpe = {
  probability?: number | null;
  trials?: number;
  expected_best_by_luck?: number;
  daily_sharpe?: number;
  skew?: number;
  kurtosis?: number;
  sessions?: number;
  note?: string;
};

export type Consistency = { folds?: { fold: number; trades: number; avg_r: number; win_rate: number }[]; positive?: number | null; consistent?: boolean; note?: string };

export type Candidate = {
  params?: Params;
  changes?: string[];
  definition?: Record<string, unknown>;
  train?: ResearchMetrics;
  valid?: ResearchMetrics;
  pre_oos?: ResearchMetrics;
  oos?: ResearchMetrics;
  whole?: ResearchMetrics;
  random_oos?: RandomBaseline;
  stress?: { slippage_x2?: ResearchMetrics; slippage_x3?: ResearchMetrics; charges_x1_5?: ResearchMetrics };
  stability?: { rows?: StabilityRow[]; share?: number | null };
  deflated_sharpe?: DeflatedSharpe;
  leakage?: { ok?: boolean | null; checked?: number; leaks?: unknown[] };
  regimes?: Breakdown;
  violations?: string[];
  consistency?: Consistency;
};

export type Gate = { key: string; label: string; value: unknown; value_text?: string; target: string; passed: boolean };

export type AiModelRow = {
  model: string;
  answers?: number;
  coverage?: number;
  direction_hit_rate?: number | null;
  auc_win?: number | null;
  kept?: number;
  dropped?: number;
  avg_r_all?: number | null;
  avg_r_kept?: number | null;
  avg_r_dropped?: number | null;
  kept_vs_dropped?: Effect;
  verdict?: string;
};

export type AiConsensus = {
  weights?: Record<string, number>;
  train_hit_rates?: Record<string, number | null>;
  trades?: number;
  kept?: number | null;
  avg_r_all?: number | null;
  avg_r_kept?: number | null;
  avg_r_dropped?: number | null;
  kept_vs_dropped?: Effect;
  verdict?: string;
};

export type AiReport = {
  ran?: boolean;
  note?: string;
  base_trades?: number;
  ahead_bars?: number;
  until?: string | null;
  models?: AiModelRow[];
  consensus?: AiConsensus | null;
  equal_weights?: AiConsensus | null;
  how_made?: Record<string, unknown>;
  consensus_note?: string;
  news?: string;
};

export type Split = { from?: string | null; to?: string | null; count?: number };

export type ResearchData = {
  sessions?: number;
  from?: string;
  to?: string;
  split?: { train?: Split; valid?: Split; oos?: Split };
  instruments?: string[];
  entry_charts?: string[];
  problems?: string[];
  costs?: string;
  risk?: Record<string, number | boolean | null>;
  limits?: string[];
};

export type Verdict = "candidate" | "no_valid_strategy";

export type ResearchReport = {
  id: string;
  kind?: ResearchKind;
  strategy?: string;
  made_at?: number;
  verdict?: Verdict | null;
  source?: string;
  summary?: string[];
  data?: ResearchData;
  baseline?: { pre_oos?: ResearchMetrics; oos?: ResearchMetrics; regimes?: Breakdown; violations?: string[]; random_pre_oos?: RandomBaseline; random_oos?: RandomBaseline };
  ablation?: Ablation;
  search?: SearchReport;
  validation?: ValidationRow[];
  walk_forward?: WalkForward;
  candidate?: Candidate | null;
  gates?: Gate[];
  ai?: AiReport;
  seconds?: number;
};

/** A run's line in the list (discovery.summary_of). */
export type RunSummary = {
  id: string;
  kind?: ResearchKind;
  made_at?: number;
  verdict?: Verdict | null;
  summary?: string;
  trials?: number | null;
  sessions?: number | null;
  baseline_oos_avg_r?: number | null;
  candidate_oos_avg_r?: number | null;
  gates_passed?: number;
  gates?: number;
  source?: string | null;
};

export type ResearchStatus = {
  state: "idle" | "running" | "done" | "cancelled" | "failed";
  kind?: ResearchKind;
  started_at?: number;
  finished_at?: number;
  progress?: number;
  step?: string;
  by?: string | null;
  run?: string;
  verdict?: Verdict;
  error?: string;
};

export type Stage = "shadow" | "awaiting_approval" | "approved" | "rejected" | "failed_shadow" | "rolled_back";

export type ShadowTrade = { symbol?: string; side?: string; r?: number | null; net?: number | null; entry_time?: number; exit_time?: number; reason?: string };

export type ShadowVerdict = {
  state: "waiting" | "passed" | "failed";
  why?: string;
  sessions?: number;
  trades?: number;
  avg_r?: number | null;
  active_trades?: number;
  active_avg_r?: number | null;
  profit_factor?: number | null;
};

export type ApprovedVersion = { version?: number; label?: string; run?: string; from?: number; at?: number; by?: string; previous?: ApprovedVersion | null; restored_from?: number };

export type Pipeline = {
  strategy?: string;
  run?: string;
  stage?: Stage;
  at?: number;
  label?: string;
  definition?: Record<string, unknown>;
  changes?: string[];
  base_version?: number | null;
  oos?: ResearchMetrics;
  shadow?: { days?: string[]; candidate?: ShadowTrade[]; active?: ShadowTrade[]; verdict?: ShadowVerdict };
  history?: { at: number; stage: Stage | string; why?: string }[];
  superseded?: { run?: string; at?: number }[];
  approved?: ApprovedVersion;
};

export type ResearchStrategy = {
  kind: ResearchKind;
  strategy: string;
  name: string;
  version: number | null;
  label: string | null;
  validated: boolean;
  pipeline: Pipeline | null;
};

export type AuditRow = { at: number; what: string; strategy?: string | null; by?: string | null; run?: string; verdict?: string; version?: number; from?: number };

export type Acceptance = {
  pf?: number;
  max_dd_pct?: number;
  sharpe?: number;
  min_oos_trades?: number;
  stable_share?: number;
  dsr?: number;
  shadow_sessions?: number;
  shadow_trades?: number;
};

export type ResearchState = {
  status: ResearchStatus;
  strategies: ResearchStrategy[];
  runs: RunSummary[];
  audit: AuditRow[];
  autonomous: { gate_on: boolean; any_validated: boolean; note: string; switched_on?: { id: string; name: string }[] };
  acceptance: Acceptance;
};

export type ResearchDecision = { by?: string; note?: string };

const sidPath = (sid: string) => `/v1/trading/research/${encodeURIComponent(sid)}`;

export const researchApi = {
  state: () => get<ResearchState>("/v1/trading/research"),
  report: (rid: string) => get<ResearchReport>(`/v1/trading/research/runs/${encodeURIComponent(rid)}`),
  run: (body: { kind: ResearchKind; trials?: number; days?: number }) => post<ResearchStatus>("/v1/trading/research/run", body),
  approve: (sid: string, body: ResearchDecision = {}) => post<Pipeline>(`${sidPath(sid)}/approve`, body),
  reject: (sid: string, body: ResearchDecision = {}) => post<Pipeline>(`${sidPath(sid)}/reject`, body),
  rollback: (sid: string, body: ResearchDecision = {}) => post<{ version: number; validated: boolean }>(`${sidPath(sid)}/rollback`, body),
};

/** The trials the backend accepts for a run (ResearchRunIn). */
export const TRIALS = { min: 20, max: 600, default: 120 } as const;

/** The candidate parameters in words (the backend's discovery.LABELS). */
export const PARAM_LABELS: Record<string, string> = {
  tf: "entry chart",
  confirm: "confirmation chart",
  trend: "trend chart",
  window: "entry window",
  hold: "most minutes held",
  expire: "signal expires after (bars)",
  fast: "fast EMA",
  slow: "slow EMA",
  mid: "middle EMA",
  long_ema: "trend EMA",
  rvol: "relative volume",
  adx: "ADX over",
  vwap: "VWAP filter",
  rsi: "RSI filter",
  structure: "market structure",
  falling_volume: "pullback on falling volume",
  near_atr: "pullback depth (ATR)",
  stretch_atr: "not stretched (ATR)",
  stop_atr: "stop (ATR; none = the swing)",
  rr: "target (R)",
  trail: "trailing stop",
  quality: "quality score",
  models: "AI",
};
