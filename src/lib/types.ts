import type { AllocationRow, BacktestExtra, ExecutionSettings, MetaChampion, PositionExtra, ScoreRow, SwingSettings, TraderLiveExtra } from "./desk";

// Shapes of the backend's answers (Orchestration/Backend). Optional fields are the ones the backend may leave out.

export type Health = {
  ok: boolean;
  version: string;
  database: string;
  database_kind?: string;
  /** Set when the data is not being kept (a SQLite file on a disk erased on every deploy). */
  database_warning?: string | null;
  ml_server: { reachable: boolean; error?: string; finance?: Record<string, unknown> } & Record<string, unknown>;
  llm: { provider?: string; model?: string; ready?: boolean; error?: string } & Record<string, unknown>;
  /** Where prices come from: "upstox" (NSE, BSE, MCX live) with Yahoo for the rest, or "yahoo" alone. */
  market_data?: { provider: string; covers?: string; ok?: boolean; last_ok?: string | null; error?: string | null };
  scheduler: boolean;
  paper_trading_only: boolean;
  /** Where alerts can go besides the dashboard (set up in the backend's environment). */
  channels?: Record<string, boolean>;
  /** The paper-run watch (Backend app/trading/paperrun.py): each session's health and its alerts. */
  paper_run_watch?: { on: boolean; last_tick: string | null; last_error: string | null; channels: string[]; problems: { agent_id: string; kind: string; since: string }[] };
};

export type Universe = {
  /** The overview's tiles (with Upstox all Indian: MCX and NSE currency futures; else prices abroad in rupees). */
  tiles?: string[];
  indices: string[];
  commodities: string[];
  currencies: string[];
  global: string[];
  nifty50: string[];
  watchlist: string[];
  names: Record<string, string>;
};

export type Quote = {
  symbol: string;
  name?: string;
  kind?: string;
  currency?: string;
  unit?: string;
  converted_from?: string;
  as_of?: string;
  close?: number;
  previous_close?: number;
  change?: number;
  change_pct?: number;
  /** When close is a live price: the time of its last trade, and whether its market is open now. */
  price_time?: string;
  market_open?: boolean;
  high_52w?: number;
  low_52w?: number;
  spark?: number[];
  error?: string;
};

export type CandleRow = [string, number, number, number, number, number];

/** A chart bar: [time in epoch seconds (a daily bar's is midnight IST), open, high, low, close, volume]. */
export type Bar = [number, number, number, number, number, number];

export type BarSet = {
  symbol: string;
  name: string;
  kind?: string;
  currency: string;
  unit?: string;
  interval: string;
  /** Where intraday bars start each day (IST, "09:15"); null for daily bars. */
  session_open?: string | null;
  bars: Bar[];
};

export type CandleSet = {
  symbol: string;
  name: string;
  kind: string;
  currency: string;
  unit?: string;
  converted_from?: string;
  as_of: string;
  in_progress_dropped: boolean;
  history_days: number;
  candles: CandleRow[];
};

export type SearchMatch = { symbol: string; name: string; kind?: string; exchange?: string };

export type ToolAnswer<T> = { skill: string; agent: string; ok: boolean; ms: number; data: T; error: string | null };

export type PathPoint = { date: string; likely: number; low: number; high: number };

export type PredictionReport = {
  symbol: string;
  name: string;
  currency: string;
  unit?: string;
  converted_from?: string;
  as_of: string;
  horizon_days: number;
  target_date: string;
  last_close: number;
  predicted_close: number;
  range_models: [number, number];
  range_volatility: [number, number];
  expected_return: number;
  prob_up: number;
  direction: "bullish" | "bearish" | "sideways";
  confidence: "low" | "medium" | "high";
  signal: string;
  invalidation: string;
  support: number | null;
  resistance: number | null;
  signals: Record<string, number | null>;
  why: string[];
  models: {
    price: {
      weights?: Record<string, number>;
      weight_basis?: string;
      best_skill_vs_random_walk: number | null;
      band_coverage_in_backtest: number | null;
      prob_up: number;
      per_model: { model: string; status: string; likely?: number; skill?: number }[];
    };
    direction: null | {
      prob_up: number;
      edge: number | null;
      per_model: ({ model: string; prob_up: number } & DirectionScores)[];
    };
  };
  table: [string, string][];
  disclaimer: string;
  risk?: Risk;
  technical?: Partial<Technical>;
  news?: (NewsSummary & { scored_by?: string; headlines?: Headline[] }) | null;
  forecast_path?: PathPoint[];
};

export type DirectionScores = {
  tested_days?: number;
  accuracy?: number | null;
  baseline_accuracy?: number | null;
  edge?: number | null;
  brier?: number | null;
  balanced_accuracy?: number | null;
  precision_up?: number | null;
  recall_up?: number | null;
};

export type Technical = {
  symbol: string;
  name: string;
  as_of: string;
  close: number;
  sma_20: number | null;
  sma_50: number | null;
  sma_200: number | null;
  rsi_14: number | null;
  macd: { line: number; signal: number; histogram: number } | null; // null under 34 days of history
  atr_14: number | null;
  atr_pct: number | null;
  bollinger?: { upper: number; middle: number; lower: number; percent_b: number };
  volume_vs_20d?: number | null;
  change_1d_pct: number | null;
  change_20d_pct: number | null;
  high_52w: number;
  low_52w: number;
  support: number;
  resistance: number;
  score: number;
  sentiment: string;
  trend: string;
  reasons: string[];
};

