// The NIFTY options trial (backend app/trading/opt_trial.py, routes /v1/trading/options-trial): sixteen NIFTY options
// configurations, each in its own paper book, one lot a leg, traded live in market hours on Upstox's quotes. All start
// switched off. Paper only: no order is ever sent.

import { http } from "./api";

const { get, post } = http;

export type OptVerified = "verified" | "partly" | "experimental";

export type OptLeg = {
  symbol: string; type: "CE" | "PE"; side: "buy" | "sell"; strike: number; qty: number; entry: number;
  entry_bid?: number | null; entry_ask?: number | null; exit?: number | null; exit_reason?: string | null; exit_at?: number | null;
  charges: number; brokerage?: number; delta?: number | null; stop?: number | null;
  /** What closing it now would get (the order book), and its last trade. */
  now?: number | null; ltp?: number | null; entry_at?: number;
  /** Its exit is decided but its book had no bid / offer for it: tried again at every look (no price is made up). */
  closing?: string | null; mark_at?: number | null;
};

/** Upstox's margin calculator's answer for a trade's legs together, when it was entered (intraday product). */
export type OptUpstoxMargin = {
  /** What the trade blocks: SPAN + exposure with the hedge counted (Upstox's final_margin). */
  final: number;
  /** Upstox's required_margin: every leg's own margin, added up. */
  required: number | null;
  product: string;
  /** Each leg's own figures, in the order of the legs (empty when Upstox did not give one a leg). */
  legs: { span: number; exposure: number; premium: number; additional: number; total: number }[];
};

export type OptMarginBasis = "upstox" | "premium" | "estimated";

export type OptPosition = {
  id: string; opened_at: number; day: string; why: string; expiry: string; lot_size: number; lots: number;
  under_entry: number; under_stop?: number | null; under_target?: number | null; plan: string; margin: number; margin_how: string;
  /** upstox: Upstox's margin calculator; premium: a bought option's premium; estimated: the trial's own estimate. */
  margin_basis?: OptMarginBasis | null;
  upstox_margin?: OptUpstoxMargin | null;
  exit_min: number; exit_time: string; max_hold_min?: number | null; target_rs?: number | null; stop_rs?: number | null;
  legs: OptLeg[]; pnl: number | null; seen_at?: number | null;
  /** The structure could not be completed (a leg could not fill): its filled legs are closed at once. */
  incomplete?: string | null;
  /** When the owner asked for a manual exit (every open leg closes at the next look, at its bid / offer). */
  manual_exit?: number | null;
};

export type OptDay = { day: string; trades: number; wins: number; net: number; charges: number; cumulative: number };

export type OptBook = {
  sid: string; name: string; started_day: string; version: string; rules_version: number; capital: number;
  trades: number; wins: number; losses: number; win_rate: number | null; profit_factor: number | null; no_losses?: boolean;
  gross: number; charges: number; brokerage: number; statutory: number; realized: number; unrealized: number | null; net: number; value: number;
  max_drawdown: number; max_drawdown_pct: number; avg_hold_min: number | null; last_exit_reason: string | null; daily: OptDay[]; open: boolean;
  incomplete_entries?: number;
};

export type OptStatus = { state: "off" | "waiting" | "in_trade" | "exiting" | "blocked" | "done" | "skipped"; label: string; text: string };

export type OptPublished = {
  period: string; trades?: number; win_rate?: number; profit_factor?: number; pnl?: number; gross?: number; charges?: number;
  max_drawdown?: number; pnl_after_costs?: number; basis: string;
};

export type OptStrategy = {
  id: string; name: string; short: string; kind: "buy" | "sell" | "spread"; category: string; verified: OptVerified;
  source_status: "VERIFIED" | "SOURCE VERIFICATION PENDING" | "NO PUBLISHED SOURCE"; source: string | null; source_url: string | null;
  pending: string[]; rules: Record<string, string>; published: OptPublished | null; max_trades: number; exit_time: string; version: number;
  on: boolean; switched_at: number | null; status: OptStatus; book: OptBook | null; book_stale: string | null; position: OptPosition | null;
  today: { trades: number; skipped?: string } | null;
  /** off | shadow (hypothetical, no paper trade) | paper; absent before the backend has modes. */
  mode?: OptMode;
};

export type OptMode = "off" | "shadow" | "paper";
export type OptShadowRow = OptStrategy & { hypothetical: true; trades: OptTrade[] };
export type OptShadow = { hypothetical: true; running: boolean; note: string; warning: string; capital: number; on: number; strategies: OptShadowRow[]; as_of: number };

export type OptCompare = {
  id: string; strategy: string; short: string; verified: OptVerified; source_status: string; lots: number; trades: number; wins: number; losses: number;
  win_rate: number | null; net: number; realized: number; unrealized: number | null; charges: number; status: string; on: boolean;
};

