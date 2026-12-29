// The strategy trial (backend app/trading/trial.py, routes /v1/trading/trial): eleven published strategies on their
// published rules, each in a paper book of its own (₹10 lakh), side by side. Switching one on or off is its own strategy
// switch (api.switchStrategy). In market hours the books trade live (app/trading/trial_live.py, STRATEGY_TRIAL_LIVE):
// the open's orders, the stops, the SAR's buy stops and Bollinger's 5-minute bars. Paper only: no order is ever sent.

import { http } from "./api";

const { get, post } = http;

export type TrialClosed = {
  symbol: string; side?: "long" | "short"; qty: number; entry_day: string; entry: number; exit_day: string; exit: number; net: number; ret_pct: number;
  why: string; entry_time?: string; exit_time?: string;
  /** false: a part sold (a portfolio's trim back to its weight); the position's last sale closes the trade. */
  full?: boolean;
  /** The strategy's rules version the book traded. */
  rules_version?: number | null;
};
/** An order placed at a close, filled at the next session's open (the realistic fill). */
export type TrialOrder = { symbol: string; side: "buy" | "sell"; why: string; placed: string; init_stop?: number; stop?: number };
/** A Parabolic SAR buy stop resting for the session: bought when the high touches its level. */
export type TrialStopOrder = { symbol: string; side: "buy"; level: number; rank: number | null; placed: string };
export type TrialBought = { symbol: string; qty: number; price: number; why: string };
export type TrialActions = { day: string; sold: TrialClosed[]; bought: TrialBought[]; note: string; trades?: TrialClosed[]; orders?: TrialOrder[] | null };
export type TrialPosition = {
  symbol: string; qty: number; entry: number; day: string; last: number | null; pnl: number | null;
  /** ADX, Ichimoku, Parabolic SAR: the stop for the next session. */
  stop?: number | null;
  weight_pct?: number | null;
};

export type TrialBook = {
  sid: string; name: string; started_day: string; days: number; value: number; return_pct: number; max_drawdown_pct: number; cash: number;
  open: number; positions: TrialPosition[]; closed: number; win_rate: number | null; avg_win_pct: number | null; avg_loss_pct: number | null;
  payoff: number | null; charges: number; last_day: string | null; last_actions: TrialActions | null; nifty_change_pct: number | null;
  /** The NSE index strategies: the review the book holds (e.g. 2026-09) and how it was made. */
  review?: string | null; review_why?: string | null;
  /** closed: finished positions (a portfolio's trims are part of one); sells: every sale, trims included. */
  sells?: number; slippage?: number;
  /** next_open: a signal at a close is filled at the next session's open; close: at that close (as published). */
  fill?: "next_open" | "close"; rules_version?: number | null; orders?: TrialOrder[];
};

/** A book kept when its rules (or the trial's engine) changed, or when it was reset: never deleted. */
export type TrialArchived = TrialBook & {
  key: string | null; archived_at: number | null; archived_day: string | null; why: string | null; engine: string | null;
  /** A book of another engine or other rules that the next run archives (until then listed here, never dropped). */
  waiting?: boolean;
};

export type TrialBench = { name: string; return_pct?: number | null; cagr_pct?: number | null; max_drawdown_pct?: number | null; from?: string; to?: string };

/** A backtest of the same rules before the trial (the same code): what they did, not what they will do. */
export type TrialRef = {
  from: string | null; to: string | null; days: number; return_pct: number; max_drawdown_pct: number; closed: number; open: number;
  win_rate: number | null; avg_win_pct: number | null; avg_loss_pct: number | null; payoff: number | null; charges: number;
  nifty_change_pct: number | null; trades_bought: number;
  cagr_pct?: number | null; sharpe?: number | null; sortino?: number | null; profit_factor?: number | null; avg_hold_days?: number | null;
  turnover_x_year?: number | null; invested_pct?: number | null; years?: number | null;
  /** Before costs: the charges and slippage added back. */
  gross_return_pct?: number | null; gross_cagr_pct?: number | null; costs_pct_of_capital?: number | null; slippage?: number | null; sells?: number;
  fill?: string;
  /** The total-return benchmark over the same days (Nifty 50 TRI; the index strategies: their own index's TRI and its parent's). */
  benchmark?: TrialBench | null; benchmark2?: TrialBench | null;
  /** The same rules filled at the signal's close, as the source publishes them. */
  published_fill?: { return_pct: number; cagr_pct: number | null; max_drawdown_pct: number; closed: number; win_rate: number | null;
    profit_factor: number | null; sharpe: number | null; gross_cagr_pct: number | null } | null;
  /** The NSE index strategies: the index's own total-return figures (the result shown) and the replication's gap to them. */
  index?: TrialBench | null; tracking_gap_cagr_pct?: number | null;
  why?: string;
};