export type Fundamentals = {
  symbol: string;
  applicable?: boolean;
  reason?: string;
  name?: string;
  sector?: string;
  industry?: string;
  currency?: string;
  converted_from?: string;
  price_note?: string;
  facts?: Record<string, number>;
  source?: string;
};

export type Headline = { title: string; source: string; published: string; label: "positive" | "negative" | "neutral"; score: number };

export type NewsSummary = { label: string; score: number; counts?: Record<string, number>; texts?: number };

export type News = {
  symbol: string;
  name?: string;
  query: string;
  days: number;
  scored_by?: string;
  summary: NewsSummary;
  headlines: Headline[];
  note?: string;
};

export type Risk = {
  horizon_days: number;
  volatility_20d_annual: number;
  volatility_60d_annual: number;
  volatility_1y_annual: number;
  var_95_horizon: number;
  worst_horizon_loss_3y: number | null;
  max_drawdown_1y: number;
  volatility_regime: "rising" | "falling" | "stable";
  risk_level: "low" | "medium" | "high";
  beta_1y?: number;
  how_to_read?: string;
};

export type StrategyStats = { total_return: number; cagr: number | null; sharpe: number | null; max_drawdown: number };

export type StrategyResult = {
  symbol: string;
  name: string;
  to: string;
  strategy: string;
  rule: string;
  days: number;
  cost_bps: number;
  result: StrategyStats;
  buy_and_hold: StrategyStats;
  time_in_market: number;
  round_trips: number;
  win_rate: number | null;
};

export type ScanRow = {
  symbol: string;
  name?: string;
  currency?: string;
  unit?: string;
  last_close?: number;
  predicted_close?: number;
  expected_return_pct?: number;
  prob_up?: number;
  risk_adjusted?: number;
  risk_level?: string;
  best_skill?: number | null;
  rank?: number;
  error?: string;
};

export type Scan = { horizon_days: number; ranked: ScanRow[]; failed: ScanRow[]; how_to_read: string };

export type MacroRow = { name: string; symbol: string; currency?: string; unit?: string; as_of?: string; last?: number; change_1d_pct?: number; change_1m_pct?: number; error?: string };

// --- agents -----------------------------------------------------------------------------------------------------------

export type Requirement = { id: string; text: string; covered_by: string[]; status: "done" | "partial" | "cannot" | "needs_answer"; how: string };

export type AgentDefinition = {
  name: string;
  goal: string;
  role: { title: string; skills: string[]; data_scope: string };
  instructions: string[];
  guardrails: { denied_topics: string[]; min_confidence_for_signal: "low" | "medium" | "high"; paper_trading_only: true; disclaimer: string };
  budget: { period: "day" | "week" | "month"; limit_usd: number; timezone: string };
  rules: { id: string; title: string; text: string; enabled: boolean }[];
  requirements: Requirement[];
  watchlist: string[];
  default_horizon_days: number;
};

export type Schedule = {
  id: string;
  agent_id: string;
  label: string;
  cron: string;
  timezone: string;
  task: string;
  enabled: boolean;
  next_run_at: string | null;
  last_run_at: string | null;
  last_status: string | null;
  last_conversation_id: string | null;
};

export type Agent = {
  id: string;
  name: string;
  status: "active" | "paused";
  definition: AgentDefinition;
  created_at: string;
  updated_at: string;
  schedules?: Schedule[];
};

export type Step = { n: number; skill: string; agent: string | null; args: Record<string, unknown>; ok?: boolean; ms?: number; summary?: string; round?: number };

export type ChatTurn = {
  reply: string;
  conversation_id: string;
  stopped: string;
  rounds: number;
  steps: Step[];
  report: PredictionReport | null;
  spend_usd: number;
  removed_numbers: string[];
};

export type ConversationItem = { id: string; title: string; channel: string; created_at: string };

export type Conversation = ConversationItem & {
  agent_id: string;
  messages: { role: "user" | "assistant"; content: string; steps: Step[] | null; report: PredictionReport | null; created_at: string }[];
};

export type Spend = {
  period: string;
  since: string;
  limit_usd: number;
  spent_usd: number;
  left_usd: number;
  allowed: boolean;
  by_use: { purpose: string; model: string; calls: number; input_tokens: number; output_tokens: number; cost_usd: number }[];
};

export type SkillInfo = { id: string; agent: string; description: string; inputs: unknown; risk: string };

export type Design = {
  understanding: { summary: string; requirements: Requirement[] };
  definition: AgentDefinition | null;
  schedules: { label: string; cron: string; timezone: string; task: string; enabled: boolean }[];
  questions: { question: string; options: string[]; recommended: string }[];
  issues: string[];
  ready: boolean;
};

// --- predictions ------------------------------------------------------------------------------------------------------

export type Prediction = {
  id: string;
  agent_id: string | null;
  symbol: string;
  currency?: string;
  made_at: string | null;
  as_of: string;
  horizon_days: number;
  target_date: string;
  last_close: number;
  likely: number;
  low: number;
  high: number;
  prob_up: number;
  direction: string;
  confidence: string;
  signal: string;
  actual_close: number | null;
  outcome: { error_pct?: number; inside_range?: boolean; direction_hit?: boolean | null; brier?: number } | null;
};

export type TrackRecord = {
  symbol: string;
  days: number;
  predictions: number;
  checked: number;
  waiting: number;
  mean_error_pct?: number;
  inside_range_rate?: number;
  brier?: number;
  direction_calls?: number;
  direction_hit_rate?: number;
  hit_rate_by_confidence?: Record<string, { calls: number; hit_rate: number }>;
  note?: string;
};

