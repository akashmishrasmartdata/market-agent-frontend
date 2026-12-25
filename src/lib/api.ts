import { API_BASE, DIRECT, authHeaders, ensureFresh, renewAfterRefusal } from "./auth";
import type {
  AtpsInfo,
  BacktestScore,
  Decision,
  IndicatorCatalog,
  LearningView,
  ReplayRun,
  TraderScanRow,
  StrategyDef,
  StrategyVersion,
  TraderSettings,
  TradingAgent,
  TradingDay,
  TradingEvent,
  TradingStrategy,
  ShadowRecord,
  MarketsInfo,
  StrategyMarkets,
  TradingTrade,
  TradeHistory,
  AlertEvent,
  AlertRule,
  Channel,
  ChannelInfo,
  IntradayForecast,
  IntradayVerdict,
  OptionChain,
  OrderPreview,
  PaperOrder,
  Portfolio,
  PortfolioSummary,
  ReportSchedule,
  SignalSettings,
  Agent,
  AgentDefinition,
  BarSet,
  CandleSet,
  ChatTurn,
  Conversation,
  ConversationItem,
  Design,
  FinanceModel,
  Health,
  Prediction,
  Quote,
  Schedule,
  SearchMatch,
  SkillInfo,
  Spend,
  ToolAnswer,
  TrackRecord,
  Universe,
  ValidationRun,
  EventInput,
  EventsList,
  EventsRefresh,
  EventUpdate,
  FundamentalHealth,
  MarketEvent,
  NewsSentimentView,
} from "./types";

/** An answer the backend refused, with its own readable reason (FastAPI's `detail`). */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** A skill that ran but could not do its job (bad symbol, a model that did not answer...). */
export class ToolError extends Error {}

const BACKEND_DOWN = DIRECT
  ? "The backend did not answer. A free Render backend that was asleep needs about a minute to wake: try again shortly."
  : "The backend did not answer. Check that it is running (BACKEND_URL in Frontend/.env says where) and try again; a free Render backend that was asleep needs about a minute to wake.";

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal, retried = false): Promise<T> {
  let res: Response;
  try {
    await ensureFresh(); // renew the access token first when it is about to run out
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: { ...authHeaders(), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, BACKEND_DOWN);
  }
  // Refused: renew the access token once with the refresh token and ask again (no password needed). When the refresh
  // is refused too (switched off, deleted, new password), the page goes back to the sign-in.
  if (res.status === 401 && !retried && (await renewAfterRefusal())) return request<T>(method, path, body, signal, true);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const detail = (json as { detail?: unknown } | null)?.detail;
    if (typeof detail === "string") throw new ApiError(res.status, detail);
    if (Array.isArray(detail)) {
      const parts = detail.map((d: { loc?: unknown[]; msg?: string }) => `${(d.loc || []).slice(1).join(".")}: ${d.msg}`);
      throw new ApiError(res.status, `Check the inputs: ${parts.join("; ")}`);
    }
    // No JSON from the backend: the frontend's own server could not reach it.
    throw new ApiError(res.status, res.status >= 500 ? BACKEND_DOWN : `The request failed (${res.status}).`);
  }
  return json as T;
}

const get = <T>(path: string, signal?: AbortSignal) => request<T>("GET", path, undefined, signal);
const post = <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {});
const put = <T>(path: string, body: unknown) => request<T>("PUT", path, body);
const del = (path: string) => request<void>("DELETE", path);

const q = (params: Record<string, string | number | boolean | undefined | null>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") s.set(k, String(v));
  const t = s.toString();
  return t ? `?${t}` : "";
};

/** The request helpers, for API modules kept in their own files (lib/desk.ts). */
export const http = { get, post, put, del, q };

/** Runs one skill directly (no LLM). Throws ToolError with the skill's own reason when it could not answer. */
async function tool<T>(skill: string, args: Record<string, unknown>, agentId?: string): Promise<T & { _ms: number }> {
  const r = await post<ToolAnswer<T>>(`/v1/tools/${skill}`, { args, agent_id: agentId });
  if (!r.ok) throw new ToolError(r.error || "the skill could not answer");
  return { ...r.data, _ms: r.ms };
}

