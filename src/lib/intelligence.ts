// The market intelligence layer's API and types (backend app/intelligence, routes /v1/intelligence): the engines and
// their modes, the predefined strategy library, an instrument's snapshot, the options part, a strategy's modes and the
// research studies. Kept apart from api.ts / types.ts; the request helpers come from api.ts.

import { http } from "./api";
import type { TradingStrategy } from "./types";

const { get, post, put, q } = http;

export type IntelMode = "context" | "confirmation" | "mandatory" | "research_only";
export type Quality = "EXACT" | "APPROXIMATE" | "LIVE_ONLY" | "UNAVAILABLE";
export type EngineStatus = "AVAILABLE" | "WARMING_UP" | "UNAVAILABLE" | "ERROR";

export type IntelModule = {
  id: string; label: string; description: string; version: string; quality: Quality; modes: IntelMode[];
  /** What MANDATORY requires, per side; null when the engine cannot be mandatory. */
  mandatory: { long?: string; short?: string } | null; not_mandatory: string | null;
  indicators: string[]; per_bar: boolean; warmup_bars: number; warmup_sessions: number; needs_volume: boolean;
};

export type IntelCatalog = {
  modules: IntelModule[];
  modes: { id: IntelMode; label: string; text: string }[];
  default_mode: IntelMode;
  research_preset: Record<string, IntelMode>;
  unavailable: { name: string; quality: Quality; why: string }[];
  indicators: number;
  principle: string;
};

export type LibraryEntry = {
  code: string; strategy_id: string; concept: string; title: string; template: boolean; name: string | null; trading: boolean; validated: boolean;
  verdict: string; timeframe: string | null; modes: Record<string, IntelMode>; frozen: boolean;
};

export type EngineMeta = {
  engine: string; version: string; timeframe: string; at: string | null; quality: Quality; warmup_bars: number; bars: number;
  age_s: number | null; stale: boolean | null; status: EngineStatus; why: string | null; available: boolean;
};

export type SnapshotSection = Record<string, unknown> & { _meta: EngineMeta };

export type SnapshotFeature = { feature: string; engine: string; value: number | null; timeframe: string; at: string | null; available: boolean; status: EngineStatus | null; quality: Quality };

export type IntelSnapshot = {
  symbol: string; available: boolean; status?: string; why?: string[]; timestamp: string | null; timeframe: string; price: number | null;
  market_regime: string | null; market_regime_by_timeframe: Record<string, string | null>; market_structure: Record<string, string | null>;
  market_structure_detail: SnapshotSection; regime: SnapshotSection;
  smc: SnapshotSection; fvg: SnapshotSection; liquidity: SnapshotSection; volume_profile: SnapshotSection; price_action: SnapshotSection;
  candlestick: SnapshotSection; chart_pattern: SnapshotSection; support_resistance: SnapshotSection; supply_demand: SnapshotSection; order_flow: SnapshotSection;
  engine_status: Record<string, { status: EngineStatus; why: string | null; bars: number; warmup_bars: number; quality: Quality; version: string }>;
  data_quality: Record<string, unknown> & {
    timeframes?: Record<string, {
      bars: number; last_finished: string | null; age_s: number | null; stale: boolean | null; market_structure: EngineStatus; market_regime: EngineStatus;
      source?: string; history?: { sessions: number; need: number; ok: boolean; why?: string }; candle_check?: CandleCheck;
    }>;
    candle_issues?: Record<string, string[]>; history_short?: Record<string, string>;
  };
  features: SnapshotFeature[];
  freshness: { age_s: number | null; stale: boolean | null };
  options: (Record<string, unknown> & { available?: boolean; why?: string }) | null;
  engine_version: string; compute_ms?: number;
};

export type SplitStat = { n: number; avg_r: number | null; win_rate: number | null; total_r: number; sessions?: number };

export type ContributionRow = {
  engine: string; label: string; quality: Quality; agree: SplitStat; disagree: SplitStat; unknown: number; diff_r: number | null; ci90: (number | null)[];
  p: number | null; q: number; p_hurts: number | null; q_hurts: number; halves: (number | null)[]; verdict: "helps" | "hurts" | "no_evidence" | "too_few"; why: string;
  note?: string; mandatory_backtest?: { trades: number; avg_r: number | null; total_r: number; win_rate: number | null; verdict: string | null; net: number };
};

export type Contribution = {
  strategy: string; name: string; at: number; days: number; symbols: string[]; trades: number; skipped: number; sessions: number;
  base: { trades: number; avg_r: number | null; total_r: number; win_rate: number | null; verdict: string | null; net: number } | null;
  engines: ContributionRow[]; features: { feature: string; known: number; first_half: number; second_half: number; same_sign: boolean }[];
  method: string; note: string; modes: Record<string, IntelMode>; problems: string[];
};