// --- model validation -------------------------------------------------------------------------------------------------

export type Scores = {
  n: number;
  mae_pct?: number;
  rmse_pct?: number;
  mase?: number;
  mase_ci?: [number, number] | null;
  coverage_80?: number;
  up_share?: number;
  balanced_accuracy?: number;
  balanced_accuracy_ci?: [number, number] | null;
  precision_up?: number | null;
  recall_up?: number | null;
  brier?: number;
  trading?: {
    trades: number;
    avg_net_return_pct: number | null;
    win_rate: number | null;
    always_long_avg_net_return_pct: number | null;
    sharpe: number | null;
    max_drawdown: number | null;
    total_return?: number;
    periods?: number;
  };
};

export type SymbolScores = { n: number; mase?: number | null; mase_ci?: [number, number] | null; mae_pct?: number | null; coverage_80?: number | null; balanced_accuracy?: number | null };

export type ValidationReport = {
  params: Record<string, unknown> & { horizons: number[]; origins: number; models: string[]; heavy_models: string[]; cost_bps: number };
  data: { symbols_used: string[]; skipped: { symbol: string; reason: string }[]; forecasts: number; regime_counts: Record<string, number>; period: { from?: string; to?: string } };
  horizons: Record<string, { models: Record<string, Scores>; by_regime: Record<string, Record<string, Scores>> }>;
  by_symbol: Record<
    string,
    Record<string, { models: Record<string, SymbolScores>; best_price_model: string | null; beats_random_walk: boolean; price_forecasts?: number; best_direction_model: string | null }>
  >;
  findings: string[];
  notes: string[];
  seconds: number;
  how_to_read: Record<string, string>;
  intraday?: { interval: string; bar_minutes: number; horizon_minutes: Record<string, number>; days: number };
};

export type ValidationRun = {
  id: string;
  status: "running" | "done" | "failed";
  created_at: string;
  finished_at: string | null;
  progress: { done?: number; total?: number; symbol?: string | null; seconds?: number; scoring?: boolean } | null;
  error: string | null;
  params: { horizons?: number[]; origins?: number; span_years?: number; models?: string[]; heavy_models?: string[]; direction?: boolean; kind?: "daily" | "intraday"; interval?: string; days?: number };
  symbols: number;
  findings?: string[];
  report?: ValidationReport;
};

export type FinanceModel = {
  name: string;
  task: string;
  reads?: string;
  source?: string;
  license?: string;
  params?: string;
  max_context?: number;
  status: string;
  error?: string | null;
  shared?: boolean;
  non_commercial?: boolean;
  trained?: string;
};

// --- Alerts ------------------------------------------------------------------------------------------------------------

export type Channel = "telegram" | "email" | "whatsapp";

export type AlertRule = {
  id: string;
  name: string;
  text: string;
  symbol: string;
  symbol_name: string;
  metric: "price" | "change_pct";
  direction: "above" | "below" | "cross";
  level: number;
  channels: Channel[];
  repeat: "once" | "every";
  cooldown_minutes: number;
  note: string;
  enabled: boolean;
  fire_count: number;
  last_fired_at: string | null;
  created_at: string | null;
  now?: { price: number; value: number | null; time: string; market_open: boolean };
  distance_pct?: number;
  warning?: string | null;
  channel_warning?: string;
};

export type AlertEvent = {
  id: string;
  rule_id: string | null;
  kind: "price" | "report" | "test" | "portfolio" | "trading"; // trading: the paper-run watch (a data gap, a stuck trader, a restart)
  symbol: string | null;
  title: string;
  body: string;
  value: number | null;
  deliveries: Record<string, string>;
  read: boolean;
  created_at: string | null;
};

export type ChannelInfo = { ready: boolean; missing?: string[]; to?: string | null };

export type ReportSchedule = Schedule & { agent_name: string; notify: Channel[] | null };

// --- Paper portfolios --------------------------------------------------------------------------------------------------

export type PaperOrder = {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  quantity: number;
  status: "pending" | "filled" | "cancelled" | "rejected";
  price: number | null;
  charges: number | null;
  value: number | null;
  realized_pnl: number | null;
  source: "manual" | "signal" | "exit";
  signal: Record<string, unknown> | null;
  note: string;
  created_at: string | null;
  filled_at: string | null;
};

export type Holding = {
  symbol: string;
  quantity: number;
  avg_price: number;
  price: number;
  previous_close: number | null;
  price_time: string | null;
  market_open: boolean;
  value: number;
  invested: number;
  pnl: number;
  pnl_pct: number | null;
  day_pnl: number;
  exit_on: string | null;
  opened_at: string | null;
  live: boolean;
};

export type SignalSettings = { agent_id?: string | null; min_confidence: "low" | "medium" | "high"; allocation_pct: number; counts?: Record<string, number>; since?: string; last_seen?: string };

export type Portfolio = {
  id: string;
  name: string;
  kind: "manual" | "signals";
  created_at: string | null;
  settings: SignalSettings & Record<string, unknown>;
  starting_cash: number;
  cash: number;
  holdings_value: number;
  invested: number;
  total_value: number;
  total_pnl: number;
  total_return_pct: number;
  unrealized_pnl: number;
  realized_pnl: number;
  charges_paid: number;
  day_pnl: number;
  closed_trades: number;
  win_rate: number | null;
  benchmark: { symbol: string; start: number | null; now: number | null; return_pct: number | null };
  holdings: Holding[];
  orders: PaperOrder[];
  pending: number;
  signal_log?: { time: string; symbol: string; decision: string; why: string }[];
};

