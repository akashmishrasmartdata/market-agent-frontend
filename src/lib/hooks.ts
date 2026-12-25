import { useCallback, useEffect, useRef, useState } from "react";
import { friendlyError } from "./api";

export type Loadable<T> = {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  reload: () => void;
  /** Loads again without showing loading or replacing the answer with an error (for live prices). */
  refresh: () => void;
  setData: (d: T | undefined) => void;
};

/** Loads on mount and whenever `deps` change. A reload keeps the last answer on screen (no flash) until the new one
 *  arrives; an answer from an older request never overwrites a newer one. */
export function useApi<T>(fn: () => Promise<T>, deps: unknown[], enabled = true): Loadable<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const seq = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const load = useCallback(() => {
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    fnRef
      .current()
      .then((d) => {
        if (id === seq.current) setData(d);
      })
      .catch((e) => {
        if (id === seq.current) setError(friendlyError(e));
      })
      .finally(() => {
        if (id === seq.current) setLoading(false);
      });
  }, []);

  const refresh = useCallback(() => {
    const id = ++seq.current;
    fnRef
      .current()
      .then((d) => {
        if (id === seq.current) {
          setData(d);
          setError(null);
        }
      })
      .catch(() => {}) // the last answer stays on screen
      .finally(() => {
        if (id === seq.current) setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (enabled) load();
    else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);

  return { data, error, loading, reload: load, refresh, setData };
}

/** Fired on window when notifications are read or cleared, so the header bell updates at once. */
export const ALERTS_CHANGED = "mi-alerts-changed";

/** How often live prices are fetched again (the backend keeps them 10 s, so viewers share one request). */
export const LIVE_REFRESH_MS = 15_000;

/** Calls `fn` every `ms` while the page is visible, and when it becomes visible again. */
export function useEvery(fn: () => void, ms: number, enabled = true): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (document.visibilityState === "visible") ref.current();
    };
    const id = window.setInterval(tick, ms);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [ms, enabled]);
}

/** Seconds since `running` became true (for "Working… 12 s" on long calls). */
export function useElapsed(running: boolean): number {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!running) return;
    setS(0);
    const t0 = Date.now();
    const id = window.setInterval(() => setS(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => window.clearInterval(id);
  }, [running]);
  return s;
}

/** Calls `fn` every `ms` while `active`. */
export function useInterval(fn: () => void, ms: number, active: boolean): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => ref.current(), ms);
    return () => window.clearInterval(id);
  }, [ms, active]);
}

export function useTheme(): ["light" | "dark", () => void] {
  const [theme, setTheme] = useState<"light" | "dark">(() => (document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"));
  const toggle = useCallback(() => {
    setTheme((t) => {
      const next = t === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem("mi-theme", next);
      } catch {
        /* private mode: the choice lasts for this page only */
      }
      return next;
    });
  }, []);
  return [theme, toggle];
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}