export type TrialYear = { book_pct: number; benchmark_pct?: number | null; partial: boolean };
export type TrialRolling = { min_pct: number; median_pct: number; max_pct: number; positive_share_pct: number; per: string };
export type TrialShort = { return_pct: number; cagr_pct: number | null; max_drawdown_pct: number; closed: number; win_rate: number | null; profit_factor: number | null };

/** The index's own published figures (NSE's factsheet, total returns): the honest yardstick for the index strategies. */
export type TrialPublished = {
  source: string; as_of?: string; one_year_pct?: number | null; five_years_pct_a_year?: number | null; since_launch_pct_a_year?: number | null;
  since?: string | null; note?: string | null;
};

export type TrialReference = {
  "10y"?: TrialRef; "2016_20"?: TrialRef; "2021_25"?: TrialRef; pre_selection?: TrialRef; last_year?: TrialRef; post_publication?: TrialRef;
  published?: TrialPublished;
  /** The 10-year book (realistic fill) by calendar year, against the benchmark. */
  yearly?: Record<string, TrialYear>; rolling?: { "1y"?: TrialRolling; "3y"?: TrialRolling };
  drawdown?: { worst: { peak: string; trough: string; max_drawdown_pct: number; recovered: string | null; days_to_recover: number | null } | null;
    longest_under_water_days: number };
  /** Each book's figures checked a second way (cash, positions, realised and open P&L, trades, recomputed CAGR / drawdown / Sharpe). */
  accounting?: { ok: boolean; runs_checked: number; checks: string[]; sells: number; partial_sells: number; round_trips: number;
    sells_win_rate: number | null; sells_profit_factor: number | null };
  /** The earlier figures (close fills, today's index lists, trims counted as trades). */
  previous?: { how: string; "10y"?: TrialShort; last_year?: TrialShort };
  /** The same rules on today's Nifty 50 list for every past day: what survivorship bias added. */
  today_list?: { "10y"?: TrialShort; pre_selection?: TrialShort };
  data_quality?: { status: "point_in_time" | "biased" | "complete" | "one_year"; label: string; text: string };
  /** book: the trial's own backtest is the result; index: the index's own total-return series is (the replication is biased). */
  result_basis?: "book" | "index";
  fills?: { realistic: string | null; published: string | null };
};

export type TrialCategory = "swing" | "positional" | "allocation" | "intraday" | "experimental";

export type TrialStrategy = {
  id: string; name: string; on: boolean;
  /** Which code trades it: sar, adx_di, ichimoku, supertrend_weekly, bollinger_5m, gem, low_vol_30, momentum_30, close_rules, rotation. */
  kind: string;
  category: TrialCategory; category_label: string;
  /** How far its published source could be checked; pending: what could not (SOURCE VERIFICATION PENDING, DATA PENDING). */
  verified: "verified" | "partly" | "pending" | null; pending: string[]; source: string | null;
  description: string; rules: Record<string, string | null> | null;
  book: TrialBook | null; reference: TrialReference | null;
  /** Why its book so far (another engine or other rules) is archived at the next run; null: it is not. */
  archiving?: string | null;
  /** What its book is doing now. */
  status?: TrialItemStatus;
  /** Its book now: value and open P&L at the last prices, open positions, orders, the SAR's buy stops. */
  live?: TrialLiveBook | null;
};

export type TrialRun = {
  ran: boolean; day?: string; at?: number; why?: string; stocks?: number; books?: number; bought?: number; sold?: number; problems?: string[]; error?: string;
  week_end?: boolean; month_end?: boolean;
};

export type TrialOverview = {
  strategies: TrialStrategy[]; since: string | null; runs: TrialRun[]; last: TrialRun | null; running: boolean; reference_note: string | null;
  rules: { capital: number; slots: number; slot_rupees: number; slippage_bps: number; universe: string; runs_after: string; orders: string;
    fill?: string; fill_text?: string; engine?: string };
  /** The owner's other strategies (ATPS, NIFTY Options 5-Layer) over the same days: their closed paper trades. */
  compare: { id: string; name: string; on: boolean; trades: number; net: number; win_rate: number | null }[];
  categories?: Record<TrialCategory, string>;
  /** The live runner (market hours) and its last look. */
  live?: TrialLiveStatus;
  /** Every book's open positions at the last price. */
  open?: TrialOpenRow[];
  /** The books' latest activity, newest first. */
  events?: TrialEvent[];
  today?: string;
  paper_only?: boolean;
};

export type TrialPhase = "open" | "pre_open" | "after" | "closed" | "standby" | "closing" | "off" | "starting";

export type TrialLiveStatus = {
  enabled: boolean; running: boolean; phase: TrialPhase; text: string; last_look?: number | null; looks?: number; quotes_at?: number | null;
  lease?: string | null; error?: string | null; error_at?: number | null; bb_bar?: string | null; marks_at?: number | null;
  session?: { day: string; from: number; to: number } | null; pending_exits?: Record<string, string[]>; poll_s?: number; paper_only?: boolean;
};