export type PortfolioSummary = Omit<Portfolio, "holdings" | "orders" | "signal_log"> & { holdings: number };

export type OrderPreview = {
  symbol: string;
  side: "buy" | "sell";
  quantity: number;
  price: number;
  value: number;
  charges: Record<string, number> & { total: number };
  cash: number;
  cash_after: number;
  held: number;
  market_open: boolean;
  fills: string;
  problem: string | null;
  max_quantity: number;
};

// --- Option chains -----------------------------------------------------------------------------------------------------

export type OptionSide = {
  key: string | null;
  ltp: number;
  close: number;
  change: number | null;
  oi: number;
  chg_oi: number;
  volume: number;
  bid: number;
  ask: number;
  iv: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
};

export type OptionRow = { strike: number; ce: OptionSide; pe: OptionSide; pcr: number | null };

export type OptionSummary = {
  spot: number;
  atm_strike: number;
  pcr_oi: number | null;
  pcr_volume: number | null;
  total_ce_oi: number;
  total_pe_oi: number;
  ce_chg_oi: number;
  pe_chg_oi: number;
  max_pain: number | null;
  support: number;
  resistance: number;
  atm_iv: number | null;
  days_to_expiry: number;
  expected_move: number | null;
  expected_move_pct: number | null;
  atm_straddle: number | null;
};

export type OptionChain = {
  underlying: string;
  key: string;
  symbol: string | null;
  name: string;
  expiry: string;
  expiries: { date: string; lot_size: number; weekly: boolean }[];
  lot_size: number;
  as_of: string;
  summary: OptionSummary;
  rows: OptionRow[];
  notes: string[];
};

// --- Intraday research -------------------------------------------------------------------------------------------------

export type IntradayVerdict = {
  validated: boolean;
  proven: boolean;
  run_id?: string;
  finished_at?: string;
  horizon_bars?: number;
  best_price_model?: string | null;
  mase?: number | null;
  mase_ci?: number[] | null;
  best_direction_model?: string | null;
  balanced_accuracy?: number | null;
  balanced_accuracy_ci?: number[] | null;
  symbol_beats_random_walk?: boolean | null;
  text: string;
};

export type IntradayForecast = {
  symbol: string;
  name: string;
  interval: string;
  ahead: number;
  bar_minutes: number;
  last_bar: { time: number; close: number };
  points: { time: number; likely: number; low: number; high: number }[];
  prob_up: number | null;
  expected_return: number | null;
  models: { model: string; status: string; error?: string; backtest?: { skill?: number } }[];
  validation: IntradayVerdict;
  signal: string;
  note: string;
};

// --- The autonomous intraday paper trader (/v1/trading) ---------------------------------------------------------------

export type RiskConfig = {
  capital: number; risk_per_trade_pct: number; max_daily_loss_pct: number; max_open_positions: number; max_position_pct: number;
  max_sector_pct: number; min_rr: number; max_cost_share: number; max_consecutive_losses: number; max_drawdown_pct: number;
  max_trades_per_day: number; max_spread_bps: number; stale_quote_seconds: number; revenge_cooldown_minutes: number;
  start_trading: string; no_new_after: string; square_off: string; slippage_bps: number; allow_short: boolean; leverage: boolean; futures_margin_pct: number;
  max_exposure_pct: number; correlation_limit: number; max_correlated: number; rr_floor: number; min_edge_r: number;
};

/** The trade plan: each trade's own reward to risk and holding time, and the open trade watched against it. */
export type PlanSettings = {
  adaptive: boolean; manage: boolean; with_stock_trend: boolean; max_target_r: number; breakeven_at_r: number;
  select_best?: boolean; patience?: boolean; wait_minutes?: number;
};

/** A signal that passed every check and waits for a free slot (or one scan, for something better). */
export type WaitingSignal = {
  symbol: string; underlying: string; strategy: string; side: "long" | "short"; expected_r: number; win_chance: number | null; basis: string | null;
  grade: string | null; target_r: number | null; why: string | null; since: number | null; until: number | null;
};

export type TraderSettings = {
  trade_stocks: boolean;
  index: { enabled: boolean; underlyings: IndexId[]; instrument: "options" | "futures" };
  direction: "long" | "short" | "both";
  strategies: string[];
  unvalidated: "paper_test" | "off";
  use_models: boolean;
  llm_mode: "off" | "hybrid" | "enhanced";
  llm_daily_calls: number;
  scan_seconds: number;
  monitor_seconds: number;
  min_price: number;
  min_turnover_cr: number;
  shortlist: number;
  /** Members scoring 70+ join past `shortlist`, up to this many (missing from a backend older than 16 Dec: 25 there). */
  shortlist_max?: number;
  stock_hold_max: number;
  index_hold_max: number;
  risk: RiskConfig;
  execution: ExecutionSettings;
  swing: SwingSettings;
  plan: PlanSettings;
};

export type PlanChange = {
  at: number | string | null; do: string; why: string; r?: number | null;
  stop?: { from: number | null; to: number | null } | null; target?: { from: number | null; to: number | null } | null; hold?: { from: number | null; to: number | null } | null;
};
/** How an open trade is doing against its plan (strong, on track, slow, at risk), refreshed every minute. */
export type PositionPlan = {
  status?: "strong" | "on track" | "slow" | "at risk"; notes?: string[]; r?: number; hold?: number; elapsed?: number;
  grade?: string | null; target_r?: number | null; stop_r?: number | null; last?: PlanChange | null;
};