export type OptTrialStatus = {
  running: boolean; loops: number; last_at: number | null; last_error: string | null; errors: number; note: string | null;
  calendar: { day: string; open: boolean; from?: number; to?: number; confirmed: boolean; text?: string } | null;
  future: string | null; fut_age_s: number | null; bars_age_s: number | null; lease: string | null;
  /** The last ask of Upstox's margin calculator: answered, or why the estimate was used. */
  margin?: { source: "upstox" | "estimated"; at: number; why: string | null } | null;
};

export type OptOverview = {
  engine: string; running: boolean; /** This server runs the trial and takes a manual exit. */ can_exit?: boolean; paper_only: true; real_orders: false; note: string; capital: number; lots_per_leg: number;
  status: OptTrialStatus; strategies: OptStrategy[]; comparison: OptCompare[]; on: number; as_of: number; warning: string;
};

export type OptTrade = {
  id: string; day: string; opened_at: number; closed_at: number; held_min: number; why: string; expiry: string; legs: OptLeg[];
  under_entry: number; under_stop?: number | null; under_target?: number | null; target_rs?: number | null; stop_rs?: number | null; plan?: string;
  gross: number; charges: number; brokerage?: number; net: number; exit_reason: string; margin: number; lot_size: number; lots?: number;
  margin_basis?: OptMarginBasis | null; incomplete?: string | null; margin_how?: string | null; upstox_margin?: OptUpstoxMargin | null;
  /** Closed by the owner's Exit button, not by its rules. */
  manual?: boolean;
  exit_min?: number | null; max_hold_min?: number | null; prem_stop_pct?: number | null; trail_pct?: number | null;
};

export type OptEvent = { at: number; kind: "entry" | "exit" | "skip" | "wait" | "blocked" | "error"; text: string };

export type OptDayTrade = {
  id: string; open: boolean; entry_at: number; entry_time: string; exit_at: number | null; exit_time: string | null; held_min: number | null;
  why: string | null; plan: string | null; expiry: string | null; under_entry: number | null; stop_loss: string | null; target: string | null;
  gross: number | null; charges: number | null; brokerage: number | null; net: number | null; exit_reason: string | null; incomplete: string | null;
  margin: number | null; margin_basis: string | null; margin_how?: string | null; upstox_margin?: OptUpstoxMargin | null;
  /** Closed by the owner's Exit button, not by its rules. */
  manual?: boolean;
  /** When its time rules close it if nothing else does (HH:MM IST). */
  time_exit?: string | null;
  legs: { symbol: string; side: "buy" | "sell"; qty: number; entry: number; entry_at?: number; exit?: number | null; exit_at?: number | null;
    exit_reason?: string | null; stop?: number | null; charges: number; closing?: string | null }[];
};

export type OptDayRow = {
  id: string; name: string; short: string; verified: OptVerified; source_status: string; day: string; started: boolean; on: boolean; status: OptStatus;
  trades: OptDayTrade[]; count: number; wins: number; losses: number; win_rate: number | null; gross: number; charges: number; net: number;
  day_drawdown: number; book_drawdown: number; avg_hold_min: number | null; incomplete_entries?: number;
  rejected: { at: number; why: string }[]; skipped: string | null; blocked: string | null;
};

export type OptDaily = {
  day: string; days: string[]; strategies: OptDayRow[]; capital_each: number; paper_only: true; real_orders: false; note: string;
  total: { count: number; wins: number; losses: number; gross: number; charges: number; net: number; win_rate: number | null };
};

export type OptArchived = OptBook & { key: string | null; waiting?: boolean; archived_at?: number; why: string };

export type OptDetail = OptStrategy & { trades: OptTrade[]; events: OptEvent[]; daily: OptDay[]; archived: OptArchived[]; running: boolean };

export const optTrial = {
  overview: () => get<OptOverview>("/v1/trading/options-trial"),
  daily: (day?: string) => get<OptDaily>(`/v1/trading/options-trial/daily${day ? `?day=${encodeURIComponent(day)}` : ""}`),
  detail: (id: string) => get<OptDetail>(`/v1/trading/options-trial/${encodeURIComponent(id)}`),
  switch: (id: string, on: boolean) => post<{ id: string; on: boolean; why?: string }>(`/v1/trading/options-trial/${encodeURIComponent(id)}/switch`, { on }),
  switchAll: (on: boolean) => post<{ on: boolean }>("/v1/trading/options-trial/switch-all", { on, confirm: true }),
  exit: (id: string) => post<{ id: string; position: string; asked_at: number; note: string }>(`/v1/trading/options-trial/${encodeURIComponent(id)}/exit`, { confirm: true }),
  setMode: (id: string, mode: OptMode) =>
    post<{ id: string; mode: OptMode; hypothetical: boolean; note: string | null }>(`/v1/trading/options-trial/${encodeURIComponent(id)}/mode`, { mode }),
  shadow: () => get<OptShadow>("/v1/trading/options-trial/shadow"),
  reset: (id: string) => post<{ id: string; archived: string | null }>(`/v1/trading/options-trial/${encodeURIComponent(id)}/reset`, { confirm: true }),
};
