// AI-enhanced against traditional (Backend app/trading/versus.py): every intraday strategy backtested on the same bars as
// plain rules, then with each AI layer added in turn (the trade plan, the learner and bandit, the trade-outcome model),
// each layer judged day by day against the arm before it and, for a layer that only skips or sizes trades, against
// random skips of as many trades. Plus the live record: the signals each check refused, followed to their outcome.

import { http } from "./api";

const { get, post } = http;

export type VersusArm = "traditional" | "plan" | "learning" | "meta" | "models";
export type VersusVerdict = "helps" | "hurts" | "unclear" | "fewer_trades" | "too_early";

export type ArmScore = {
  trades: number;
  skipped: number;
  net: number;
  return_pct: number;
  avg_r: number | null;
  ci90: [number | null, number | null];
  win_rate: number | null;
  profit_factor: number | null;
  max_drawdown: number;
  max_drawdown_pct?: number;
  sharpe: number | null;
  worst_day?: number | null;
};

export type Paired = {
  days: number;
  mean_day: number | null;
  ci90: [number | null, number | null];
  p_better: number | null;
  total: number;
  days_better?: number;
  days_worse?: number;
};

export type VersusLayer = {
  layer: VersusArm;
  against: VersusArm;
  label: string;
  paired: Paired;
  placebo: { draws: number; actual: number; placebo_mean: number | null; share_at_least_as_good: number | null } | null;
  verdict: VersusVerdict;
  why: string;
  avg_r: [number | null, number | null];
  filter?: { skipped: number; skipped_avg_r: number | null; kept: number; kept_avg_r: number | null; resized: number };
};

export type VersusResult = {
  at: number;
  seconds: number;
  sessions: number;
  period: [string, string] | null;
  strategies: number;
  arms: Partial<Record<VersusArm, ArmScore & { label: string }>>;
  layers: VersusLayer[];
  overall: { against: "traditional"; arm: VersusArm; paired: Paired; verdict: VersusVerdict; why: string; still_loses?: boolean };
  by_strategy: (Partial<Record<VersusArm, ArmScore>> & { strategy: string; name: string; timeframe: string })[];
  meta_trainings: { from: string; trades: number; useful: boolean; state?: string; note?: string }[];
  skip_reasons: Record<string, number>;
  problems: string[];
  left_out: string[];
  request?: { strategies: string[]; symbols: string[]; days: number; trade_outcome: boolean; skipped: string[] };
};

export type VersusRunSummary = {
  at: number;
  sessions: number;
  period: [string, string] | null;
  strategies: number;
  overall: { verdict: VersusVerdict; why: string };
  layers: { layer: VersusArm; verdict: VersusVerdict }[];
};

export type LiveCheck = {
  stage: string;
  label: string;
  ai: boolean;
  refused: number;
  avg_r: number | null;
  ci90: [number | null, number | null];
  share_losing: number;
  taken_minus_refused?: [number, number];
  verdict: "saves" | "costs" | "unclear" | "too_early";
};

export type VersusStatus =
  | { state: "idle" }
  | { state: "running"; started_at: number; progress: number; step: string; strategies: number; days: number; symbols: string[]; skipped: string[] }
  | { state: "done"; finished_at: number; seconds: number }
  | { state: "cancelled"; finished_at: number }
  | { state: "failed"; finished_at: number; error: string };

export type VersusView = {
  status: VersusStatus;
  last: VersusResult | null;
  runs: VersusRunSummary[];
  live: { taken: number; taken_avg_r: number | null; taken_ci90: [number | null, number | null]; checks: LiveCheck[]; min: number };
  arms: Record<VersusArm, string>;
};

export const versusApi = {
  view: () => get<VersusView>("/v1/trading/versus"),
  start: (body: { strategies?: string[]; symbols?: string[]; days?: number; trade_outcome?: boolean }) => post<VersusStatus>("/v1/trading/versus", body),
};