export type TraderPosition = {
  id: string; symbol: string; underlying: string; strategy: string; side: "long" | "short"; instrument: string; qty: number; entry: number;
  price: number | null; watch_price: number | null; stop: number; target: number; pnl: number | null; r_now: number | null; mfe_r: number | null;
  mae_r: number | null; minutes: number; max_hold: number | null; margin: number | null; plan?: PositionPlan;
} & PositionExtra;

export type Meter2 = { used: number | null; limit: number | null };

export type TraderLive = {
  mode: string; paused: boolean; killed: boolean; now: number; equity: number | null; capital: number | null; realized: number | null;
  unrealized: number | null; day_pnl: number | null; day_start_equity: number | null; peak_equity: number | null; blocked: number | null;
  meters: { daily_loss: Meter2; drawdown: { pct: number | null; limit_pct: number }; open_positions: Meter2; trades_today: Meter2; losses_in_a_row: Meter2; capital_in_use: Meter2 };
  suspended: { reason: string; sticky?: boolean } | null;
  outlook: { stance: "normal" | "cautious"; summary: string; reasons: string[]; watch: string[] } | null;
  llm: { day: string; calls: number } | null;
  regime: { regime: string; why: string; metrics: Record<string, number | null>; vix?: { value: number; change_pct: number | null } };
  scan: { at?: number; members?: number; priced?: number; rejected?: number; breadth?: number | null; shortlist?: string[]; sectors?: Record<string, number>; nifty_change_pct?: number | null; minutes_open?: number; stats_ready?: boolean; history_missing?: Record<string, number> };
  positions: TraderPosition[];
  waiting?: WaitingSignal[];
  counts: Record<string, number>;
  last_error: string | null;
  last_error_at?: number | null; // epoch seconds
} & TraderLiveExtra;

export type TradingDayReport = {
  day: string; trades: number; still_open: number; wins: number; losses: number; win_rate: number | null; net: number | null; gross: number | null;
  charges: number | null; avg_r: number | null; best: { symbol: string; net: number; r: number; strategy: string } | null;
  worst: { symbol: string; net: number; r: number; strategy: string } | null;
  by_strategy: Record<string, { trades: number; net: number | null; avg_r: number | null; win_rate: number | null }>;
  by_exit: Record<string, number>; signals: number; rejected_by_stage: Record<string, number>; top_rejections: { reason: string; count: number }[];
  went_wrong: { text: string; count: number }[]; went_right: { text: string; count: number }[]; regime: string;
  equity: { start: number | null; end: number | null; change_pct: number | null }; llm_calls: number;
  shadow_outcomes?: Record<string, number>; latency_ms?: number | null;
};

export type TradingDay = { day: string; mode: string; start_equity: number; end_equity: number | null; report: TradingDayReport | null; llm_review: { summary: string; went_well: string[]; went_wrong: string[]; for_tomorrow: string[] } | null };

export type TradingAgent = {
  id: string; name: string; status: "stopped" | "running" | "paused" | "killed"; settings: TraderSettings; created_at: string; updated_at: string;
  running: boolean; live: TraderLive | null; state: Record<string, unknown>;
  /** false = a paper-only server (LIVE_TRADING_ENABLED off): the real broker cannot be chosen. */
  real_orders_enabled?: boolean;
  /** A single-strategy server (SINGLE_STRATEGY): the agent trades ATPS only, on paper, within its risk limits. */
  single_strategy?: boolean;
  totals?: { trades: number; net: number; wins: number }; last_day?: TradingDay | null; live_problem?: string | null;
  summary?: { equity: number | null; day_pnl: number | null; realized: number | null; open: number } | null; trades?: number;
};

export type TradeReview = {
  outcome: "win" | "loss" | "flat"; right: string[]; wrong: string[]; lessons: string[]; factors: Record<string, string>;
  quality?: "good" | "mixed" | "poor"; verdict?: string; quality_points?: { ok: boolean; text: string }[]; llm_note?: string; notes?: string[];
};

export type Check = { check: string; ok: boolean; detail: string };

export type TradingTrade = {
  id: string; mode: string; status: "open" | "closed"; strategy_id: string; strategy: string; timeframe: string; symbol: string; underlying: string;
  sector: string; instrument: "equity" | "future" | "option"; side: "long" | "short"; qty: number; lot: number; entry_price: number; watch_entry: number;
  stop: number; target: number; cur_stop: number; entry_time: string; exit_time: string | null; exit_price: number | null; exit_reason: string | null;
  gross: number | null; charges: number | null; net: number | null; r: number | null; risk_rupees: number; margin: number;
  mfe_r: number | null; mae_r: number | null; outcome?: string | null; quality?: string | null;
  /** A data gap (Backend app/trading/gaps.py): minutes held with no price; an exit price still waiting for Upstox's 1-minute bars; one put right from them. */
  gap_minutes?: number | null; price_pending?: boolean; repriced?: boolean;
  decision?: Record<string, unknown> & { checks?: Check[]; notes?: string[]; size_factor?: number; latency_ms?: number; learner?: { verdict: string; estimate_r: number; why: string }; models?: { calls?: Record<string, number>; prob_up?: number | null; error?: string }; rules?: Record<string, string | null>; explain?: { long?: unknown; short?: unknown } };
  review?: TradeReview | null; path?: number[][] | null;
  // the trade history and the full report
  agent_id?: string; day?: string; agent?: string | null; held_minutes?: number | null;
  story?: TradeStory; money?: TradeMoney; orders?: TradeOrderRow[]; timeline?: TradeMoment[];
  partials?: { qty: number; price: number; why: string; r_level?: number }[];
};

