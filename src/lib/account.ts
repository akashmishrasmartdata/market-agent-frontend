// The owner's real Upstox account (backend /v1/account) and the dashboard's Demo / Real switch.
// Demo: everything trades on paper. Real: the owner's own orders and the traders allowed on the Safety page reach Upstox.

import { useEffect, useSyncExternalStore } from "react";
import { http } from "./api";

export type AccountMode = {
  mode: "demo" | "real";
  real_on: boolean; // Real chosen AND usable now (server allows real orders, Upstox connected, no kill switch)
  connected: boolean;
  real_orders_enabled: boolean;
  problems: string[];
};

export type UpstoxSession = {
  source: "sign-in" | "server";
  user_id: string | null;
  user_name: string | null;
  email: string | null;
  broker?: string | null;
  exchanges?: string[];
  products?: string[];
  connected_at: string | null;
  expires_at: string | null;
};

export type Gate = { gate: string; open: boolean };
export type TraderGates = { agent_id: string; name: string; status: string; broker: string; live: boolean; permission: { max_order_value?: number } | null; gates: Gate[] };

export type AccountState = AccountMode & {
  real_phrase: string;
  real_problems: string[];
  session: UpstoxSession | null;
  setup_problems: string[];
  redirect_uri: string;
  manual_max_order_value: number;
  kill_all: boolean;
  traders: TraderGates[];
};

export type Funds = { available: number | null; used: number | null; payin: number | null; span: number | null; exposure: number | null; adhoc: number | null; notional_cash: number | null };
export type RealHolding = {
  symbol: string; name: string | null; isin: string | null; exchange: string | null; instrument_key: string; product: string | null;
  qty: number; t1_qty: number; avg: number | null; ltp: number | null; close: number | null; pnl: number | null;
  day_change: number | null; day_change_pct: number | null; invested: number | null; value: number | null;
};
export type RealPosition = {
  symbol: string; exchange: string | null; instrument_key: string; product: string; qty: number; avg: number | null; ltp: number | null;
  pnl: number | null; realised: number | null; unrealised: number | null; buy_qty: number; sell_qty: number; buy_price: number | null; sell_price: number | null;
  value: number | null; multiplier: number;
};
export type RealOrder = {
  order_id: string; symbol: string; exchange: string | null; instrument_key: string; side: "buy" | "sell"; qty: number; filled: number; pending: number;
  order_type: string; product: string; price: number | null; trigger: number | null; avg: number | null; status: string; message: string | null;
  placed_at: string | null; tag: string | null; validity: string | null; is_amo: boolean;
};
export type RealTrade = { trade_id: string; order_id: string; symbol: string; exchange: string | null; side: "buy" | "sell"; qty: number; price: number | null; product: string | null; at: string | null };
export type HistoryTrade = { day: string; symbol: string; isin: string | null; exchange: string | null; side: "buy" | "sell"; qty: number; price: number | null; amount: number | null; trade_id: string | null; segment: string | null };
export type Summary = {
  funds: { equity: Funds | null; commodity: Funds | null } | null;
  holdings: RealHolding[] | null;
  positions: RealPosition[] | null;
  errors: Record<string, string>;
  totals: { invested: number; holdings_value: number; holdings_pnl: number; day_change: number; positions_pnl: number; open_positions: number };
};
// Earlier trades analysed (GET /v1/account/analysis): fills matched into closed trades on the server, every figure computed there.
export type TradeKind = "CE" | "PE" | "FUT" | "EQ";
export type ClosedTrade = {
  contract: string; key: string; underlying: string; kind: TradeKind; segment: string; exchange: string | null; expiry: string | null; strike: number | null;
  direction: "long" | "short"; qty: number; entry_day: string; exit_day: string; entry_price: number; exit_price: number; buy_value: number; sell_value: number;
  pnl: number; pnl_pct: number | null; days_held: number; same_day: boolean; dte: number | null; weekday: string;
};
export type Fill = {
  day: string; side: "buy" | "sell"; qty: number; price: number; value: number; underlying: string; kind: TradeKind; contract: string; key: string; segment: string;
  exchange: string | null; expiry: string | null; strike: number | null; trade_id: string; isin: string | null; scrip_name: string | null;
};
export type OpenLot = {
  contract: string; key: string; underlying: string; kind: TradeKind; segment: string; direction: "long" | "short"; qty: number; price: number; value: number;
  since: string; expiry: string | null; ended: boolean; note: string;
};
export type GroupRow = {
  name: string; pnl: number; trades: number; wins: number; losses: number; win_rate: number | null; gross_profit: number; gross_loss: number;
  profit_factor: number | null; avg: number | null; turnover?: number;
};
export type DailyRow = { day: string; pnl: number; cum: number; drawdown: number; trades: number; wins: number; losses: number; turnover: number; fills: number };
export type Kpis = {
  realised_pnl: number; trades: number; wins: number; losses: number; flat: number; win_rate: number | null; gross_profit: number; gross_loss: number;
  profit_factor: number | null; avg_win: number | null; avg_loss: number | null; payoff: number | null; expectancy: number | null;
  best_trade: { contract: string; pnl: number; day: string } | null; worst_trade: { contract: string; pnl: number; day: string } | null;
  fills: number; buy_value: number; sell_value: number; turnover: number; days_traded: number; days_closed: number; green_days: number; red_days: number;
  best_day: { day: string; pnl: number } | null; worst_day: { day: string; pnl: number } | null;
  max_drawdown: number; max_drawdown_day: string | null; max_drawdown_from: string | null; win_streak: number; loss_streak: number;
  avg_days_held: number | null; same_day_trades: number; carried_trades: number; open_lots: number; ended_without_close: number;
  ended_without_close_value: number; underlyings: number;
};
export type StatementRow = {
  name: string | null; isin: string | null; type: string | null; segment: string; qty: number | null; buy_date: string | null; buy_avg: number | null;
  buy_amount: number | null; sell_date: string | null; sell_avg: number | null; sell_amount: number | null; pnl: number | null;
};
export type Charges = Record<"total" | "brokerage" | "gst" | "stt" | "stamp_duty" | "transaction" | "clearing" | "others" | "sebi_turnover" | "demat_transaction", number>;
export type AnalysisFilters = { underlying: string[]; kind: TradeKind[]; expiry: string[]; direction: "" | "long" | "short"; holding: "" | "same_day" | "carried"; result: "" | "win" | "loss" };
export type Analysis = {
  range: { start: string; end: string; segment: string };
  fetched_at: string | null;
  errors: Record<string, string>;
  truncated: string[];
  filters: AnalysisFilters;
  filtered: boolean;
  options: { underlyings: string[]; kinds: TradeKind[]; expiries: string[] };
  kpis: Kpis;
  daily: DailyRow[];
  monthly: GroupRow[];
  by_underlying: GroupRow[];
  by_kind: GroupRow[];
  by_weekday: GroupRow[];
  by_dte: GroupRow[];
  by_holding: GroupRow[];
  by_direction: GroupRow[];
  distribution: { lo: number; hi: number; count: number; pnl: number }[];
  charges: Charges | null;
  all_trades_pnl: number;
  net_pnl: number | null;
  trips: ClosedTrade[];
  fills: Fill[];
  open: OpenLot[];
  statement: { rows: StatementRow[]; count: number; pnl: number | null };
};
export type AnalysisQuery = { start: string; end: string; segment: string; fresh?: boolean } & AnalysisFilters;

