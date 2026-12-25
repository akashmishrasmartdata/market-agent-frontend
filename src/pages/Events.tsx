import { Ban, CalendarClock, CalendarDays, ExternalLink, Pencil, Plus, RefreshCw, Save, ShieldAlert, ShieldCheck, Trash2, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useFeedback } from "../components/feedback";
import { SymbolPicker } from "../components/SymbolPicker";
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, Loading, Notice, PageHeader, Segmented, Switch, cx, inputClass } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { ago, day } from "../lib/format";
import { useApi, useEvery } from "../lib/hooks";
import type { EventImpact, EventInput, EventKind, EventUpdate, MarketEvent, SearchMatch } from "../lib/types";

// The events calendar: results, ex-dates, F&O expiries, RBI policy, CPI and GDP days, and which of them stop new trades
// in the auto trader (the backend decides; this page shows its windows and lets the user change them).

const KINDS: { value: EventKind; label: string; stock?: boolean }[] = [
  { value: "results", label: "Results", stock: true },
  { value: "dividend", label: "Ex-dividend", stock: true },
  { value: "split", label: "Split", stock: true },
  { value: "bonus", label: "Bonus", stock: true },
  { value: "board_meeting", label: "Board meeting", stock: true },
  { value: "expiry", label: "F&O expiry" },
  { value: "rbi_policy", label: "RBI policy" },
  { value: "cpi", label: "CPI inflation" },
  { value: "gdp", label: "GDP" },
  { value: "budget", label: "Union Budget" },
  { value: "custom", label: "Custom" },
];
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.value, k.label])) as Record<EventKind, string>;
const STOCK_KINDS = new Set(KINDS.filter((k) => k.stock).map((k) => k.value));

const RANGES = [
  { value: 14, label: "2 weeks" },
  { value: 30, label: "1 month" },
  { value: 60, label: "2 months" },
  { value: 120, label: "4 months" },
];

const QUICK: SearchMatch[] = [
  { symbol: "^NSEI", name: "Nifty 50", kind: "index" },
  { symbol: "^NSEBANK", name: "Nifty Bank", kind: "index" },
  { symbol: "RELIANCE.NS", name: "Reliance Industries", kind: "stock" },
  { symbol: "HDFCBANK.NS", name: "HDFC Bank", kind: "stock" },
  { symbol: "INFY.NS", name: "Infosys", kind: "stock" },
  { symbol: "TCS.NS", name: "Tata Consultancy Services", kind: "stock" },
];