/** Why a trade was taken and closed, and what came of it, in plain words (from what the trader saved). */
export type TradeStory = { taken: string[]; exit: string; result: string | null; plan?: TradePlanStory | null; data_gap?: string | null };
/** The plan set at entry (target, holding time, why) and every change made to it while the trade was open. */
export type TradePlanStory = {
  target_r: number | null; base_r: number | null; hold: number | null; base_hold: number | null; grade: string | null; score: number | null;
  reasons: string[] | null; notes: string[] | null; p_win: number | null; p_source: string | null; ev_r: number | null; reach_r: number | null;
  final: { target_r?: number | null; hold?: number | null; extended?: number | null; hold_extended?: number | null; cut?: boolean | null };
  changes: PlanChange[]; stock_trend?: { own: string; rs: number | null } | null;
};
export type TradeMoney = {
  gross: number | null; entry_charges: number | null; exit_charges: number | null; charges: number | null; net: number | null;
  capital_used: number | null; return_pct: number | null; r: number | null; risk_rupees: number | null;
};
export type TradeOrderRow = {
  id: string; purpose: string; broker: string; symbol: string; side: string; order_type: string; qty: number; filled_qty: number;
  limit_price: number | null; trigger_price: number | null; avg_price: number | null; status: string; reason: string | null; created_at: string | null;
};
export type TradeMoment = { at: string | null; kind: string; text: string };

export type TradeSummary = {
  trades: number; closed: number; open: number; wins: number; losses: number; win_rate: number | null; net: number | null; gross: number | null;
  charges: number | null; avg_win: number | null; avg_loss: number | null; best: number | null; worst: number | null; avg_r: number | null;
};
export type TradeHistory = {
  start: string | null; end: string; totals: TradeSummary; days: { day: string; summary: TradeSummary; trades: TradingTrade[] }[];
  agents: { id: string; name: string }[]; capped: boolean;
};

export type TradingEvent = { id: string; kind: string; symbol: string | null; message: string; data: Record<string, unknown> | null; at: string };

export type Decision = {
  at: number; strategy_id: string; strategy_name: string; symbol: string; side: string; timeframe: string; result: "taken" | "rejected" | "duplicate" | "order";
  reason?: string; stage?: string; checks?: Check[]; notes?: string[]; rr?: number | null; entry_est?: number | null; stop?: number | null; target?: number | null;
  regime?: string; latency_ms?: number; size_factor?: number; qty?: number; price?: number; instrument?: string; traded?: string;
  learner?: { verdict: string; estimate_r: number; why: string }; models?: { prob_up?: number | null; calls?: Record<string, number>; error?: string };
  scorecard?: ScoreRow[]; tags?: string[]; restriction?: string | null; order_id?: string; limit?: number | null;
  allocation?: { factor: number; why: string; n?: number } | null;
  /** The single strategy (ATPS): the setup's quality score, and the stop entry's price (in once the price crosses it). */
  quality?: AtpsQuality | null; trigger?: number | null;
};

/** ATPS's trade quality score (Backend app/trading/atps.py assess): parts out of 100 and every mandatory condition that failed. */
export type AtpsQuality = {
  score: number; band: "high priority" | "eligible" | "watchlist" | "reject"; min_score: number; failed: string[]; ai_checked: boolean; rr: number; room_r: number | null;
  parts: { key: string; label: string; points: number; max: number; ok: boolean; why: string }[];
};

/** GET /v1/trading/atps: the single strategy, as the server holds the agent to it. */
export type AtpsInfo = {
  on: boolean; id: string[]; name: string; version: string; config: Record<string, unknown>;
  timeframes: Record<"stocks" | "index", { watchlist: string; trend: string; confirm: string; entry: string; hold: string }>;
  weights: { key: string; label: string; max: number }[]; bands: { from: number; decision: string }[]; locks: { setting: string; rule: string }[]; flow: string[];
  strategies: TradingStrategy[];
};

export type TraderScanRow = {
  symbol: string; name: string; industry: string; score: number; bias: "long" | "short" | null; reject: string | null; ltp?: number; change_pct?: number;
  vwap_dist_pct?: number | null; range_position?: number; rvol_day?: number | null; move_atr?: number | null; spread_bps?: number | null;
  turnover_cr?: number | null; sector_change_pct?: number | null; parts?: Record<string, number>;
};

export type ReplayRun = {
  id: string; agent_id: string; agent: string; day: string; status: "loading" | "running" | "done" | "failed" | "cancelled"; progress: number; note: string;
  symbols: number; index: boolean; models: boolean; started: number; finished?: number; counts?: Record<string, number>;
  summary?: Partial<TraderLive>;
  load?: {
    members: number; futures: string[]; missing: string[]; errors: Record<string, string>; notes?: string[]; market_from?: Record<string, string>;
    /** Where the previous closes and the stocks' daily numbers came from (official daily candles, as live). */
    accuracy?: { official_prev_close: number; prev_close_from_bars: number; vix: boolean; stats: string };
  };
  /** Seconds this replay waited so a live trader's scan went first. */
  waited_for_live_s?: number;
  /** Learning samples of earlier replays of the same day removed (a day teaches once). */
  replaced_samples?: number;
};

export type StrategyDef = Record<string, unknown> & { name: string; timeframe: string; direction: string; instruments?: string; description?: string };

