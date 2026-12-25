import { api } from "./api";
import type { Agent, Universe, ValidationRun } from "./types";

// Answers several pages share, kept for a few minutes so moving between pages does not refetch them.
const store = new Map<string, { at: number; value: Promise<unknown> }>();

export function cached<T>(key: string, fn: () => Promise<T>, ttlMs = 5 * 60_000): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>;
  const value = fn().catch((e) => {
    store.delete(key);
    throw e;
  });
  store.set(key, { at: Date.now(), value });
  return value;
}

export function forget(prefix: string): void {
  for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k);
}

export const getUniverse = () => cached<Universe>("universe", api.universe, 60 * 60_000);

export const getAgents = () => cached<Agent[]>("agents", () => api.agents().then((r) => r.agents), 60_000);

/** The first agent: the one the dashboard's watchlist, scans and assistant use unless another is picked. */
export const getDefaultAgent = () => getAgents().then((a) => a.find((x) => x.status === "active") || a[0]);

/** The latest finished validation run with its full report, or null when none has finished. */
export const getLatestValidation = () =>
  cached<ValidationRun | null>(
    "validation:latest",
    async () => {
      const runs = (await api.validationRuns()).runs;
      const done = runs.find((r) => r.status === "done");
      return done ? api.validationRun(done.id) : null;
    },
    5 * 60_000,
  );

/** Rupees per US dollar at the latest close, or null without it. The LLM bills in dollars, so AI budgets are kept in dollars
 *  and shown in rupees at this rate. */
export const getInrPerUsd = () =>
  cached<number | null>(
    "fx:usd",
    // NSE's dollar futures with Upstox; without it, Yahoo's rate.
    () =>
      api
        .quotes(["USDINR.CDS"], 2)
        .then((r) => r.quotes[0]?.close ?? Promise.reject())
        .catch(() => api.quotes(["INR=X"], 2).then((r) => r.quotes[0]?.close ?? null))
        .catch(() => null),
    30 * 60_000,
  );
