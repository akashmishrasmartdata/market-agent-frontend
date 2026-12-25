// The trading control room's API and types: orders and hand-made changes, swing positions, the safety and governance
// engine (global kill switch, limits, circuit breakers, live permission, audit log), the portfolio across traders and
// the status of the 17 engines. Kept apart from api.ts / types.ts; the request helpers come from api.ts.

import { http } from "./api";

const { get, post, put, del, q } = http;

export type ExecutionSettings = { broker: "paper" | "upstox"; max_order_value: number; protective_stop: boolean };
export type SwingSettings = { enabled: boolean; strategies: string[]; capital_pct: number; max_positions: number; universe: number };

export type TradingOrder = {
  id: string; trade_id: string | null; purpose: string; broker: string; broker_order_id: string | null; symbol: string; side: "buy" | "sell";
  order_type: string; qty: number; filled_qty: number; limit_price: number | null; trigger_price: number | null; avg_price: number | null;
  status: "pending" | "open" | "partial" | "filled" | "cancelled" | "rejected" | "failed" | "expired"; reason: string | null; created_at: string | null; updated_at: string | null;
};

export type PendingOrder = {
  order_id: string; symbol: string; underlying: string; strategy: string; side: string; qty: number; limit: number; stop: number; target: number; placed: number; expires: number;
  /** Real orders: where it rests, how much of it filled so far, and why Upstox has not cancelled it yet. */
  broker?: string; filled?: number; cancel_error?: string | null;
  /** A stop entry (ATPS): goes in at the market once the price crosses this (a buy) or breaks it (a sale). */
  trigger?: number | null;
};

export type SwingPosition = {
  id: string; symbol: string; strategy: string; qty: number; entry: number | null; stop: number | null; cur_stop: number | null; target: number | null;
  last: number | null; pnl: number | null; days: number | null; entry_time: number; mfe_r: number | null; mae_r: number | null;
};

export type SwingSignal = { strategy_id: string; strategy_name: string; symbol: string; close: number | null; stop: number | null; target: number | null; skipped?: string; ordered?: boolean; validated?: boolean };

export type SwingSnapshot = {
  enabled: boolean; settings: SwingSettings; notional: number; mtm: number; positions: SwingPosition[];
  orders: { kind: "entry" | "exit"; symbol: string; strategy_name?: string; why?: string; day: string; close?: number; stop?: number; target?: number; trade_id?: string }[];
  last_check: { day?: string; at?: number; checked?: number; strategies?: string[]; tags?: string[]; blocked?: string | null; signals?: SwingSignal[]; exits?: string[]; problems?: string[]; error?: string; running?: boolean };
};

export type Gate = { gate: string; open: boolean };
export type LiveStatus = { live: boolean; gates: Gate[]; permission: { granted_at: string; max_order_value: number; note: string } | null };
export type BrokerStatus = LiveStatus & { broker: string; note: string };

export type ScoreRow = { analysis: string; result: string; ok: boolean | null };

/** Where the newest 1-minute bars came from: the feed's finished minutes (REST kept) or REST asked again, and the
 * feed's minutes checked against REST's (differed: a value was not the same; missed: REST had a minute the feed did not). */
export type BarSources = { from_feed: number; over_rest: number; minutes_checked: number; minutes_differed: number; feed_missed: number };
/** One scan's parts in ms; late_s: how long after the minute's end it started (live only). */
export type ScanParts = { late_s: number | null; quotes_ms: number | null; bars_ms: number | null; rules_ms: number | null; models_wait_ms: number | null; decide_ms: number | null; total_ms: number | null };
export type TraderSpeed = {
  scans: number;
  /** Medians of the last 60 scans. */
  scan: ScanParts;
  last_scan: (Partial<ScanParts> & { at?: number; instruments?: number; signals?: number }) | null;
  /** Today's signals: seconds from their bar's end to the decision. */
  signal_delay_s: { median: number | null; p95: number | null; n: number };
  decision_ms: { median: number | null; p95: number | null };
  /** Direction models: scored with today's kept model (ms) or trained (seconds). */
  models: { scored: number; trained: number; scored_ms: number | null; trained_ms: number | null };
  bars: BarSources | null;
};

/** What the trader's live snapshot adds to TraderLive (types.ts). */
export type TraderLiveExtra = {
  pending?: PendingOrder[]; broker?: BrokerStatus; trading_blocked?: string | null; caution?: string[];
  /** Upstox's WebSocket feed for this trader (null: no feed here, prices are asked for every few seconds). */
  price_feed?: { live: boolean; error: string | null; instruments: number; hot: number; quotes_from_feed: number; quotes_over_rest: number; bars?: BarSources } | null;
  /** How fast the trader is: the scans' parts, bar end → decision, models scored or trained, where the bars came from. */
  speed?: TraderSpeed;
  reconciled?: { at: number; ok?: boolean; mismatches?: unknown[]; note?: string } | null; swing?: SwingSnapshot;
  regime?: { tags?: string[]; event?: string; ml?: { turbulent_prob?: number | null; state?: string | null; anomaly_score?: number | null; expected_volatility_pct?: number | null; errors?: Record<string, string> } };
};