export type BacktestScore = {
  trades: number; wins?: number; win_rate?: number; avg_r?: number; median_r?: number; avg_r_ci90?: (number | null)[]; profit_factor?: number | null;
  net_rupees?: number; charges_rupees?: number; max_drawdown_r?: number; avg_minutes?: number | null; verdict: "too_few" | "losing" | "validated" | "unproven"; why: string;
  in_sample?: { trades: number; avg_r: number | null }; out_of_sample?: { trades: number; avg_r: number | null };
  by_side?: Record<string, { trades: number; win_rate: number; avg_r: number }>; by_regime?: Record<string, { trades: number; win_rate: number; avg_r: number }>;
  by_time?: Record<string, { trades: number; win_rate: number; avg_r: number }>; by_exit?: Record<string, { trades: number; win_rate: number; avg_r: number }>;
  by_symbol?: Record<string, { trades: number; win_rate: number; avg_r: number }>;
  hindsight?: { trades: number; grid: { stop: number; target: number; avg_r: number; win_rate: number }[]; current: { avg_r: number } | null; best: { stop: number; target: number; avg_r: number } | null };
  sample?: Record<string, unknown>[]; setup?: { timeframe: string; days: number; instruments: string[]; bars: number; problems: string[]; seconds: number; costs: string; plan?: string | null };
  at?: number;
} & BacktestExtra;

export type TradingStrategy = {
  id: string; name: string; source: "builtin" | "user" | "words"; status: "active" | "paused"; status_note: string; definition: StrategyDef;
  timeframe: string; instruments: string; direction: string; description: string; rules: Record<string, string | null> | null; live_only: boolean;
  error: string | null; backtest: BacktestScore | null; verdict: string; live: { trades: number; win_rate: number; avg_r: number } | null; updated_at: string | null;
  version: number | null;
  /** Switched on for trading by the owner (single-strategy server): only switched-on strategies trade. */
  trading?: boolean;
  /** Why it cannot be switched on (a swing strategy, rules that do not read); null when it can. */
  switch_refusal?: string | null;
  /** Its last backtest validated it (a validated backtest alone is not permission to trade: see governance). */
  validated?: boolean;
  /** What it may do (the validated-strategy gate): only an approved version of the master strategy (ATPS) paper-trades on
   *  its own; every other switched-on strategy is watched in shadow only (checked, its would-be trade recorded, none placed). */
  governance?: StrategyGovernance;
  /** Where it trades (Strategies page): one index or several (or all), every Nifty 500 stock or only the ones picked. */
  markets?: StrategyMarkets;
  /** Its code in the predefined strategy library (Market intelligence page); template: one of the 19 added 22 Dec. */
  library?: { code: string; concept: string; title: string; template: boolean } | null;
  /** How it uses each market intelligence engine (research only when absent) and the chart the mandatory ones read. */
  intelligence?: Record<string, "context" | "confirmation" | "mandatory" | "research_only">;
  intelligence_tf?: string | null;
  /** One of the strategy trial's eleven (Strategy trial page): trades only in its own paper book, never in the auto trader. */
  own_book?: boolean;
  rotation?: { score: string; top: number; rebalance: "weekly" | "monthly" | "half_yearly"; gate?: string | null } | null;
  /** The strategy trial's: which code trades it (its published rules), its group, where it trades, and how far its source was checked. */
  trial?: {
    kind: string; category: string; universe: "nifty50" | "nifty100" | "nifty200" | "gem"; source: string;
    verified: "verified" | "partly" | "pending"; pending: string[]; rules: Record<string, string>;
  } | null;
};

export type StrategyGovernance = {
  status: "approved" | "failed" | "unvalidated" | "not_master" | "trial";
  mode: "paper" | "shadow" | "off" | "trial";
  why: string;
};

/** Shadow monitoring: the would-be trades of a strategy switched on without permission to paper-trade. */
export type ShadowRecord = {
  strategy: string;
  summary: {
    trades: number; sessions: number; from: string | null; to: string | null; win_rate: number | null; avg_net_r: number | null;
    total_net_r: number | null; profit_factor: number | null; note: string;
  };
  trades: {
    symbol: string; side: string; day: string; entry_minute: number | null; timeframe: string | null; r: number | null; cost_r: number | null;
    rr: number | null; exit_reason: string | null; label_target_first: boolean | null; regime: string | null; version: number | null;
  }[];
};

/** The indices with options and futures a strategy can trade. */
export type IndexId = "NIFTY" | "BANKNIFTY" | "FINNIFTY" | "MIDCPNIFTY" | "NIFTYNXT50" | "SENSEX" | "BANKEX";

export type StrategyMarkets = { index: IndexId[] | "all"; stocks: string[] | "all" };

/** GET /v1/trading/markets: what the Strategies page offers to choose from. */
export type MarketsInfo = {
  indices: { id: IndexId; name: string; exchange: string; options: string; future: { contract: string; lot_size: number } | null }[];
  default_index: IndexId[];
  max_stocks: number;
  stocks: { symbol: string; name: string; industry: string }[];
  not_tradable: string;
};

export type StrategyVersion = {
  version: number; name: string; why: string; at: string | null; rules: Record<string, string | null>; definition: StrategyDef; current: boolean;
  backtest: Pick<BacktestScore, "verdict" | "why" | "trades" | "win_rate" | "avg_r" | "profit_factor" | "net_rupees" | "max_drawdown_r" | "at" | "setup"> | null;
};

