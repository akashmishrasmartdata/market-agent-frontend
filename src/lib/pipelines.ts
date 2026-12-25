// The model retraining pipelines' API and types (Backend app/trading/pipelines.py): one pipeline per model, each run
// checked on data the fit never saw next to the model in use (the champion) before the trader uses it.

import { http } from "./api";

const { get, post, put } = http;

export type PipelineKey = "direction" | "kronos" | "hmm" | "garch" | "isolation_forest" | "finbert" | "trade_outcome" | "strategy_selection";

export type PipelineDecision = "promoted" | "kept champion" | "retired" | "no model" | "evaluated" | "waiting" | "error";

export type PipelineRun = {
  at: number;
  trigger: "schedule" | "manual" | "drift";
  seconds: number;
  decision: PipelineDecision;
  why: string | null;
  data?: Record<string, unknown> & { symbols?: string[]; skipped?: { symbol: string; reason: string }[]; instrument?: string; bars?: number; from?: string; to?: string };
  metrics?: Record<string, unknown>;
  frames?: Record<string, { decision: PipelineDecision; why: string; sessions?: number; tested?: number; rows?: number; metrics?: DirectionMetrics }>;
  candidate?: string | null;
};

export type DirectionMetrics = {
  pooled: { accuracy: number | null; baseline_accuracy: number | null; log_loss: number | null; base_log_loss: number | null; auc: number | null };
  per_instrument: { accuracy: number | null; log_loss: number | null };
  champion: { accuracy: number | null; log_loss: number | null; rows: number | null };
};

export type Pipeline = {
  key: PipelineKey;
  name: string;
  task: string;
  requirement: string;
  every_days: number;
  heavy?: boolean;
  state: "never run" | "running" | "ok" | "retired" | "no model" | "waiting" | "error";
  champion: Record<string, Record<string, unknown> & { id?: string; since?: number }>;
  runs: PipelineRun[];
  drift: { state: "stable" | "drifting"; at: number; handled?: boolean; frames: Record<string, { calls: number; live_hit_rate: number | null; tested_accuracy: number | null; drifting: boolean }> } | null;
  last_run: number | null;
  next_due: number | null;
  used_by_trader: boolean;
  in_use: boolean | null;
  use: boolean | null;
  trusted?: boolean | null;
  verdict?: string;
};

export type LiveTrackRow = { model: string; timeframe: string; how: string; n: number; hit_rate: number | null; brier: number | null; days: number };

export type PipelinesView = { pipelines: Pipeline[]; running: PipelineKey | null; data_symbols: string[]; schedule: string; live_track: LiveTrackRow[] };

export type SentimentLabel = "positive" | "neutral" | "negative";

export type FinbertLabels = {
  human: number;
  market: number;
  pending: number;
  latest_human: { text: string; label: SentimentLabel; at: number }[];
  latest_market: { text: string; label: SentimentLabel; symbol: string; move_pct: number }[];
};

export const pipelinesApi = {
  view: () => get<PipelinesView>("/v1/trading/pipelines"),
  setUse: (key: PipelineKey, use: boolean) => put<{ use: Record<string, boolean> }>(`/v1/trading/pipelines/${key}`, { use }),
  run: (key: PipelineKey) => post<{ started: string }>(`/v1/trading/pipelines/${key}/run`),
  labels: () => get<FinbertLabels>("/v1/trading/pipelines/finbert/labels?limit=10"),
  addLabels: (labels: { text: string; label: SentimentLabel }[]) => post<{ added: number; human_labels: number }>("/v1/trading/pipelines/finbert/labels", { labels }),
};
