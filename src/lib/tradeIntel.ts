// Trade intelligence (backend app/tradeintel, routes /v1/tradeintel): the market recorded every minute of the session and
// the NIFTY options trial's signals, rejected signals, trades, legs, events and premium marks, with the post-trade
// analysis, each day's metrics, results by market condition, the research dataset and the suitability. Read only;
// paper records; nothing here is a validated prediction.

import { ApiError, http } from "./api";
import { API_BASE } from "./auth";

const { get, post, q } = http;

export type TiQuery = { from?: string; to?: string; sid?: string };

/** A live quote's day so far (point in time). */
export type TiQuote = {
  ltp: number; prev_close: number | null; open: number | null; high: number | null; low: number | null; vwap: number | null; volume: number | null; oi: number | null;
  change: number | null; change_pct: number | null; gap_pct: number | null; from_open_pct: number | null; range_pct: number | null; range_pos: number | null;
  vs_vwap_pct: number | null; contract?: string;
};
export type TiMover = { symbol: string; sector: string; change_pct?: number; strength?: number; contribution_pts?: number };

/** One market snapshot's core (market_snapshots). A part not read is null and named in `missing`. */
export type TiSnapshot = {
  _id: string; kind: "periodic" | "pre_open" | "close" | "event"; day: string; at: number; time: string; weekday: string; minutes_open: number;
  nifty: {
    future: TiQuote | null; spot: TiQuote | null; vix: TiQuote | null; basis: number | null;
    levels: Record<string, number | null> | null; spot_levels: Record<string, number | null> | null;
    volume: { fut_volume: number | null; fut_rvol_tod: number | null; rvol_days: number } | null;
    realized: { rv_today_pct: number | null; hv20_pct: number | null } | null;
  };
  regime: { labels: string[]; direction: string | null; trend_strength: number | null; primary: string | null; evidence: Record<string, unknown> };
  options: {
    expiry: string; read_s_ago: number | null; calendar_days_to_expiry: number | null; expiry_day: boolean | null; atm_strike: number | null; pcr_oi: number | null;
    pcr_volume: number | null; max_pain: number | null; support: number | null; resistance: number | null; atm_iv: number | null; expected_move_pct: number | null;
    atm_straddle: number | null; max_pain_dist_pct: number | null; iv_rank: number | null; iv_percentile: number | null; iv_days: number; skew_iv_pts: number | null;
    next_expiry?: string; next_atm_iv?: number | null; term_structure_iv_pts?: number | null; highest_call_oi: { strike: number; oi: number } | null;
    highest_put_oi: { strike: number; oi: number } | null; fut_oi_buildup?: string; fut_oi_change_pct?: number | null;
  } | null;
  sentiment: { news: number | null; technical: number | null; options: number | null; breadth: number | null; global: number | null; sector: number | null;
    overall: number | null; nifty_sentiment: string | null; components: number; confidence: string };
  news: { label: string | null; score: number | null; news_1h: number | null; news_24h: number | null; shock: string | null; shock_why: string | null } | null;
  breadth: {
    priced: number; advancing: number; declining: number; unchanged: number; ad_ratio: number | null; pct_up: number; avg_change_pct: number; median_change_pct: number;
    above_vwap_pct: number | null; above_ema20_d_pct: number | null; above_ema50_d_pct: number | null; new_highs: number; new_lows: number; strong: number; weak: number;
    weighted_breadth: number | null; concentration: number | null; known_contribution_pts: number | null; top_gainers: string[]; top_losers: string[];
    top_contributors: string[]; top_negative_contributors: string[];
  } | null;
  sectors: { strongest: string | null; weakest: string | null; change_pct: Record<string, number | null> } | null;
  global: Record<string, number | null> | null;
  event: string | null; missing: string[]; refs: Record<string, string | null>;
  parts?: {
    breadth?: TiBreadth | null; sectors?: { rows: { sector: string; change_pct: number | null; trend: string | null; vs_nifty_pct: number | null; rank: number | null; rank_change: number | null }[] } | null;
    chain_near?: TiChain | null; constituents?: { members: TiMember[] } | null; indicators?: { timeframes: Record<string, Record<string, number | null>> } | null;
  };
};
export type TiBreadth = {
  top_gainers: TiMover[]; top_losers: TiMover[]; top_strong: TiMover[]; top_weak: TiMover[]; top_contributors: TiMover[]; top_negative_contributors: TiMover[];
  sectors: { sector: string; change_pct: number; members: number; up: number }[]; weights: { source: string; as_of: string; covers: string };
};
export type TiChain = { kind: string; expiry: string; strikes: number[]; ce: Record<string, (number | null)[]>; pe: Record<string, (number | null)[]>; source: string };
export type TiMember = { symbol: string; sector: string; priced: boolean; ltp?: number; change_pct?: number | null; strength?: number | null; above_vwap?: boolean | null;
  ema_trend_d?: string | null; rvol_tod?: number | null; weight_pct?: number | null; contribution_pts?: number | null };