export type PatternRow = SplitStat & {
  event: string; engine: string; side: "long" | "short"; random_avg_r: number | null; vs_random: number | null; ci90: (number | null)[]; p: number | null; q: number;
  in_sample: SplitStat; out_of_sample: SplitStat; oos_vs_random: number | null; verdict: "edge_candidate" | "not_significant" | "no_edge" | "too_few";
};

export type PatternStudy = {
  events: PatternRow[]; symbols: number; sessions: number; random: Record<string, SplitStat>; trade: Record<string, unknown>; method: string; note: string;
  at: number; days: number; timeframe: string; symbols_list: string[]; problems: string[];
};

export type CandleCheck = {
  status: "VALID" | "PROBLEMS" | "INVALID" | "EMPTY" | "UNAVAILABLE" | "UNKNOWN"; bars?: number; sessions?: number; duplicates?: number; misaligned?: number;
  outside_session?: number; future?: number; bad_prices?: number; missing?: number; missing_days?: number; stale?: boolean | null; problems?: string[]; why?: string;
};

export type Pct = { p50: number | null; p95: number | null; p99: number | null };
export type IntelPerformance = {
  pool: {
    workers: number; queue_max: number; queued: number; running: number; cached: number; submitted: number; refused: number; timeouts: number; shared: number;
    cache_hits: number; errors: number; by_kind: Record<string, { jobs: number; wait_ms: Pct; run_ms: Pct; answer_ms: Pct }>;
    process: { rss_mb: number | null; cpu_s: number; threads: number; load_avg: number[] | null; cpus: number | null };
  };
  incremental: Record<string, number>;
  traders: Record<string, Record<string, unknown>>;
  targets_ms: Record<string, number>;
};

export type OptionsRecorder = {
  underlyings: Record<string, { snapshot_days: number; snapshots: number; first_day: string | null; last_day: string | null; iv_days: number; futures_oi_days: number }>;
  vix_days: number; keep_days: number; interval_s: number; iv_percentile_after_days: number; historical_accuracy: string; running: boolean;
  last: { runs: number; snapshots: number; errors: number; last_error: string | null; last_at: number | null } | null;
};

export type StudyStatus = { state: "idle" | "running" | "done" | "failed" | "cancelled"; kind?: string; progress?: number; step?: string; error?: string; strategy?: string };

export const intel = {
  catalog: () => get<IntelCatalog>("/v1/intelligence/catalog"),
  library: () => get<{ concepts: { concept: string; strategies: LibraryEntry[] }[]; count: number; note: string }>("/v1/intelligence/library"),
  snapshot: (symbol: string, timeframe = "5m", options = true) => get<IntelSnapshot>(`/v1/intelligence/snapshot${q({ symbol, timeframe, options })}`),
  setModes: (id: string, body: { intelligence: Record<string, IntelMode>; intelligence_tf?: string | null; why?: string; research_copy?: boolean }) =>
    put<TradingStrategy>(`/v1/intelligence/strategies/${id}/modes`, body),
  studies: () => get<{ status: StudyStatus; patterns: PatternStudy | null; contributions: Record<string, { name: string; at: number; trades: number; sessions: number }> }>("/v1/intelligence/studies"),
  performance: () => get<IntelPerformance>("/v1/intelligence/performance"),
  optionsRecorder: () => get<OptionsRecorder>("/v1/intelligence/options/recorder"),
  contribution: (id: string) => get<Contribution>(`/v1/intelligence/studies/contribution/${id}`),
  startContribution: (id: string, body: { symbols?: string[]; days?: number; exact?: boolean } = {}) => post<StudyStatus>(`/v1/intelligence/studies/contribution/${id}`, body),
  startPatterns: (body: { symbols?: string[]; days?: number; timeframe?: string; target_atr?: number; horizon?: number } = {}) => post<StudyStatus>("/v1/intelligence/studies/patterns", body),
};

export const MODE_LABEL: Record<IntelMode, string> = { context: "Context", confirmation: "Confirmation", mandatory: "Mandatory", research_only: "Research only" };
export const STATUS_TONE: Record<EngineStatus, "up" | "warn" | "neutral" | "down"> = { AVAILABLE: "up", WARMING_UP: "warn", UNAVAILABLE: "neutral", ERROR: "down" };
export const STATUS_LABEL: Record<EngineStatus, string> = { AVAILABLE: "Available", WARMING_UP: "Warming up", UNAVAILABLE: "Unavailable", ERROR: "Error" };
export const QUALITY_LABEL: Record<Quality, string> = { EXACT: "Exact", APPROXIMATE: "Approximate", LIVE_ONLY: "Live only", UNAVAILABLE: "Unavailable" };