export type TrialOpenRow = {
  sid: string; name: string; kind: string; symbol: string; side: "long" | "short"; qty: number; entry: number; ltp: number | null; pnl: number | null;
  pnl_pct?: number | null; change_pct?: number | null; stop?: number | null; init_stop?: number | null; target?: number | null; day: string;
  entry_time?: string | null; entry_at?: number | null; held_days?: number | null; why?: string | null;
  /** A Bollinger position (out by 15:25). */
  intraday: boolean;
  /** Can be sold by hand in market hours. */
  exitable: boolean;
  /** Its price is the live one (else the last close). */
  live_price?: boolean;
};

export type TrialEvent = {
  at: number; day: string; time: string; kind: "order" | "fill" | "stop" | "entry" | "exit" | "manual" | "note" | string; text: string;
  symbol?: string; net?: number; by?: "live" | "evening"; sid?: string; name?: string;
};

export type TrialItemStatus = { state: "off" | "waiting" | "in_trade" | "orders" | "watching"; label: string; text: string };

export type TrialLiveBook = {
  value: number | null; open_pnl: number | null; open: TrialOpenRow[]; orders: TrialOrder[]; stop_orders: TrialStopOrder[]; stop_orders_count: number;
  intraday_pending: string[]; today: { decided: number; refused: string[]; booked: number; done: boolean } | null; live_since: string | null;
};

/** One closed trade: entry and exit (day, time, price, why), stop, quantity, gross, charges, net, return, holding time. */
export type TrialTrade = {
  sid: string; name: string; symbol: string; side: "long" | "short"; qty: number; entry_day: string | null; entry_time: string | null; entry: number;
  exit_day: string | null; exit_time: string | null; exit: number; entry_why: string | null; why: string | null; stop: number | null; init_stop: number | null;
  target: number | null; gross: number; charges: number; net: number; ret_pct: number | null; held_days: number | null; held_min: number | null;
  full: boolean; manual: boolean; live: boolean; rules_version?: number | null;
};

export type TrialDayRow = {
  id: string; name: string; kind: string; day: string; on: boolean; started: boolean; trades: TrialTrade[];
  opened: (Partial<TrialTrade> & Partial<TrialOpenRow> & { symbol: string; closed: boolean })[];
  count: number; wins: number; losses: number; win_rate: number | null; gross: number; charges: number; net: number;
  value: number | null; change: number | null; note: string | null; events: TrialEvent[];
};

export type TrialDaily = {
  day: string; days: string[]; strategies: TrialDayRow[]; capital_each: number; note: string; paper_only: boolean;
  total: { count: number; wins: number; losses: number; gross: number; charges: number; net: number; win_rate: number | null; change: number };
};

export type TrialTrades = {
  trades: TrialTrade[]; count: number; rows: number; wins: number; losses: number; win_rate: number | null; gross: number; charges: number; net: number;
};

export type TrialBookDetail = {
  id: string; book: TrialBook | null; closed: TrialClosed[];
  /** [day, value, invested] each day. */
  equity: [string, number, number?][];
  reference: TrialStrategy["reference"];
  /** Its earlier books (other rules, another engine, or reset), newest first. */
  archived?: TrialArchived[];
  trades?: TrialTrade[];
  /** Its activity, newest first. */
  events?: TrialEvent[];
  orders?: TrialOrder[]; stop_orders?: TrialStopOrder[];
  notes?: Record<string, { note: string; orders: number; value: number; cash: number; open: number }>;
  live_since?: string | null;
};

export const trial = {
  overview: () => get<TrialOverview>("/v1/trading/trial"),
  book: (id: string) => get<TrialBookDetail>(`/v1/trading/trial/${encodeURIComponent(id)}`),
  run: () => post<TrialRun>("/v1/trading/trial/run", { confirm: true }),
  reset: (id: string) => post<{ reset: string; archived: string | null }>(`/v1/trading/trial/${encodeURIComponent(id)}/reset`, { confirm: true }),
  daily: (day?: string) => get<TrialDaily>(`/v1/trading/trial/daily${day ? `?day=${encodeURIComponent(day)}` : ""}`),
  trades: (q: { start?: string | null; end?: string | null; sid?: string[]; symbol?: string } = {}) => {
    const p = new URLSearchParams();
    if (q.start) p.set("start", q.start);
    if (q.end) p.set("end", q.end);
    if (q.sid?.length) p.set("sid", q.sid.join(","));
    if (q.symbol) p.set("symbol", q.symbol);
    const qs = p.toString();
    return get<TrialTrades>(`/v1/trading/trial/trades${qs ? `?${qs}` : ""}`);
  },
  exit: (id: string, symbol: string) =>
    post<{ id: string; symbol: string; queued_at: number; note: string }>(`/v1/trading/trial/${encodeURIComponent(id)}/exit`, { symbol, confirm: true }),
};