/** A trade as a flat row: the trade and the market at its decision (m_*). */
export type TiTradeRow = {
  trade_id: string; day: string; weekday: string | null; sid: string; strategy_name: string; strategy_version: number | null; verified: string | null;
  entry_at: number; entry_time: string | null; exit_at: number | null; exit_time: string | null; held_min: number | null; expiry: string | null;
  days_to_expiry: number | null; structure: string; trade_direction: string | null; capital_used: number | null; gross: number | null; charges: number | null;
  net: number | null; return_pct: number | null; result: "WIN" | "LOSS" | "BREAKEVEN" | null; exit_reason: string | null; exit_kind: string | null;
  manual: boolean; incomplete: string | null; mfe_rs: number | null; mae_rs: number | null; rr_planned: number | null; rr_realized: number | null; open: boolean;
  m_snapshot_id: string | null; m_fut_change_pct: number | null; m_gap_pct: number | null; m_vix: number | null; m_vix_change_pct: number | null;
  m_regime: string | null; m_regime_labels: string | null; m_trend: string | null; m_breadth_pct_up: number | null; m_top_gainers: string | null;
  m_top_losers: string | null; m_strongest_sector: string | null; m_sentiment: string | null; m_sentiment_overall: number | null; m_news_shock: string | null;
  m_pcr: number | null; m_atm_iv: number | null; m_iv_rank: number | null;
  [k: string]: unknown;
};
export type TiStats = {
  trades: number; wins: number; losses: number; win_rate: number | null; win_rate_95: [number, number] | null; net: number; avg_net: number | null;
  avg_win: number | null; avg_loss: number | null; profit_factor: number | null; max_drawdown_rs: number; days: number; few: boolean; avg_return_pct: number | null;
};
export type TiSummary = { all: TiStats; open: number; strategies: (TiStats & { sid: string; name: string })[] };
export type TiTrades = { from: string; to: string; trades: TiTradeRow[]; count: number; summary: TiSummary; note: string };

export type TiLeg = { _id: string; leg: number; symbol: string; option_type: string; direction: string; strike: number; quantity: number; moneyness: string | null;
  entry_premium: number | null; entry_mid: number | null; exit_premium: number | null; exit_mid: number | null; entry_slippage_rs: number | null;
  exit_slippage_rs: number | null; delta_at_entry: number | null; iv_at_entry: number | null; initial_stop: number | null; final_stop: number | null; gross: number | null;
  exit_reason: string | null; charges: number | null };
export type TiEvent = { _id: string; kind: string; at: number; time: string; text: string };
export type TiMark = { _id: string; at: number; time: string; pnl: (number | null)[]; fut: (number | null)[]; legs: { ltp: (number | null)[] }[] };
export type TiLearning = {
  trade_id: string; result: string | null; trend_alignment: boolean | null; breadth_alignment: boolean | null; sentiment_alignment: boolean | null;
  regime_at_entry: string[] | null; regime_at_exit: string[] | null; exit_kind: string | null; mfe_rs: number | null; mae_rs: number | null;
  profit_captured: number | null; iv_impact_rs: number | null; theta_impact_rs: number | null; cost_impact_rs: number | null; cost_pct_of_gross: number | null;
  possible_success_factors: string[]; possible_failure_factors: string[]; improvement_opportunities: string[]; quality_note: string; note: string;
};
export type TiTrade = {
  trade: TiTradeRow & { legs: unknown[]; entry_reason: string | null; initial_stop: { rs: number | null }; final_stop: { rs: number | null }; target: { rs: number | null } };
  legs: TiLeg[]; events: TiEvent[]; marks: TiMark[]; learning: TiLearning | null;
  market: { signal?: TiSnapshot | null; decision?: TiSnapshot | null; entry?: TiSnapshot | null; exit_decision?: TiSnapshot | null; exit?: TiSnapshot | null };
};

