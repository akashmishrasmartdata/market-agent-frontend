import { useEffect, useMemo, useSyncExternalStore } from "react";
import { API_BASE, ensureFresh, withToken } from "./auth";
import type { Quote } from "./types";

/** One trade pushed by the backend (GET /v1/market/stream, from Upstox's WebSocket feed). */
export type Tick = {
  symbol: string;
  currency: string;
  price: number;
  previous_close: number;
  change: number;
  change_pct: number;
  price_time: string;
  market_open: boolean;
};

/**
 * Live prices pushed as they trade. Every component that shows prices adds its symbols; the page keeps ONE stream to
 * the backend with all of them (browsers allow only a few connections per site), opened again when the set changes.
 * `live` is false while the stream is down or the backend has no live feed (no Upstox): the pages keep polling then.
 */
class LiveStore {
  private counts = new Map<string, number>();
  private ticks = new Map<string, Tick>();
  private es: EventSource | null = null;
  private current = "";
  private timer: number | undefined;
  private off = false; // the backend said it has no live feed
  private listeners = new Set<() => void>();
  live = false;
  version = 0;

  watch(symbols: string[]): () => void {
    const unique = [...new Set(symbols)];
    for (const s of unique) this.counts.set(s, (this.counts.get(s) || 0) + 1);
    this.schedule();
    return () => {
      for (const s of unique) {
        const n = (this.counts.get(s) || 0) - 1;
        if (n > 0) this.counts.set(s, n);
        else this.counts.delete(s);
      }
      this.schedule();
    };
  }

  tick(symbol: string): Tick | undefined {
    return this.ticks.get(symbol);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit() {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  private schedule() {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.connect(), 300); // components mounting together share one stream
  }

  private connect() {
    const key = [...this.counts.keys()].sort().join(",");
    if (key === this.current || this.off) return;
    this.es?.close();
    this.es = null;
    this.current = key;
    if (!key) {
      this.setLive(false);
      return;
    }
    const es = new EventSource(withToken(`${API_BASE}/v1/market/stream?symbols=${encodeURIComponent(key)}`));
    this.es = es;
    es.onmessage = (e) => {
      try {
        for (const t of (JSON.parse(e.data) as { quotes: Tick[] }).quotes) this.ticks.set(t.symbol, t);
        this.emit();
      } catch {
        /* a broken message: the next one repairs it */
      }
    };
    es.addEventListener("status", (e) => {
      try {
        this.setLive(Boolean(JSON.parse((e as MessageEvent).data).live));
      } catch {
        this.setLive(false);
      }
    });
    es.addEventListener("off", () => {
      this.off = true;
      es.close();
      this.setLive(false);
    });
    es.onerror = () => {
      this.setLive(false);
      // The browser reconnects by itself, with the same address. That address carries an access token that may have
      // run out meanwhile (a refused reconnect is never tried again), so it reconnects itself with a fresh one.
      if (this.es !== es) return;
      es.close();
      this.es = null;
      this.current = "";
      window.setTimeout(() => {
        void ensureFresh()
          .catch(() => undefined)
          .finally(() => this.schedule());
      }, 3000);
    };
  }

  private setLive(v: boolean) {
    if (this.live !== v) {
      this.live = v;
      this.emit();
    }
  }
}

export const liveStore = new LiveStore();

/** Whether prices are being pushed live, re-rendering on every pushed trade of `symbols`. */
export function useLive(symbols: string[]): boolean {
  const key = [...new Set(symbols)].sort().join(",");
  useEffect(() => (key ? liveStore.watch(key.split(",")) : undefined), [key]);
  useSyncExternalStore(liveStore.subscribe, () => liveStore.version);
  return liveStore.live;
}

/** A quote with its newest pushed trade over it (only when that trade is newer and in the same currency). A quote the
 * backend could not fetch (an Upstox refusal, a timeout) shows the pushed trade instead of "Not available". */
export function withTick(q: Quote): Quote {
  const t = liveStore.tick(q.symbol);
  if (t && q.error) {
    const { error: _error, ...rest } = q;
    return {
      ...rest,
      currency: t.currency,
      close: t.price,
      previous_close: t.previous_close,
      change: t.change,
      change_pct: t.change_pct,
      price_time: t.price_time,
      market_open: t.market_open,
    };
  }
  if (!t || q.error || (q.currency ?? "") !== (t.currency ?? "")) return q;
  if (q.price_time && Date.parse(q.price_time) > Date.parse(t.price_time)) return q;
  return {
    ...q,
    close: t.price,
    previous_close: t.previous_close,
    change: t.change,
    change_pct: t.change_pct,
    price_time: t.price_time,
    market_open: t.market_open,
    high_52w: q.high_52w !== undefined ? Math.max(q.high_52w, t.price) : q.high_52w,
    low_52w: q.low_52w !== undefined ? Math.min(q.low_52w, t.price) : q.low_52w,
  };
}

/** Quotes kept live: each one's newest pushed trade over it. `live` says whether the push is on. */
export function useLiveQuotes(quotes: Quote[] | undefined): { quotes: Quote[] | undefined; live: boolean } {
  // Every symbol, also one whose quote failed: the stream may still carry it (the backend leaves out what it cannot).
  const symbols = useMemo(() => (quotes || []).map((q) => q.symbol), [quotes]);
  const live = useLive(symbols);
  const version = liveStore.version;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const merged = useMemo(() => quotes?.map(withTick), [quotes, version]);
  return { quotes: merged, live };
}

/** While prices are pushed, the full quotes (sparklines, 52-week range) are fetched again only this often. */
export const LIVE_PUSH_REFRESH_MS = 60_000;