/** Today's date in India, "YYYY-MM-DD". */
function todayIst(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

function weekday(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
}

function whenLabel(iso: string, today: string): string {
  const n = daysBetween(today, iso);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

function sourceLabel(e: MarketEvent): { text: string; href?: string } {
  if (/^https?:\/\//.test(e.source)) return { text: "Official source", href: e.source };
  if (e.source === "yahoo") return { text: "Yahoo Finance" };
  if (e.source === "upstox") return { text: "Exchange (Upstox)" };
  if (e.source === "user") return { text: "Added by you" };
  return { text: e.source };
}

const IMPACT_TONE: Record<EventImpact, "down" | "warn" | "neutral"> = { high: "down", medium: "warn", low: "neutral" };

export default function Events() {
  const { toast } = useFeedback();
  const [range, setRange] = useState(30);
  const [kind, setKind] = useState<EventKind | "">("");
  const [inst, setInst] = useState<SearchMatch | null>(null);
  const [marketWide, setMarketWide] = useState(true);
  const [onlyBlocking, setOnlyBlocking] = useState(false);
  const [editing, setEditing] = useState<MarketEvent | "new" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const today = todayIst();
  // From a few days back: yesterday's after-hours results (or Friday's, on a Monday) can still block this morning.
  const list = useApi(
    () => api.events({ from: addDays(today, -4), to: addDays(today, range), kinds: kind || undefined, symbol: inst?.symbol, market_wide: marketWide }),
    [range, kind, inst?.symbol, marketWide, today],
  );
  useEvery(list.refresh, 60_000);

  const events = list.data?.events;
  const shown = useMemo(
    () => (events || []).filter((e) => (e.date >= today || e.restriction.active) && (!onlyBlocking || e.restriction.blocks)),
    [events, today, onlyBlocking],
  );
  const groups = useMemo(() => {
    const out: { date: string; events: MarketEvent[] }[] = [];
    for (const e of shown) {
      const last = out[out.length - 1];
      if (last && last.date === e.date) last.events.push(e);
      else out.push({ date: e.date, events: [e] });
    }
    return out;
  }, [shown]);
  const active = (events || []).filter((e) => e.restriction.active);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const r = await api.refreshEvents();
      const n = (k: "added" | "updated" | "removed") => (r.official?.[k] || 0) + (r.yahoo?.[k] || 0) + (r.expiries?.[k] || 0);
      toast(`Events refreshed${r.seconds !== undefined ? ` in ${Math.round(r.seconds)} s` : ""}: ${n("added")} new, ${n("updated")} changed, ${n("removed")} removed.`, "ok");
      if (r.errors.length)
        toast(
          `${r.errors.length} source${r.errors.length === 1 ? "" : "s"} did not answer (${r.errors[0]}${r.errors.length > 1 ? ", …" : ""}). Their events stay as they were; refresh again later.`,
          "info",
        );
      list.reload();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setRefreshing(false);
    }
  };

  const openEditor = (e: MarketEvent | "new") => {
    setEditing(e);
    window.setTimeout(() => editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  };

  return (
    <div>
      <PageHeader
        title="Events"
        subtitle="Results, ex-dates, F&O expiries, RBI policy, CPI and GDP days, and which of them stop new trades in the auto trader. Times are IST."
        right={
          <>
            <Button icon={<RefreshCw className="size-4" />} busy={refreshing} onClick={refresh} title="Read Yahoo Finance, the exchange's expiries and the official dates again">
              Refresh
            </Button>
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => openEditor("new")}>
              Add event
            </Button>
          </>
        }
      />

      {list.data &&
        (active.length ? (
          <Notice tone="warn" icon={<ShieldAlert className="size-4 text-warn" />} className="mb-6">
            <div className="font-medium">Restricting new trades now</div>
            <ul className="mt-1 space-y-0.5">
              {active.map((e) => (
                <li key={e.id}>
                  <span className="font-medium">{e.title}</span> · {e.restriction.text}
                </li>
              ))}
            </ul>
          </Notice>
        ) : (
          <Notice tone="up" icon={<ShieldCheck className="size-4 text-up" />} className="mb-6">
            No event stops new trades right now{inst ? ` in ${inst.name}` : ""}.
          </Notice>
        ))}

      <div ref={editorRef}>
        {editing && (
          <EventEditor
            key={editing === "new" ? "new" : editing.id}
            event={editing === "new" ? null : editing}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              list.reload();
            }}
          />
        )}
      </div>

      <Card pad={false}>
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
          <Field label="Kind" className="w-full sm:w-44">
            <select value={kind} onChange={(e) => setKind(e.target.value as EventKind | "")} className={inputClass} aria-label="Kind of event">
              <option value="">All kinds</option>
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Instrument" className="w-full sm:w-72">
            <SymbolPicker value={inst} onPick={setInst} label="Instrument" placeholder="All instruments" quick={QUICK} />
          </Field>
          <Field label="Period">
            <Segmented value={range} onChange={setRange} options={RANGES} label="Period" size="sm" />
          </Field>
          <div className="flex flex-wrap items-center gap-4 pb-1.5">
            {inst && (
              <label className="inline-flex items-center gap-2 text-[13px] text-ink-2">
                <Switch on={marketWide} onChange={setMarketWide} label="Also show market-wide events" />
                Market-wide too
              </label>
            )}
            <label className="inline-flex items-center gap-2 text-[13px] text-ink-2">
              <Switch on={onlyBlocking} onChange={setOnlyBlocking} label="Only events that stop trading" />
              Only those that stop trading
            </label>
          </div>
        </div>

        {list.error && <ErrorNote message={list.error} onRetry={list.reload} className="m-5" />}
        {!list.data && !list.error ? (
          <Loading label="Loading events…" />
        ) : list.data && !groups.length ? (
          <Empty title="No events in this period" icon={<CalendarDays className="size-5" />} action={<Button onClick={() => openEditor("new")}>Add one</Button>}>
            {kind || inst || onlyBlocking ? "Nothing matches these filters. Widen the period or clear a filter." : "Press Refresh to read the automatic sources, or add your own event."}
          </Empty>
        ) : (
          <div className={cx(list.loading && "opacity-60")}>
            {groups.map((g) => (
              <section key={g.date} aria-label={day(g.date)}>
                <h3 className="sticky top-14 z-10 flex items-baseline gap-2 border-b border-line bg-surface-2 px-5 py-2 text-[13px] font-semibold text-ink">
                  {weekday(g.date)} {day(g.date)}
                  <span className="font-normal text-ink-3">{whenLabel(g.date, today)}</span>
                </h3>
                <ul className="divide-y divide-line">
                  {g.events.map((e) => (
                    <EventRow key={e.id} e={e} onEdit={() => openEditor(e)} onChanged={list.reload} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        {list.data && (
          <div className="space-y-1 border-t border-line px-5 py-3 text-xs text-ink-3">
            <p>{list.data.how}</p>
            {list.data.last_refresh?.at ? (
              <p>
                Sources last read {ago(list.data.last_refresh.at)}: {list.data.last_refresh.yahoo?.symbols ?? 0} stocks from Yahoo Finance
                {list.data.last_refresh.expiries?.groups?.length ? `, expiries for ${list.data.last_refresh.expiries.groups.join(", ")}` : ", no expiries (they need Upstox)"}
                {list.data.last_refresh.errors.length ? `; ${list.data.last_refresh.errors.length} did not answer` : ""}.
              </p>
            ) : (
              <p>The automatic sources are read every morning at 07:30 IST and when you press Refresh.</p>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

function EventRow({ e, onEdit, onChanged }: { e: MarketEvent; onEdit: () => void; onChanged: () => void }) {
  const { toast, confirm } = useFeedback();
  const [busy, setBusy] = useState(false);
  const src = sourceLabel(e);
  const remove = async () => {
    if (!(await confirm({ title: "Delete this event?", body: `${e.title} · ${day(e.date)}`, confirmLabel: "Delete", danger: true }))) return;
    setBusy(true);
    try {
      await api.deleteEvent(e.id);
      toast("Event deleted.", "ok");
      onChanged();
    } catch (err) {
      toast(friendlyError(err), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className={cx("flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-3", e.restriction.active && "bg-warn-soft")}>
      <div className="num w-14 shrink-0 pt-0.5 text-[13px] font-medium text-ink-2">{e.time || "All day"}</div>
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge>{KIND_LABEL[e.kind] || e.kind_label}</Badge>
          <span className="text-sm font-medium text-ink">{e.title}</span>
          {e.symbol && (
            <Link to={`/instrument/${encodeURIComponent(e.symbol)}`} className="text-xs text-accent hover:underline">
              {e.symbol}
            </Link>
          )}
          {e.tentative && (
            <Badge tone="warn" title="Yahoo Finance's estimate: the company has not confirmed the date">
              Date not confirmed
            </Badge>
          )}
        </div>
        <div className={cx("mt-1 flex items-start gap-1.5 text-[13px]", e.restriction.blocks ? "text-ink" : "text-ink-2")}>
          {e.restriction.blocks ? <Ban className="mt-0.5 size-3.5 shrink-0 text-down" aria-hidden /> : <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-ink-3" aria-hidden />}
          <span>
            {e.restriction.text}
            {e.restriction.active && <span className="ml-1 font-medium text-warn">Active now.</span>}
            {e.restrict_custom && <span className="ml-1 text-ink-3">(window set by hand)</span>}
          </span>
        </div>
        {e.note && <p className="mt-1 line-clamp-2 text-xs text-ink-3" title={e.note}>{e.note}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Badge tone={IMPACT_TONE[e.impact]}>{e.impact} impact</Badge>
        {src.href ? (
          <a href={src.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-accent hover:underline" title={src.href}>
            {src.text} <ExternalLink className="size-3" aria-hidden />
          </a>
        ) : (
          <span className="text-xs text-ink-3">{src.text}</span>
        )}
        <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={onEdit} aria-label={`Edit ${e.title}`} title={e.editable === "all" ? "Edit" : "Change when it stops trading"}>
          {e.editable === "all" ? "Edit" : "Adjust"}
        </Button>
        {e.created_by === "user" && <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} busy={busy} onClick={remove} aria-label={`Delete ${e.title}`} title="Delete" />}
      </div>
    </li>
  );
}

type Mode = "default" | "custom" | "none";

function EventEditor({ event, onClose, onSaved }: { event: MarketEvent | null; onClose: () => void; onSaved: () => void }) {
  const { toast } = useFeedback();
  const system = event?.editable === "restriction";
  const [kind, setKind] = useState<EventKind>(event?.kind || "results");
  const [inst, setInst] = useState<SearchMatch | null>(event?.symbol ? { symbol: event.symbol, name: event.symbol_name || event.symbol } : null);
  const [date, setDate] = useState(event?.date || todayIst());
  const [time, setTime] = useState(event?.time || "");
  const [title, setTitle] = useState(event?.title || "");
  const [impact, setImpact] = useState<EventImpact>(event?.impact || "high");
  const [source, setSource] = useState(event && event.source !== "user" ? event.source : "");
  const [note, setNote] = useState(event?.note || "");
  const initialMode: Mode = !event || !event.restrict_custom ? "default" : event.restrict_before_minutes === null && event.restrict_after_minutes === null ? "none" : "custom";
  const [mode, setMode] = useState<Mode>(initialMode);
  const [before, setBefore] = useState(String(event?.restrict_before_minutes ?? 15));
  const [after, setAfter] = useState(String(event?.restrict_after_minutes ?? 30));
  const [busy, setBusy] = useState(false);
  const needsStock = STOCK_KINDS.has(kind);

  const minutes = (s: string, label: string): number | null | undefined => {
    if (!s.trim()) return null;
    const n = Number(s);
    if (!Number.isInteger(n) || n < 0 || n > 2625) {
      toast(`Minutes ${label}: type a whole number from 0 to 2625 (a week of sessions), or leave it empty for none.`, "error");
      return undefined;
    }
    return n;
  };

  const save = async () => {
    let window: Pick<EventInput, "restrict_before_minutes" | "restrict_after_minutes"> | null = null;
    if (mode === "custom") {
      const b = minutes(before, "before");
      const a = minutes(after, "after");
      if (b === undefined || a === undefined) return;
      if (b === null && a === null) return toast("Type the minutes before or after, or choose “Never” to make it information only.", "error");
      window = { restrict_before_minutes: b, restrict_after_minutes: a };
    } else if (mode === "none") window = { restrict_before_minutes: null, restrict_after_minutes: null };
    if (!system) {
      if (!title.trim()) return toast("Type a title, e.g. “HDFC Bank board meeting on fund raising”.", "error");
      if (!date) return toast("Pick the date of the event.", "error");
      if (needsStock && !inst) return toast(`Pick the stock: a ${KIND_LABEL[kind].toLowerCase()} event belongs to one company.`, "error");
    }
    setBusy(true);
    try {
      if (!event) {
        const body: EventInput = {
          kind, symbol: inst?.symbol || null, date, time: time || null, title: title.trim(), impact, source: source.trim() || null, note: note.trim(), ...(window || {}),
        };
        const r = await api.createEvent(body);
        toast(`Event added. ${r.restriction.text}`, "ok");
      } else {
        const body: EventUpdate = system
          ? {}
          : { kind, symbol: inst?.symbol || null, date, time: time || null, title: title.trim(), impact, source: source.trim() || "user", note: note.trim() };
        if (window) Object.assign(body, window);
        else if (mode === "default" && event.restrict_custom) body.reset_restriction = true;
        if (!Object.keys(body).length) {
          onClose();
          return;
        }
        const r = await api.updateEvent(event.id, body);
        toast(`Saved. ${r.restriction.text}`, "ok");
      }
      onSaved();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-6">
      <CardHeader
        title={event ? (system ? "When this event stops trading" : "Edit event") : "Add an event"}
        icon={<CalendarClock className="size-4" />}
        subtitle={
          system
            ? `${event!.title} · ${day(event!.date)}${event!.time ? ` ${event!.time} IST` : ""}. It comes from ${sourceLabel(event!).text.toLowerCase()}, so only its window can change.`
            : "Your own event: a board meeting, an AGM, a date the automatic sources do not know. Times are IST."
        }
        right={<Button size="sm" variant="ghost" icon={<X className="size-4" />} onClick={onClose} aria-label="Close" />}
      />
      {!system && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Kind">
            <select value={kind} onChange={(e) => setKind(e.target.value as EventKind)} className={inputClass}>
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={needsStock ? "Stock" : "Instrument (empty = the whole market)"}>
            <SymbolPicker value={inst} onPick={setInst} label="Instrument" quick={QUICK} />
          </Field>
          <Field label="Impact" hint="High market-wide events stop every instrument; medium or low ones only index F&O.">
            <select value={impact} onChange={(e) => setImpact(e.target.value as EventImpact)} className={inputClass}>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </Field>
          <Field label="Date">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Time (IST)" hint="Empty = not known, or all day.">
            <div className="flex gap-2">
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} />
              {time && (
                <Button variant="ghost" onClick={() => setTime("")}>
                  Clear
                </Button>
              )}
            </div>
          </Field>
          <Field label="Title" className="md:col-span-2 xl:col-span-1">
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} placeholder="e.g. HDFC Bank board meeting" className={inputClass} />
          </Field>
          <Field label="Source link (optional)">
            <input value={source} onChange={(e) => setSource(e.target.value)} maxLength={500} placeholder="https://www.nseindia.com/…" className={inputClass} />
          </Field>
          <Field label="Note (optional)" className="md:col-span-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Why it matters" className={inputClass} />
          </Field>
        </div>
      )}

      <div className={cx("rounded-lg border border-line p-4", !system && "mt-4")}>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <span className="text-[13px] font-medium text-ink">Stops new trades</span>
          <Segmented
            value={mode}
            onChange={setMode}
            size="sm"
            label="When it stops new trades"
            options={[
              { value: "default", label: "Default for the kind" },
              { value: "custom", label: "Custom window" },
              { value: "none", label: "Never (information only)" },
            ]}
          />
        </div>
        {mode === "custom" ? (
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Minutes before">
              <input inputMode="numeric" value={before} onChange={(e) => setBefore(e.target.value)} className={cx(inputClass.replace("w-full ", ""), "w-28")} aria-label="Minutes before" />
            </Field>
            <Field label="Minutes after">
              <input inputMode="numeric" value={after} onChange={(e) => setAfter(e.target.value)} className={cx(inputClass.replace("w-full ", ""), "w-28")} aria-label="Minutes after" />
            </Field>
            <p className="max-w-xl flex-1 basis-64 text-xs text-ink-3">
              Market minutes: only minutes while NSE is open (09:15–15:30) count, so 30 after an event that comes after the close means the next session’s first 30
              minutes. An event with no time spans its whole session.
            </p>
          </div>
        ) : mode === "default" ? (
          <p className="text-xs text-ink-2">
            Results: the whole day, plus the next session’s first 30 minutes (results after the close or at an unknown time). Split or bonus: the ex-date. RBI policy: 15
            minutes before to 45 after. Budget: 15 before to 120 after. CPI and GDP (16:00): the next open’s first 15 minutes. Dividends, board meetings and expiries:
            information only.
          </p>
        ) : (
          <p className="text-xs text-ink-2">It shows in the calendar but never stops a trade.</p>
        )}
        {event && <p className="mt-3 text-[13px] text-ink">Now: {event.restriction.text}</p>}
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" icon={<Save className="size-4" />} busy={busy} onClick={save}>
          {event ? "Save" : "Add event"}
        </Button>
      </div>
    </Card>
  );
}