export type TiGroup = TiStats & { value: string };
export type TiAnalytics = { summary: TiSummary; by: Record<string, { label: string; groups: TiGroup[] }>; dimensions: Record<string, string>; few: number; note: string };

export type TiSignal = { _id: string; sid: string; strategy_name: string; day: string; at: number; time: string; why: string | null; outcome: string; attempts: number;
  trade_id: string | null; rejection: string | null; subsequent: Record<string, number | null> | null };
export type TiRejected = { _id: string; sid: string; strategy_name: string; day: string; at: number; time: string; why_signalled: string | null; reason: string;
  final: boolean; flags: Record<string, boolean>; attempts: number; subsequent: Record<string, number | null> | null };
export type TiDay = { _id: string; day: string; sid: string; strategy_name: string; on?: boolean; trades: number; wins: number; losses: number; win_rate: number | null;
  net: number; charges: number; profit_factor: number | null; max_drawdown_rs: number; signals: number; rejected: number; skipped: string | null; blocked: string | null };
export type TiSnapLine = { id: string; kind: string; time: string; at: number; fut: number | null; fut_change_pct: number | null; vix: number | null; regime: string | null;
  labels: string[] | null; pct_up: number | null; sentiment: number | null; pcr: number | null; missing: number };
export type TiCheck = { check: string; state: "ok" | "warn" | "fail"; text: string };
export type TiStatus = {
  running: boolean; why_not: string | null; health?: TiCheck[] | null; durability?: Record<string, string>; unavailable: Record<string, string>; unverified_sectors: string[]; definitions: Record<string, string>;
  status: { loops: number; last_at: number | null; last_error: string | null; errors: number; lease: string | null; snapshots: number; written: number; dropped: number;
    queue: number; raw: string; note: string | null } | null;
};
export type TiMark2 = { at_mb: number; sessions_left: number | null; about: string | null };
export type TiStorage = { used_mb: number; quota_mb: number; trade_intel_mb: number; sessions: number; per_session_mb: number | null; sessions_left: number | null;
  data_mb: number; storage_mb: number | null; raw: string | null; note: string; collections: Record<string, { count: number; data_mb: number }>;
  pct?: number | null; level?: number | null; growth_how?: string; projection?: Record<string, TiMark2>;
  alerts?: { day: string; text: string; severity?: string }[]; history?: { day: string; used_mb: number | null }[];
  archive?: { configured: boolean; files: number; verified?: number; raw_mb?: number; archive_mb?: number; last?: number; deleted_from_db?: number; note?: string } };
export type TiDataset = { id: string; status: string; why: string | null; rows: number; sessions: number; features: string[]; categories: string[]; labels: string[];
  splits: Record<string, { days: number; from: string | null; to: string | null; rows: number }>; embargo_days: number; embargoed_days: string[];
  /** snapshot_after_decision (snapshot_after_entry before Phase 3), no_snapshot, pit_unverified_v1, not_normal, market_incomplete. */
  left_out: Partial<Record<string, string[]>>; point_in_time: string;
  filters?: { pit_strict?: boolean; normal_only?: boolean; kind?: string; feature_time?: string; source?: string }; for_training?: boolean;
  market_incomplete?: string[]; purged?: string[]; gate_note?: string; readiness?: TiReadiness;
  independence?: { days?: number; clusters?: number; rows_per_cluster?: number | null } };
export type TiReadiness = { prediction: "DISABLED"; sessions: number; rows: number; stage: string; next_stage: { sessions: number; name: string } | null;
  stages: { sessions: number; name: string; reached: boolean }[]; families_prepared: string[]; validation_plan: string[]; gate_note?: string; note: string;
  independent: { days?: number; clusters?: number; rows_per_cluster?: number | null } };
