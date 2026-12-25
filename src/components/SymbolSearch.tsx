import { Search } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, friendlyError } from "../lib/api";
import { getUniverse } from "../lib/cache";
import { kindLabel } from "../lib/format";
import { useDebounced } from "../lib/hooks";
import type { SearchMatch } from "../lib/types";
import { cx, Kbd } from "./ui";

const QUICK: SearchMatch[] = [
  { symbol: "^NSEI", name: "Nifty 50", kind: "index" },
  { symbol: "^NSEBANK", name: "Nifty Bank", kind: "index" },
  { symbol: "RELIANCE.NS", name: "Reliance Industries", kind: "stock" },
  { symbol: "HDFCBANK.NS", name: "HDFC Bank", kind: "stock" },
  { symbol: "GOLDBEES.NS", name: "Nippon India Gold ETF", kind: "etf" },
];
// With Upstox (the backend lists NSE currency futures), gold, silver and the dollar are the Indian futures.
const QUICK_UPSTOX: SearchMatch[] = [
  ...QUICK.slice(0, 4),
  { symbol: "GOLD.MCX", name: "Gold futures (MCX)", kind: "commodity" },
  { symbol: "SILVER.MCX", name: "Silver futures (MCX)", kind: "commodity" },
  { symbol: "USDINR.CDS", name: "US dollar futures (NSE)", kind: "currency" },
];

export function SymbolSearch() {
  const nav = useNavigate();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [quick, setQuick] = useState<SearchMatch[]>(QUICK);
  const [items, setItems] = useState<SearchMatch[]>(QUICK);
  const [active, setActive] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const q = useDebounced(text.trim(), 250);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.key === "/" || (e.key === "k" && (e.metaKey || e.ctrlKey))) && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    getUniverse()
      .then((u) => u.currencies.some((s) => s.endsWith(".CDS")) && setQuick(QUICK_UPSTOX))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!q) {
      setItems(quick);
      setNote(null);
      return;
    }
    const ctl = new AbortController();
    api
      .search(q, ctl.signal)
      .then((r) => {
        setItems(r.matches);
        setNote(r.matches.length ? null : "No match. Press Enter to try it as a symbol.");
        setActive(0);
      })
      .catch((e) => {
        if ((e as Error).name !== "AbortError") setNote(friendlyError(e));
      });
    return () => ctl.abort();
  }, [q, quick]);

  const go = (symbol: string) => {
    setOpen(false);
    setText("");
    input.current?.blur();
    nav(`/instrument/${encodeURIComponent(symbol)}`);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (items[active]) go(items[active].symbol);
      else if (text.trim()) go(text.trim());
    } else if (e.key === "Escape") {
      setOpen(false);
      input.current?.blur();
    }
  };

  return (
    <div className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
      <input
        ref={input}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKey}
        placeholder="Search a stock, index or commodity"
        aria-label="Search instruments"
        role="combobox"
        aria-expanded={open}
        aria-controls="symbol-search-list"
        className="h-9 w-full rounded-lg border border-line bg-surface-2 pl-9 pr-12 text-sm text-ink placeholder:text-ink-3 focus:border-accent focus:bg-surface focus:outline-none"
      />
      <span className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 sm:block">
        <Kbd>/</Kbd>
      </span>
      {open && (
        <div id="symbol-search-list" role="listbox" className="absolute left-0 right-0 top-11 z-40 overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
          {!q && <div className="px-3 pb-1 pt-2.5 text-xs font-medium text-ink-3">Popular</div>}
          {items.map((m, i) => (
            <button
              key={m.symbol}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                go(m.symbol);
              }}
              onMouseEnter={() => setActive(i)}
              className={cx("flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm", i === active ? "bg-surface-2" : "")}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink">{m.name}</span>
                <span className="block text-xs text-ink-3">{m.symbol}</span>
              </span>
              <span className="shrink-0 text-xs text-ink-2">
                {kindLabel(m.kind)}
                {m.exchange ? ` · ${m.exchange}` : ""}
              </span>
            </button>
          ))}
          {note && <div className="px-3 py-2.5 text-sm text-ink-2">{note}</div>}
        </div>
      )}
    </div>
  );
}