export type IndicatorInfo = {
  id: string; name: string; category: string; description: string; params: { name: string; label: string; default: number | string; min: number; max: number; choices: string[] }[];
  outputs: { name: string; label: string }[]; overlay: boolean; signal: boolean; needs_volume: boolean;
};

export type IndicatorCatalog = {
  categories: { id: string; label: string }[]; indicators: IndicatorInfo[]; context: Record<string, string>; ops: string[]; timeframes: string[];
  operand_timeframes: string[]; regimes: string[]; unavailable: { name: string; why: string }[];
  tags?: Record<string, string>; formula?: { prices: string[]; helpers: string[]; max_length: number; example: string; how: string };
};

export type LearnFactor = { factor: string; label: string; value: string; value_label?: string; trades: number; weight: number; win_rate: number | null; avg_r: number; learned_r: number; effect_r: number; reliable: "losing" | "winning" | null };

export type LearnSlice = { value: string; trades: number; weight: number; win_rate: number | null; avg_r: number; learned_r: number };

export type Proposal = { strategy: string; strategy_name?: string; kind: "stop_target" | "pause"; trades: number; change: Record<string, number | string>; text: string; evidence?: Record<string, unknown> };

export type LearningView = {
  summary: { trades: number; by_source: Record<string, number>; avg_r: number | null; win_rate: number | null };
  factors: LearnFactor[];
  models: { model: string; timeframe: string; hits: number; misses: number; hit_rate: number; weight: number; muted: boolean }[];
  breakdown: {
    regime: LearnSlice[]; instrument: LearnSlice[]; source: LearnSlice[];
    models: { model: string; by: "regime" | "instrument"; value: string; hits: number; misses: number; hit_rate: number }[];
  };
  meta: MetaChampion & { state: string; useful: boolean; note: string; trades?: number; live_trades?: number; win_rate?: number; models?: { model: string; auc: number | null; brier: number | null; base_brier: number | null; useful: boolean; tested: number }[]; history?: { at: number; trades: number; useful: boolean }[] };
  proposals: Proposal[]; proposals_at?: number;
  allocation?: AllocationRow[];
};

// --- Events calendar, fundamental health, news sentiment ------------------------------------------------------------

export type EventKind = "results" | "dividend" | "split" | "bonus" | "board_meeting" | "expiry" | "rbi_policy" | "cpi" | "gdp" | "budget" | "custom";
export type EventImpact = "high" | "medium" | "low";

export type MarketEvent = {
  id: string; kind: EventKind; kind_label: string; symbol: string | null; symbol_name: string | null; date: string; time: string | null;
  title: string; impact: EventImpact; source: string; restrict_before_minutes: number | null; restrict_after_minutes: number | null;
  restrict_custom: boolean; tentative: boolean; note: string; created_by: "system" | "user"; editable: "all" | "restriction";
  restriction: { blocks: boolean; applies_to: "symbol" | "all" | "index" | null; from: string | null; until: string | null; text: string; active: boolean };
  updated_at: string | null;
};

type SyncStats = { added: number; updated: number; removed: number };

export type EventsRefresh = {
  at?: string; seconds?: number; official?: SyncStats; yahoo?: SyncStats & { symbols: number }; expiries?: SyncStats & { groups: string[]; note?: string };
  holidays_known?: string[]; errors: string[];
};

export type EventsList = {
  from: string; to: string; events: MarketEvent[]; restricting_now: string[]; kinds: Record<EventKind, string>; last_refresh: EventsRefresh | null;
  timezone: string; how: string;
};

export type EventInput = {
  kind: EventKind; symbol?: string | null; date: string; time?: string | null; title: string; impact?: EventImpact; source?: string | null;
  restrict_before_minutes?: number | null; restrict_after_minutes?: number | null; note?: string;
};

export type EventUpdate = Partial<EventInput> & { reset_restriction?: boolean };

export type HealthPart = {
  key: string; label: string; weight: number; status: "ok" | "not_enough_data" | "not_applicable"; score: number | null; sentence: string;
  numbers: { key: string; label: string; value: number | null; display: string }[];
};

export type FundamentalHealth = {
  symbol: string; name: string; sector?: string | null; industry?: string | null; status: "ok" | "not_applicable" | "not_enough_data" | "unavailable";
  applicable: boolean; reason?: string; score: number | null; grade: string | null; grade_label?: string | null; summary?: string; parts: HealthPart[];
  parts_scored?: number; parts_applicable?: number; parts_total?: number; financial?: boolean; latest_quarter?: string | null; data_age_days?: number | null;
  fetched_at: string; source: string;
};

export type SentimentHeadline = { title: string; source: string; published: string | null; link: string; label: string | null; score: number | null; age_minutes: number | null };

export type NewsShock = {
  active: boolean; burst: boolean; cluster: "negative" | "positive" | null; direction: string; reason: string; window_minutes: number; headlines_1h: number;
  normal_per_hour: number; average_1h: number | null; since: string | null;
};

export type NewsSentimentView = {
  symbol: string | null; name: string; scope: "symbol" | "market"; query: string; score: number | null; label: "positive" | "negative" | "neutral" | "unknown" | "no_news";
  counts: { last_1h: number; last_24h: number; last_7d: number; labels_24h: Record<"positive" | "neutral" | "negative", number> }; normal_per_hour: number;
  shock: NewsShock; model_ok: boolean | null; scored_by: string | null; headlines: SentimentHeadline[]; top: SentimentHeadline[]; note: string | null;
  fetched_at: string; cache_seconds: number;
};
