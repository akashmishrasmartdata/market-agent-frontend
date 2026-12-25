// Number and date formats. Every price is in rupees (the backend converts prices quoted abroad), with Indian grouping
// (1,23,456.78) and a ₹ sign; indices and yields are points, with no sign. A price still in another currency (no exchange
// rate that day) shows that currency's sign.

const nf = new Map<string, Intl.NumberFormat>();

function fmt(locale: string, opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = locale + JSON.stringify(opts);
  let f = nf.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, opts);
    nf.set(key, f);
  }
  return f;
}

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** A price with its currency sign: "₹1,23,456.78"; points (currency "") have none. */
export function price(x: number | null | undefined, currency?: string, digits = 2): string {
  if (!isNum(x)) return "—";
  const sign = x < 0 ? "−" : "";
  return sign + currencySymbol(currency) + plain(Math.abs(x), currency, digits);
}

/** The number alone, grouped for its currency (chart axes, tight ranges). */
export function plain(x: number | null | undefined, currency?: string, digits = 2): string {
  if (!isNum(x)) return "—";
  const locale = !currency || currency === "INR" ? "en-IN" : "en-US";
  return fmt(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x);
}

/** "₹" for rupees, "$" for dollars, the code for others, nothing for points. */
export function currencySymbol(currency?: string): string {
  if (!currency) return "";
  if (currency === "INR") return "₹";
  if (currency === "USD") return "$";
  return `${currency} `;
}

/** "per 10 g" -> "₹ per 10 g"; for a price converted from abroad. */
export function unitLabel(currency?: string, unit?: string): string {
  return [currencySymbol(currency).trim(), unit].filter(Boolean).join(" ");
}

/** An AI cost (billed in dollars) in rupees, "₹1.14"; in dollars when the exchange rate is not known. */
export function aiCost(usd: number | null | undefined, inrPerUsd: number | null | undefined, digits = 2): string {
  if (!isNum(usd)) return "—";
  return isNum(inrPerUsd) ? price(usd * inrPerUsd, "INR", digits) : price(usd, "USD", Math.max(digits, 2));
}

export function num(x: number | null | undefined, digits = 2): string {
  if (!isNum(x)) return "—";
  return fmt("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x);
}

/** 0.1234 -> "12.3%" (a fraction). */
export function pct(x: number | null | undefined, digits = 1): string {
  if (!isNum(x)) return "—";
  return `${fmt("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(100 * x)}%`;
}

/** 1.23 -> "+1.23%" (already in percent). */
export function signedPct(x: number | null | undefined, digits = 2): string {
  if (!isNum(x)) return "—";
  const s = fmt("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(x));
  return `${x > 0 ? "+" : x < 0 ? "−" : ""}${s}%`;
}

export function signed(x: number | null | undefined, digits = 2): string {
  if (!isNum(x)) return "—";
  const s = fmt("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(x));
  return `${x > 0 ? "+" : x < 0 ? "−" : ""}${s}`;
}

/** Large amounts the Indian way: 1.9e13 -> "₹19.0 lakh crore"; USD in K/M/B. */
export function bigMoney(x: number | null | undefined, currency?: string): string {
  if (!isNum(x)) return "—";
  const sym = currencySymbol(currency || "INR");
  if (!currency || currency === "INR") {
    const crore = x / 1e7;
    if (Math.abs(crore) >= 1e5) return `${sym}${num(crore / 1e5, 2)} lakh cr`;
    if (Math.abs(crore) >= 1) return `${sym}${num(crore, 0)} cr`;
    return `${sym}${num(x, 0)}`;
  }
  return sym + fmt("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(x);
}

/** Indian short form: 38.4K, 9.6L, 1.2Cr (Intl's en-IN writes thousands as "T", which reads like trillions). */
export function compact(x: number | null | undefined): string {
  if (!isNum(x)) return "—";
  const a = Math.abs(x);
  const one = (v: number) => fmt("en-IN", { maximumFractionDigits: 1 }).format(v);
  if (a >= 1e7) return `${one(x / 1e7)}Cr`;
  if (a >= 1e5) return `${one(x / 1e5)}L`;
  if (a >= 1e3) return `${one(x / 1e3)}K`;
  return one(x);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-10" -> "10 Dec 2026" (dates only, no time zone shift). */
export function day(iso: string | null | undefined, withYear = true): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return withYear ? `${d} ${MONTHS[m - 1]} ${y}` : `${d} ${MONTHS[m - 1]}`;
}

/** The time of a live price in India: "13:15 IST" while its market is open, "Closed · 12 Dec" after. */
export function liveTime(q: { price_time?: string; market_open?: boolean }, seconds = false): string {
  if (!q.price_time) return "";
  const t = new Date(q.price_time);
  if (Number.isNaN(t.getTime())) return "";
  if (!q.market_open) return `Closed · ${t.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}`;
  const hm = t.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: seconds ? "2-digit" : undefined, hour12: false, timeZone: "Asia/Kolkata" });
  return `${hm} IST`;
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  return t.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function ago(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export function duration(seconds: number | null | undefined): string {
  if (!isNum(seconds)) return "—";
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${s % 60 ? `${s % 60} s` : ""}`.trim();
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function titleCase(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export function kindLabel(kind?: string): string {
  return ({ index: "Index", stock: "Stock", equity: "Stock", commodity: "Commodity", currency: "Currency", etf: "ETF" } as Record<string, string>)[kind || ""] || titleCase(kind || "");
}

/** Short display name for a Yahoo symbol: "RELIANCE.NS" -> "RELIANCE", "^NSEI" -> "NIFTY 50". */
export function shortSymbol(symbol: string, names?: Record<string, string>): string {
  if (names?.[symbol]) return names[symbol];
  return symbol.replace(/\.(NS|BO|MCX|CDS)$/, "").replace(/^\^/, "");
}

export const MODEL_NAMES: Record<string, string> = {
  random_walk: "No change (random walk)",
  drift: "Drift (trend continues)",
  momentum: "Momentum (20-day trend)",
  "kronos-mini": "Kronos-mini",
  "kronos-small": "Kronos-small",
  "kronos-base": "Kronos-base",
  "chronos-2": "Chronos-2",
  "timesfm-2.5": "TimesFM 2.5",
  "lightgbm-direction": "LightGBM (up/down)",
  "xgboost-direction": "XGBoost (up/down)",
  lightgbm: "LightGBM",
  xgboost: "XGBoost",
  finbert: "FinBERT",
  fingpt: "FinGPT",
};

export const modelName = (m: string) => MODEL_NAMES[m] || m;

export const BASELINES = new Set(["random_walk", "drift", "momentum"]);