export const api = {
  health: () => get<Health>("/health"),
  universe: () => get<Universe>("/v1/market/universe"),
  quotes: (symbols: string[], spark = 30) => get<{ quotes: Quote[] }>(`/v1/market/quotes${q({ symbols: symbols.join(","), spark_days: spark })}`),
  candles: (symbol: string, days: number) => get<CandleSet>(`/v1/market/candles${q({ symbol, days })}`),
  bars: (symbol: string, interval: string) => get<BarSet>(`/v1/market/bars${q({ symbol, interval })}`),
  search: (text: string, signal?: AbortSignal) => get<{ query: string; matches: SearchMatch[] }>(`/v1/market/search${q({ q: text })}`, signal),
  tool,
  models: () => get<{ models: FinanceModel[] } & Record<string, unknown>>("/v1/models"),
  skills: () => get<{ agents: { agent: string; skills: SkillInfo[] }[] }>("/v1/skills"),

  /** Every agent in full (the list route gives a summary only; agents are few). */
  agents: async () => {
    const list = await get<{ agents: { id: string }[] }>("/v1/agents");
    return { agents: await Promise.all(list.agents.map((a) => get<Agent>(`/v1/agents/${a.id}`))) };
  },
  agent: (id: string) => get<Agent>(`/v1/agents/${id}`),
  updateAgent: (id: string, body: { definition?: AgentDefinition; status?: "active" | "paused" }) => put<Agent>(`/v1/agents/${id}`, body),
  createAgent: (definition: AgentDefinition, schedules: Design["schedules"]) => post<Agent>("/v1/agents", { definition, schedules }),
  design: (requirement: string, answers: { question: string; answer: string }[], agentId?: string) =>
    post<Design>("/v1/agents/design", { requirement, answers, agent_id: agentId }),
  chat: (agentId: string, message: string, conversationId?: string) =>
    post<ChatTurn>(`/v1/agents/${agentId}/chat`, { message, conversation_id: conversationId }),
  conversations: (agentId: string) => get<{ conversations: ConversationItem[] }>(`/v1/agents/${agentId}/conversations`),
  conversation: (id: string) => get<Conversation>(`/v1/conversations/${id}`),
  deleteConversation: (id: string) => del(`/v1/conversations/${id}`),
  spend: (agentId: string) => get<Spend>(`/v1/agents/${agentId}/spend`),
  updateSchedule: (id: string, body: Partial<Pick<Schedule, "label" | "cron" | "timezone" | "task" | "enabled">>) => put<Schedule>(`/v1/schedules/${id}`, body),
  runSchedule: (id: string) => post<{ conversation_id?: string; status?: string } & Record<string, unknown>>(`/v1/schedules/${id}/run`),

  predictions: (params: { symbol?: string; checked?: boolean; limit?: number }) => get<{ predictions: Prediction[] }>(`/v1/predictions${q(params)}`),
  trackRecord: (symbol?: string, days = 90) => get<TrackRecord>(`/v1/predictions/track-record${q({ symbol, days })}`),
  evaluatePredictions: () => post<Record<string, unknown>>("/v1/predictions/evaluate"),

  validationRuns: () => get<{ runs: ValidationRun[] }>("/v1/validation/runs"),
  validationRun: (id: string) => get<ValidationRun>(`/v1/validation/runs/${id}`),
  startValidation: (params: Record<string, unknown>) => post<{ id: string; status: string }>("/v1/validation/runs", params),
  startIntradayValidation: (params: Record<string, unknown>) => post<{ id: string; status: string }>("/v1/validation/intraday-runs", params),

  // Alerts and where they are sent
  alertRules: () => get<{ rules: AlertRule[]; engine: Record<string, unknown> }>("/v1/alerts/rules"),
  createAlert: (body: Partial<AlertRule> & { symbol: string; level: number }) => post<AlertRule>("/v1/alerts/rules", body),
  updateAlert: (id: string, body: Partial<Pick<AlertRule, "direction" | "level" | "channels" | "repeat" | "cooldown_minutes" | "note" | "enabled">>) =>
    put<AlertRule>(`/v1/alerts/rules/${id}`, body),
  deleteAlert: (id: string) => del(`/v1/alerts/rules/${id}`),
  alertEvents: (params: { limit?: number; after?: string; unread?: boolean } = {}) => get<{ events: AlertEvent[]; unread: number }>(`/v1/alerts/events${q(params)}`),
  markAlertsRead: (ids?: string[]) => post<{ marked: number }>("/v1/alerts/events/read", { ids }),
  clearAlertEvents: () => del("/v1/alerts/events"),
  alertChannels: () => get<{ channels: Record<"app" | Channel, ChannelInfo>; how: string }>("/v1/alerts/channels"),
  testChannel: (channel: Channel) => post<AlertEvent>(`/v1/alerts/channels/${channel}/test`),
  reports: () => get<{ reports: ReportSchedule[] }>("/v1/alerts/reports"),
  setReportNotify: (id: string, body: { notify?: Channel[]; enabled?: boolean }) => put<ReportSchedule>(`/v1/schedules/${id}`, body),

  // Paper portfolios
  // single_strategy: only the strategies switched on trade, so no portfolio may follow the signals by itself
  portfolios: () => get<{ portfolios: PortfolioSummary[]; single_strategy?: boolean }>("/v1/portfolios"),
  portfolio: (id: string) => get<Portfolio>(`/v1/portfolios/${id}`),
  createPortfolio: (body: { name: string; starting_cash: number; kind: "manual" | "signals"; signals?: Partial<SignalSettings> }) => post<Portfolio>("/v1/portfolios", body),
  updatePortfolio: (id: string, body: { name?: string; signals?: Partial<SignalSettings> }) => put<Portfolio>(`/v1/portfolios/${id}`, body),
  deletePortfolio: (id: string) => del(`/v1/portfolios/${id}`),
  previewOrder: (id: string, body: { symbol: string; side: "buy" | "sell"; quantity: number }) => post<OrderPreview>(`/v1/portfolios/${id}/orders/preview`, body),
  placeOrder: (id: string, body: { symbol: string; side: "buy" | "sell"; quantity: number; note?: string }) => post<PaperOrder>(`/v1/portfolios/${id}/orders`, body),
  cancelOrder: (id: string, orderId: string) => request<PaperOrder>("DELETE", `/v1/portfolios/${id}/orders/${orderId}`),

  // Option chains and intraday research
  optionChain: (underlying: string, expiry?: string) => get<OptionChain>(`/v1/options/chain${q({ underlying, expiry })}`),
  intradayForecast: (symbol: string, interval: string, ahead: number) => get<IntradayForecast>(`/v1/intraday/forecast${q({ symbol, interval, ahead })}`),
  intradayVerdict: (interval: string, ahead: number, symbol?: string) => get<IntradayVerdict>(`/v1/intraday/verdict${q({ interval, ahead, symbol })}`),

  // Events calendar (no-trade windows), fundamental health, news sentiment
  events: (params: { from?: string; to?: string; symbol?: string; kinds?: string; market_wide?: boolean } = {}) => get<EventsList>(`/v1/events${q(params)}`),
  createEvent: (body: EventInput) => post<MarketEvent>("/v1/events", body),
  updateEvent: (id: string, body: EventUpdate) => put<MarketEvent>(`/v1/events/${id}`, body),
  deleteEvent: (id: string) => del(`/v1/events/${id}`),
  refreshEvents: (symbols?: string[]) => post<EventsRefresh>("/v1/events/refresh", symbols?.length ? { symbols } : {}),
  fundamentalHealth: (symbol: string) => get<FundamentalHealth>(`/v1/fundamentals/${encodeURIComponent(symbol)}`),
  newsSentiment: (symbol?: string) => get<NewsSentimentView>(`/v1/news/sentiment${q({ symbol })}`),

  // The autonomous intraday paper trader
  traders: () => get<{ agents: TradingAgent[]; live_ready: boolean; live_problem: string | null }>("/v1/trading/agents"),
  trader: (id: string) => get<TradingAgent>(`/v1/trading/agents/${id}`),
  createTrader: (body: { name: string; settings?: Partial<TraderSettings> }) => post<TradingAgent>("/v1/trading/agents", body),
  updateTrader: (id: string, body: { name?: string; settings?: TraderSettings }) => put<TradingAgent>(`/v1/trading/agents/${id}`, body),
  deleteTrader: (id: string) => del(`/v1/trading/agents/${id}`),
  traderControl: (id: string, action: "start" | "pause" | "resume" | "stop" | "kill") =>
    post<{ status: string; closed?: number; still_open?: { symbol: string; why: string }[] }>(`/v1/trading/agents/${id}/${action}`),
  traderTrades: (id: string, params: { status?: string; mode?: string; limit?: number } = {}) => get<{ trades: TradingTrade[] }>(`/v1/trading/agents/${id}/trades${q(params)}`),
  tradingTrade: (tradeId: string) => get<TradingTrade>(`/v1/trading/trades/${tradeId}`),
  tradeHistory: (params: { days?: number; start?: string; end?: string; agent_id?: string; outcome?: string; q?: string } = {}) =>
    get<TradeHistory>(`/v1/trading/history${q(params)}`),
  traderEvents: (id: string, params: { mode?: string; kind?: string; limit?: number } = {}) => get<{ events: TradingEvent[] }>(`/v1/trading/agents/${id}/events${q(params)}`),
  traderDays: (id: string, mode = "live") => get<{ days: TradingDay[] }>(`/v1/trading/agents/${id}/days${q({ mode })}`),
  traderWatchlist: (id: string) => get<{ rows: TraderScanRow[]; scan: Record<string, unknown>; regime?: Record<string, unknown> }>(`/v1/trading/agents/${id}/watchlist`),
  traderDecisions: (id: string) => get<{ decisions: Decision[] }>(`/v1/trading/agents/${id}/opportunities`),
  startReplay: (id: string, body: { day: string; symbols?: string[]; index?: boolean; models?: boolean }) => post<ReplayRun>(`/v1/trading/agents/${id}/replays`, body),
  replays: (id: string) => get<{ runs: ReplayRun[] }>(`/v1/trading/agents/${id}/replays`),
  indicators: () => get<IndicatorCatalog>("/v1/trading/indicators"),
  strategies: () =>
    get<{
      strategies: TradingStrategy[]; single_strategy?: boolean; trades_with?: string[] | null; paper_trades_with?: string[] | null;
      shadow_only?: string[] | null; validated_gate?: boolean; master?: string[];
    }>("/v1/trading/strategies"),
  strategyShadow: (id: string) => get<ShadowRecord>(`/v1/trading/strategies/${id}/shadow`),
  atps: () => get<AtpsInfo>("/v1/trading/atps"),
  checkStrategy: (definition: StrategyDef) => post<{ definition: StrategyDef; rules: Record<string, string | null>; live_only: boolean }>("/v1/trading/strategies/check", { definition }),
  createStrategy: (definition: StrategyDef, source: "user" | "words" = "user") => post<TradingStrategy>("/v1/trading/strategies", { definition, source }),
  updateStrategy: (id: string, definition: StrategyDef, why = "") => put<TradingStrategy>(`/v1/trading/strategies/${id}`, { definition, why }),
  strategyVersions: (id: string) => get<{ versions: StrategyVersion[] }>(`/v1/trading/strategies/${id}/versions`),
  restoreVersion: (id: string, version: number) => post<TradingStrategy>(`/v1/trading/strategies/${id}/versions/${version}/restore`),
  strategyAction: (id: string, action: "pause" | "activate" | "reset") => post<TradingStrategy>(`/v1/trading/strategies/${id}/${action}`),
  /** The On / Off switch (single-strategy server): only switched-on strategies trade. confirm: switching on an unvalidated one. */
  switchStrategy: (id: string, on: boolean, confirm = false) => post<TradingStrategy>(`/v1/trading/strategies/${id}/trading`, { on, confirm }),
  /** What a strategy may trade (the indices with options, the Nifty 500), and where one strategy trades. */
  markets: () => get<MarketsInfo>("/v1/trading/markets"),
  setStrategyMarkets: (id: string, body: Partial<StrategyMarkets>) => put<TradingStrategy>(`/v1/trading/strategies/${id}/markets`, body),
  deleteStrategy: (id: string) => del(`/v1/trading/strategies/${id}`),
  backtest: (id: string, body: { definition?: StrategyDef; symbols?: string[]; days?: number } = {}) => post<BacktestScore>(`/v1/trading/strategies/${id}/backtest`, body),
  draftStrategy: (text: string) => post<{ definition: StrategyDef; rules: Record<string, string | null>; notes: string; attempts: number; live_only: boolean }>("/v1/trading/strategies/draft", { text }),
  learning: () => get<LearningView>("/v1/trading/learning"),
  testProposal: (body: { strategy: string; change: Record<string, unknown>; apply?: boolean }) =>
    post<{ applied: boolean; better?: boolean; why: string; current?: Partial<BacktestScore>; changed?: Partial<BacktestScore> }>("/v1/trading/learning/proposals/test", body),
};

/** What went wrong and what to do, in words a user can act on. */
export function friendlyError(e: unknown): string {
  if (e instanceof ToolError) return capitalize(e.message);
  if (e instanceof ApiError) {
    if (e.status === 401) return "Your sign-in has ended. Sign in again.";
    if (e.status === 503 && /BACKEND_API_KEY/.test(e.message)) return "The backend has no API key set. Set BACKEND_API_KEY in the backend's environment and restart it.";
    if (e.status === 404 && e.message === "Not Found") return "The backend does not have this feature yet (it is an older build). Rebuild and restart the backend, then try again.";
    return capitalize(e.message);
  }
  if (e instanceof Error) return capitalize(e.message);
  return "Something went wrong. Try again.";
}

function capitalize(s: string): string {
  const t = s.trim();
  if (!t) return "Something went wrong. Try again.";
  const out = t[0].toUpperCase() + t.slice(1);
  return /[.!?]$/.test(out) ? out : `${out}.`;
}