export type TiRankRow = { sid: string; name: string; rank: number; score: number | null; trades: number; days: number; net: number; net_expectancy: number | null;
  expectancy_95: [number, number] | null; return_on_capital: number | null; profit_factor: number | null; max_drawdown: number | null; regime_consistency: number | null;
  risk_adjusted: number | null; win_rate: number | null; execution: number | null; completeness: number | null; metrics_used: number;
  /** The latest 30% of its trades (Phase 3.1: "recent period", never untouched out-of-sample data). */
  recent_period?: number | null; recent_period_trades?: number; pit_verified?: number | null; win_rate_95?: [number, number] | null;
  risk_adjusted_days?: number; risk_adjusted_basis?: string; mtm_drawdown?: number | null; mtm_drawdown_basis?: string;
  completeness_counts?: { complete: number; incomplete: number; unknown: number; of: number } };
export type TiRanking = { status: "PRELIMINARY"; period: string; weights: Record<string, number>; default_weights: Record<string, number>;
  metrics: Record<string, string>; warning: string; sample: { trades: number; days: number };
  periods: { period: string; ranked: TiRankRow[]; not_ranked: { sid: string; name: string; why: string[]; trades: number; net: number;
    risk_adjusted_days?: number; risk_adjusted_basis?: string }[]; note: string;
    gates: { min_trades: number; min_complete: number; min_sessions?: number; min_pit_verified?: number } }[];
  overlap: { a: string; b: string; overlap_share: number | null; daily_net_corr: number | null; days_both?: number }[] };
export type TiShadowTrade = { _id: string; sid: string; strategy_name: string; day: string; entry_time: string | null; exit_time: string | null; open: boolean;
  structure: string; net: number | null; exit_reason: string | null; hypothetical: true };
export type TiShadow = { hypothetical: true; trades: TiShadowTrade[]; signals: TiSignal[]; count: number; note: string;
  by_strategy: { sid: string; name: string; trades: number; wins: number; net: number }[] };
export type TiResearchQuery = TiQuery & { regime?: string; feature_groups?: string; complete_only?: boolean };
export type TiFeatures = { features: Record<string, { category: string; def?: string; unit?: string }>; regime_rules: Record<string, string>;
  regime_classes?: Record<string, string[]>;
  groups: string[]; families: Record<string, Record<string, string | null>>; retrospective: string };
export type TiSuitability = { strategies: { sid: string; name: string; trades: number; status: string; matches: Record<string, TiStats & { label: string; now: string }> }[];
  market_at: number | null; need_trades: number; few: number; note: string };

export type TiExport = "trades" | "legs" | "events" | "signals" | "rejected" | "days" | "learning" | "snapshots" | "data_quality" | "ml";

/** One strategy's trades in one market condition (research/matrix): what happened, never a verdict. */
export type TiCell = {
  trades: number; status: string; sessions?: number; win_rate?: number | null; win_rate_95?: [number, number] | null; net?: number; avg_net?: number | null;
  expectancy_95?: [number, number] | null; profit_factor?: number | null; max_drawdown?: number; avg_charges?: number; risk_adjusted?: number | null;
  completeness?: number; pit_verified?: number;
};
export type TiMatrix = {
  dimension: string; label: string; classes: string[]; rows: { key: string; name: string; cells: Record<string, TiCell>; trades: number }[];
  validation: "NOT VALIDATED"; note: string; dimensions: Record<string, string>; by: string; source: string; hypothetical: boolean;
};
/** Looks (one a look), signals (SIGNAL_GENERATED) and executions (TRADE_EXECUTED) counted apart since Phase 3.1; outcomes: what came of each signal. */
export type TiEvalTotals = { looks: number; signals?: number; executions?: number; outcomes?: Record<string, number>; counts: Record<string, number>;
  top_reasons: { reason: string; looks: number }[]; changes_kept: number; changes_not_kept: number; runs: number; outcomes_unknown_runs?: number };
export type TiEvaluations = {
  from: string; to: string; mode: string; statuses: string; note: string;
  strategies: { sid: string; name: string; sessions: number; no_trade_sessions: number; minutes_on: number; minutes_unobserved?: number; totals: TiEvalTotals;
    days: Record<string, { books: Record<string, TiEvalTotals>;
      availability: { minutes_on: number; minutes_off: number; minutes_unobserved?: number | null; by_book?: { version_id: string | null; book_id: string | null; minutes_on: number; minutes_off: number }[] } | null }> }[];
};
export type TiModelOutputs = {
  outputs: { strategy: string; strategy_version: string | null; model_status: string; execution_allowed: false; why: string }[];
  dataset_status: string; predictions: "DISABLED"; note: string;
};
export type TiGroupBy = "version" | "book" | "strategy";

