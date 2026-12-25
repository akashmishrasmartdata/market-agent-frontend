// A dropdown of checkboxes for picking several values (none picked = all), with a search box for long lists.

import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx, inputClass } from "./ui";

export function MultiSelect({ label, options, value, onChange, allLabel, format = (s) => s, width = "w-44" }: {
  label: string;
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
  allLabel: string;
  format?: (s: string) => string;
  width?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const shown = options.filter((o) => !q || format(o).toLowerCase().includes(q.toLowerCase()));
  const text = !value.length ? allLabel : value.length <= 2 ? value.map(format).join(", ") : `${value.length} chosen`;
  const toggle = (o: string) => onChange(value.includes(o) ? value.filter((v) => v !== o) : [...value, o]);
  return (
    <div className="relative" ref={box}>
      <div className="text-[13px] font-medium text-ink-2">{label}</div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${text}`}
        disabled={!options.length}
        className={cx("mt-1 inline-flex h-9 items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 text-left text-[13px] text-ink hover:bg-surface-2 disabled:opacity-50", width)}
      >
        <span className="truncate">{text}</span>
        <ChevronDown className="size-4 shrink-0 text-ink-3" />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-40 mt-1 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-line bg-surface p-2 shadow-xl">
          {options.length > 8 && (
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-ink-3" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label={`Search ${label}`} className={cx(inputClass, "pl-8")} />
            </div>
          )}
          <button type="button" onClick={() => onChange([])} className={cx("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-surface-2", !value.length ? "font-semibold text-ink" : "text-ink-2")}>
            <Check className={cx("size-4", value.length > 0 && "invisible")} />
            {allLabel}
          </button>
          <div role="listbox" aria-multiselectable aria-label={label} className="max-h-64 overflow-y-auto">
            {shown.map((o) => {
              const on = value.includes(o);
              return (
                <button
                  key={o}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => toggle(o)}
                  className={cx("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-surface-2", on ? "font-semibold text-ink" : "text-ink-2")}
                >
                  <span className={cx("grid size-4 shrink-0 place-items-center rounded border", on ? "border-accent bg-accent text-accent-ink" : "border-line")}>
                    {on && <Check className="size-3" />}
                  </span>
                  <span className="truncate">{format(o)}</span>
                </button>
              );
            })}
            {!shown.length && <div className="px-2 py-1.5 text-[13px] text-ink-3">Nothing matches.</div>}
          </div>
        </div>
      )}
    </div>
  );
}