export type OrderType = "market" | "limit" | "stop" | "stop_limit";
export type RealOrderIn = { symbol: string; side: "buy" | "sell"; qty: number; order_type: OrderType; price?: number; trigger?: number; product: "I" | "D" };
export type OrderResult = { status: string; order_id: string | null; filled_qty: number; avg_price: number | null; note: string; value?: number };

export const account = {
  mode: () => http.get<AccountMode>("/v1/account/mode"),
  state: () => http.get<AccountState>("/v1/account/state"),
  setMode: (mode: "demo" | "real", phrase = "") => http.post<AccountMode>("/v1/account/mode", { mode, phrase }),
  setLimit: (manual_max_order_value: number) => http.put<{ manual_max_order_value: number }>("/v1/account/limits", { manual_max_order_value }),
  connect: () => http.post<{ url: string }>("/v1/account/upstox/connect"),
  disconnect: () => http.del("/v1/account/upstox"),
  summary: () => http.get<Summary>("/v1/account/summary"),
  orders: () => http.get<{ orders: RealOrder[] }>("/v1/account/orders"),
  trades: () => http.get<{ trades: RealTrade[] }>("/v1/account/trades"),
  history: (start: string, end: string, segment: string) => http.get<{ trades: HistoryTrade[] }>(`/v1/account/history${http.q({ start, end, segment })}`),
  analysis: (a: AnalysisQuery) =>
    http.get<Analysis>(
      `/v1/account/analysis${http.q({
        start: a.start, end: a.end, segment: a.segment, underlying: a.underlying.join(","), kind: a.kind.join(","), expiry: a.expiry.join(","),
        direction: a.direction, holding: a.holding, result: a.result, fresh: a.fresh ? "true" : undefined,
      })}`,
    ),
  place: (o: RealOrderIn) => http.post<OrderResult>("/v1/account/orders", o),
  cancel: (orderId: string) => http.del(`/v1/account/orders/${encodeURIComponent(orderId)}`) as unknown as Promise<OrderResult>,
  exit: (instrument_key: string, product: string) => http.post<OrderResult>("/v1/account/positions/exit", { instrument_key, product }),
};

// --- the mode, shared by the header, the banner and every page ------------------------------------------------------------

let current: AccountMode | null = null;
const listeners = new Set<() => void>();
let inflight: Promise<void> | null = null;

function emit() {
  for (const l of listeners) l();
}

/** Reads the mode again (after a switch, a sign-in or a sign-out). */
export function refreshAccountMode(): Promise<void> {
  if (!inflight) {
    inflight = account
      .mode()
      .then((m) => {
        current = m;
        emit();
      })
      .catch(() => {
        /* an older backend without /v1/account: stays on demo */
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** The dashboard's account: null until the first answer (treat as demo). Re-read every minute while shown. */
export function useAccountMode(): AccountMode | null {
  const m = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  useEffect(() => {
    if (!current) void refreshAccountMode();
    const t = window.setInterval(() => void refreshAccountMode(), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return m;
}

/** Order statuses at Upstox that can still fill (so can be cancelled). */
export const WORKING = new Set(["open", "trigger pending", "put order req received", "validation pending", "open pending", "modify pending", "after market order req received"]);

export const ORDER_TYPES: { value: OrderType; label: string; hint: string }[] = [
  { value: "market", label: "Market", hint: "Fills now at the best price" },
  { value: "limit", label: "Limit", hint: "Fills only at your price or better" },
  { value: "stop", label: "Stop loss (SL-M)", hint: "Turns into a market order when the trigger is reached" },
  { value: "stop_limit", label: "Stop limit (SL)", hint: "Turns into a limit order when the trigger is reached" },
];
