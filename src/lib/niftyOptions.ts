// NIFTY Options 5-Layer (backend app/trading/nifty_options.py, routes /v1/trading/nifty-options): the five layers now,
// the strategy's switch and permission, its shadow record on option premiums and the owner's approval.

import { http } from "./api";

const { get, post } = http;

export const NIFTY_OPTIONS_ID = "nifty-options-5layer";

export type Part = { check: string; ok: boolean | null };
export type Setup = { name: string; ok: boolean; parts: Part[] };
export type Contract = {
  symbol: string | null; strike: number | null; kind: string | null; moneyness: string | null; delta: number | null; iv: number | null;
  theta: number | null; gamma: number | null; vega: number | null; premium: number | null; bid: number | null; ask: number | null;
  spread_pct: number | null; oi_lots: number | null; expiry: string | null; ok: boolean; why: string[];
};
export type Layer4 = { verdict: string; considered: Contract[]; why: string; chosen?: string | null };

export type LiveLayers = {
  available: boolean; why?: string; future?: string; bar_time?: number; bars?: number; age_s?: number;
  layer1?: { verdict: string; bullish: Part[]; bearish: Part[]; sideways: Part[]; range_trades: boolean; chart: string };
  layer2?: { verdict: string; side: "long" | "short" | null; found?: string[]; setups: Record<string, Record<string, Setup>>; why: string; chart: string };
  layer3?: { verdict: string; parts: Part[]; why: string; chart: string };
  layer4?: Record<string, Layer4>;
  layer5?: { verdict: string; why: string };
};

export type Stats = {
  trades: number; sessions?: number; avg_net_r?: number; total_net_r?: number; win_rate?: number; profit_factor?: number | null;
  max_drawdown_r?: number; p_avg_gt0?: number | null; avg_net_r_costs_x1_5?: number | null;
};

export type Validation = {
  state: "collecting" | "failed" | "passed"; why: string; option_premiums: Stats; underlying_points: Stats; unpriced: number; version: number | null; note: string;
  gates: { min_trades: number; min_sessions: number; min_profit_factor: number; max_p: number; max_drawdown_r: number; cost_stress: number };
  by_setup: Record<string, Stats & { name: string }>;
};

export type ShadowTrade = {
  symbol: string; side: string; day: string; entry_minute?: number; r: number | null; cost_r?: number | null; exit_reason?: string; version?: number;
  option_symbol?: string; option_entry?: number; option_gross_r?: number | null; option_cost_r?: number | null; option_exit_reason?: string | null;
  option_exit?: number | null; setups?: string[];
};

export type Decision = {
  at: number; symbol: string; side: string; result?: string; stage?: string; reason?: string; traded?: string; entry_est?: number; stop?: number; target?: number;
  rr?: number; setups?: string[]; option?: { delta: number; premium: number; strike: number; expiry: string; iv?: number } | null;
  layers?: { layer1?: { verdict: string }; layer2?: { verdict: string }; layer3?: { verdict: string }; layer4?: Layer4; layer5?: { verdict: string; checks: { check: string; ok: boolean; text: string }[] } };
};

export type Overview = {
  id: string; name: string; version: number | null; trading: boolean; validated_gate: boolean; real_orders: boolean; description: string;
  governance: { status: string; mode: "paper" | "shadow" | "off"; why: string };
  approved: { version: number; at: number; label: string } | null;
  rules: {
    setups: Record<string, string>; engine_roles: Record<string, Record<string, string>>; charts: Record<string, string>; max_cost_r: number;
    max_hold_minutes: number; risk_pct: number; validation: Validation["gates"];
    contract: { strikes: string[]; min_delta: number; max_delta: number; best_delta: number; max_spread_pct: number; min_oi_lots: number; min_premium: number };
  };
  validation: Validation; validation_all_versions: Validation; shadow_trades: ShadowTrade[]; decisions: Decision[]; live: LiveLayers | null;
};

export const niftyOptions = {
  overview: (live = true) => get<Overview>(`/v1/trading/nifty-options${live ? "" : "?live=false"}`),
  approve: (phrase: string, note = "") => post<{ approved: Overview["approved"] }>("/v1/trading/nifty-options/approve", { phrase, note }),
  revoke: () => post<{ approved: null }>("/v1/trading/nifty-options/revoke", {}),
};

export const APPROVE_PHRASE = "APPROVE PAPER TRADING";