export type PositionExtra = {
  qty0?: number; partials?: { qty: number; price: number; why: string; r_level?: number }[]; scale_out?: { at_r: number; fraction: number } | null; stop_order?: boolean;
  /** "upstox": a real position (its exits go to Upstox whatever the settings say now); exit_error: a real exit Upstox has not filled yet. */
  broker?: string; exit_error?: string | null;
};
/** What is still open at Upstox after a kill switch (a real position or order it could not close yet). */
export type StillOpen = { symbol: string; why: string; trade_id?: string; order_id?: string; agent_id?: string };

export type Limits = { max_daily_loss_all_pct: number; max_open_all: number; max_exposure_all_pct: number };
export type Breakers = {
  nifty_move_pct: number; nifty_window_minutes: number; halt_minutes: number; stale_data_seconds: number; max_order_failures: number;
  max_entries_per_minute: number; caution_size: number;
};
export type ActiveBreaker = { why: string; until: number | null; scope: string; kind: "halt" | "caution"; at: number };

export type GovernanceView = {
  kill_all: boolean; kill_reason: string; killed_at: number | null; limits: Limits; breakers: Breakers; active: Record<string, ActiveBreaker>;
  live: Record<string, { granted_at: string; max_order_value: number; note: string }>; live_phrase: string; live_trading_enabled: boolean; trading_token_set: boolean;
  paper_only?: boolean; paper_only_text?: string | null;
  portfolio_room: string | null; traders: ({ agent_id: string; name: string; status: string; broker: string } & LiveStatus)[];
};

export type AuditEntry = { id: string; at: string; actor: string; action: string; target: string | null; detail: string; data: Record<string, unknown> | null };

export type ShareRow = { name: string; notional: number | null; positions: number; pnl: number | null; pct: number | null };

export type AllocShare = { strategy: string; strategy_name?: string; share: number; factor?: number | null; n?: number | null; p_positive?: number | null };

export type PortfolioView = {
  traders: { agent_id: string; name: string; status: string; capital: number | null; equity: number | null; day_pnl: number | null; open: number; exposure: number | null }[];
  totals: { capital: number | null; equity: number | null; day_pnl: number | null; exposure: number | null; exposure_pct: number | null; net_long_pct: number | null; positions: number; unrealized: number | null };
  by_sector: ShareRow[]; by_instrument: ShareRow[]; by_direction: ShareRow[]; by_holding: ShareRow[];
  largest: { trader: string; agent_id: string; id: string; symbol: string; sector: string; instrument: string; side: string; holding: string; qty: number; notional: number | null; pnl: number | null; pct: number | null; strategy: string }[];
  correlation: { symbols: string[]; matrix: (number | null)[][]; days: number; high_pairs: { a: string; b: string; corr: number }[] };
  limits: Limits & { room: string | null; kill_all: boolean };
  allocation: { regime: string | null; shares: AllocShare[]; any: AllocShare[] };
};

export type Engine = { key: string; name: string; what: string; status: "ok" | "warn" | "off"; facts: string[]; page: string | null; note: string | null };
export type EnginesView = { at: number; engines: Engine[]; ok: number; total: number };

export type AllocationRow = { regime: string; strategy: string; strategy_name: string; n: number; mean_r: number | null; belief_r: number | null; p_positive: number | null; p_best: number | null; factor: number; why: string };

export type MetaChampion = {
  champion?: { model_id?: string; auc: number | null; at: number; trades: number } | null; previous?: { auc: number | null } | null; decision?: string | null;
  live_check?: { trades: number; brier: number | null; base_brier: number | null; worse_than_base: boolean } | null;
};

export type BacktestExtra = {
  sharpe?: number | null; sortino?: number | null; days_traded?: number; worst_day_rupees?: number | null; expectancy_r?: number; expectancy_rupees?: number;
  avg_win_r?: number | null; avg_loss_r?: number | null; payoff_ratio?: number | null; partial_exits?: number;
  walk_forward?: { folds: { fold: number; trades: number; avg_r: number; win_rate: number }[]; positive: number | null; consistent?: boolean; note: string };
  stress?: {
    costs_doubled: { avg_r: number }; slippage_plus_5bps: { avg_r: number }; without_best_5pct: { avg_r: number; removed: number };
    monte_carlo: { runs: number; drawdown_r_95: number; drawdown_r_median: number; chance_of_ending_down: number };
  };
  leakage?: { checked: number; leaks: { symbol: string; bar: number; side: string }[]; ok: boolean | null; note: string };
  counts?: Record<string, number>; note?: string; avg_days?: number | null;
  /** Sessions in the test (days with no trade count as 0 in Sharpe and Sortino). */
  days?: number;
  /** How the test read the market: as live, the Nifty's 5-minute bars, India VIX and official closes. */
  market?: { regime: string; vix: boolean; vix_volatile_bars: number; official_closes: number };
  /** False when the test was smaller than the standard one, so the strategy's saved verdict was left as it was. */
  saved?: boolean; not_saved_why?: string;
};

