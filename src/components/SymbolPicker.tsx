import { Search, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api } from "../lib/api";
import { kindLabel } from "../lib/format";
import { useDebounced } from "../lib/hooks";
import type { SearchMatch } from "../lib/types";
import { cx } from "./ui";

/** Pick an instrument for a form (an alert, an order): type a name or symbol, choose from the matches. */
export function SymbolPicker({
  value,
  onPick,
  label,
  placeholder = "Search a stock, index or commodity",
  quick = [],
  allow,
  className,
}: {
  value: SearchMatch | null;
  onPick: (m: SearchMatch | null) => void;
  label: string;
  placeholder?: string;
  quick?: SearchMatch[];
  /** Matches that may be picked; the rest are shown greyed with the reason. */
  allow?: (m: SearchMatch) => string | null;
  className?: string;
}) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<SearchMatch[]>(quick);
  const [active, setActive] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const q = useDebounced(text.trim(), 250);
  const box = useRef<HTMLDivElement>(null);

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
        setActive(0);
        setNote(r.matches.length ? null : `Nothing listed in India matches “${q}”.`);
      })
      .catch((e) => {
        if ((e as Error).name !== "AbortError") setNote("Search did not answer. Try again, or type the full symbol (e.g. TCS.NS).");
      });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = (m: SearchMatch) => {
    if (allow?.(m)) return;
    onPick(m);
    setText("");
    setOpen(false);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && open && items[active]) {
      e.preventDefault();
      pick(items[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  if (value)
    return (
      <div className={cx("flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-sm", className)}>
        <span className="min-w-0 truncate font-medium">{value.name}</span>
        <span className="shrink-0 text-xs text-ink-3">{value.symbol}</span>
        <button type="button" className="ml-auto text-ink-3 hover:text-ink" aria-label={`Change ${label.toLowerCase()}`} onClick={() => onPick(null)}>
          <X className="size-4" />
        </button>
      </div>
    );

  return (
    <div ref={box} className={cx("relative", className)}>
      <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-ink-3" aria-hidden />
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKey}
        placeholder={placeholder}
        aria-label={label}
        role="combobox"
        aria-expanded={open}
        className="h-9 w-full rounded-lg border border-line bg-surface pl-8 pr-3 text-sm focus:border-accent focus:outline-none"
      />
      {open && (items.length > 0 || note) && (
        <ul role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-line bg-surface py-1 shadow-lg">
          {items.map((m, i) => {
            const why = allow?.(m) || null;
            return (
              <li
                key={m.symbol}
                role="option"
                aria-selected={i === active}
                aria-disabled={Boolean(why)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(m);
                }}
                onMouseEnter={() => setActive(i)}
                className={cx("cursor-pointer px-3 py-2 text-sm", i === active && "bg-surface-2", why && "cursor-not-allowed opacity-60")}
                title={why || undefined}
              >
                <div className="flex items-center gap-2">
                  <span className="min-w-0 truncate font-medium">{m.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-ink-3">{m.symbol}</span>
                </div>
                <div className="text-xs text-ink-3">{why || kindLabel(m.kind)}</div>
              </li>
            );
          })}
          {note && <li className="px-3 py-2 text-xs text-ink-2">{note}</li>}
        </ul>
      )}
    </div>
  );
}