export const tradeIntel = {
  status: () => get<TiStatus>("/v1/tradeintel/status"),
  storage: () => get<TiStorage>("/v1/tradeintel/storage"),
  trades: (p: TiQuery & { result?: string }) => get<TiTrades>(`/v1/tradeintel/trades${q(p)}`),
  trade: (id: string) => get<TiTrade>(`/v1/tradeintel/trade${q({ id })}`),
  analytics: (p: TiQuery & { by?: string }) => get<TiAnalytics>(`/v1/tradeintel/analytics${q(p)}`),
  signals: (p: TiQuery) => get<{ signals: TiSignal[]; count: number }>(`/v1/tradeintel/signals${q(p)}`),
  rejected: (p: TiQuery) => get<{ rejected: TiRejected[]; count: number; traded_later?: number; flags: Record<string, number> }>(`/v1/tradeintel/rejected${q(p)}`),
  days: (p: TiQuery) => get<{ days: TiDay[]; count: number }>(`/v1/tradeintel/days${q(p)}`),
  snapshots: (day: string) => get<{ day: string; snapshots: TiSnapLine[]; count: number }>(`/v1/tradeintel/snapshots${q({ day })}`),
  snapshot: (id: string) => get<TiSnapshot>(`/v1/tradeintel/snapshot${q({ id, parts: "breadth,sectors,chain_near" })}`),
  dataset: (p: TiResearchQuery) => get<TiDataset>(`/v1/tradeintel/dataset${q(p)}`),
  features: () => get<TiFeatures>("/v1/tradeintel/features"),
  readiness: () => get<TiReadiness & { why: string | null }>("/v1/tradeintel/ml/readiness"),
  ranking: (p: TiQuery & { period?: string; weights?: string; by?: TiGroupBy }) => get<TiRanking>(`/v1/tradeintel/ranking${q(p)}`),
  matrix: (p: TiQuery & { dim: string; by?: TiGroupBy; source?: "paper" | "shadow" }) => get<TiMatrix>(`/v1/tradeintel/matrix${q(p)}`),
  evaluations: (p: TiQuery & { mode?: "paper" | "shadow" }) => get<TiEvaluations>(`/v1/tradeintel/evaluations${q(p)}`),
  modelSuitability: () => get<TiModelOutputs>("/v1/tradeintel/model/suitability"),
  /** Freezes the dataset's exact rows (written once, never replaced). */
  freezeDataset: (p: TiResearchQuery) =>
    post<{ id: string; new: boolean; ok: boolean; state: "VERIFIED"; rows: number; chunks?: number; status: string }>(`/v1/tradeintel/dataset/freeze${q({ ...p, confirm: true })}`, {}),
  shadow: (p: TiQuery) => get<TiShadow>(`/v1/tradeintel/shadow${q(p)}`),
  keepDataset: (p: TiResearchQuery) => post<{ id: string; new: boolean; rows: number; status: string }>(`/v1/tradeintel/dataset/version${q(p)}`, {}),
  suitability: () => get<TiSuitability>("/v1/tradeintel/suitability"),
  /** A file from the backend (fetch it with authHeaders(): the proxy adds the key, a static site sends its sign-in). */
  exportUrl: (dataset: TiExport, format: "csv" | "json" | "parquet", p: TiResearchQuery & { family?: string }) =>
    `${API_BASE}/v1/tradeintel/export${q({ dataset, format, ...p })}`,
};

export const NOT_DEPLOYED =
  "The backend has no trade intelligence yet: it starts recording the market and every trade after the next deploy (the push that is pending).";
/** The backend before trade intelligence answers its routes with FastAPI's bare "Not Found". */
export const tiError = (e: unknown, friendly: (e: unknown) => string) => (e instanceof ApiError && e.status === 404 && /^Not Found$/.test(e.message) ? NOT_DEPLOYED : friendly(e));