/** Paper results (or replayed ones) of a strategy's current rules against its backtest. */
export type PaperCheck = {
  trades: number; avg_r: number | null; win_rate: number | null; ci90: (number | null)[];
  verdict: "worse" | "better" | "in_line" | "too_few" | "no_backtest"; why: string;
};
export type LiveVsBacktestRow = {
  strategy: string; name: string; version: number | null;
  backtest: { verdict: string | null; trades: number | null; avg_r: number | null; win_rate: number | null; ci90?: (number | null)[] | null; at?: number | null } | null;
  live: PaperCheck; replay: PaperCheck;
};
export type ReplayBrief = { strategy_name: string; underlying: string; side: string; instrument: string; entry_ts: number | null; watch_entry: number; r: number | null; exit_reason: string | null };
export type ReplayVsLive = {
  run: string; day: string; verdict: "close" | "differs" | "no_live"; why: string; limits: string;
  summary: {
    live_trades: number; replay_trades: number; matched: number; only_live: number; only_replay: number; agreement: number | null;
    median_entry_diff_bps: number | null; avg_r_diff: number | null; same_exit: number | null; live_r: number; replay_r: number;
  };
  pairs: {
    strategy: string; symbol: string; side: string; live_id: string; replay_id: string; entry_gap_s: number; entry_diff_bps: number | null;
    live_r: number | null; replay_r: number | null; r_diff: number | null; live_exit: string | null; replay_exit: string | null; same_exit: boolean; instruments: string | null;
  }[];
  only_live: ReplayBrief[]; only_replay: ReplayBrief[];
};

export const desk = {
  liveVsBacktest: () => get<{ strategies: LiveVsBacktestRow[]; min_trades: number }>("/v1/trading/live-vs-backtest"),
  replayVsLive: (agentId: string, runId: string) => get<ReplayVsLive>(`/v1/trading/agents/${agentId}/replays/${runId}/vs-live`),
  orders: (agentId: string, params: { mode?: string; status?: string; limit?: number } = {}) => get<{ orders: TradingOrder[] }>(`/v1/trading/agents/${agentId}/orders${q(params)}`),
  exitTrade: (agentId: string, tradeId: string, fraction = 1) => post<{ closed: boolean | string }>(`/v1/trading/agents/${agentId}/trades/${tradeId}/exit`, { fraction }),
  /** A real position already closed in Upstox by hand: marked closed here at that price (no order is sent). */
  markClosedInUpstox: (agentId: string, tradeId: string, price: number) =>
    post<{ closed: boolean; price: number; warning?: string }>(`/v1/trading/agents/${agentId}/trades/${tradeId}/exit`, { fraction: 1, closed_in_upstox_at: price }),
  modifyTrade: (agentId: string, tradeId: string, body: { stop?: number; target?: number }) =>
    post<{ stop: number; target: number; warning?: string }>(`/v1/trading/agents/${agentId}/trades/${tradeId}/modify`, body),
  cancelOrder: (agentId: string, orderId: string) => post<{ cancelled: boolean }>(`/v1/trading/agents/${agentId}/orders/${orderId}/cancel`),
  modifyOrder: (agentId: string, orderId: string, limit: number) => post<{ limit: number }>(`/v1/trading/agents/${agentId}/orders/${orderId}/modify`, { limit }),
  cancelSwingOrder: (agentId: string, symbol: string) => del(`/v1/trading/agents/${agentId}/swing/orders/${encodeURIComponent(symbol)}`),
  governance: () => get<GovernanceView>("/v1/trading/governance"),
  updateGovernance: (body: { limits?: Limits; breakers?: Breakers }) => put<GovernanceView>("/v1/trading/governance", body),
  killAll: (reason: string) => post<{ kill_all: boolean; closed: number; traders: number; still_open?: StillOpen[] }>("/v1/trading/governance/kill-all", { reason }),
  releaseAll: () => post<{ kill_all: boolean; note: string }>("/v1/trading/governance/release-all"),
  clearBreaker: (name: string) => del(`/v1/trading/governance/breakers/${encodeURIComponent(name)}`),
  grantLive: (agentId: string, body: { phrase: string; max_order_value: number; note?: string }) => post<GovernanceView>(`/v1/trading/agents/${agentId}/live`, body),
  revokeLive: (agentId: string) => del(`/v1/trading/agents/${agentId}/live`),
  audit: (params: { target?: string; limit?: number } = {}) => get<{ entries: AuditEntry[] }>(`/v1/trading/audit${q(params)}`),
  portfolio: () => get<PortfolioView>("/v1/trading/portfolio"),
  engines: () => get<EnginesView>("/v1/trading/engines"),
};
