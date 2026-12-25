import { Activity, Bell, BellRing, CheckCheck, CheckCircle2, ChevronDown, FileText, Mail, MessageCircle, Play, Plus, Send, Trash2, XCircle } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useFeedback } from "../components/feedback";
import { Markdown } from "../components/Markdown";
import { SymbolPicker } from "../components/SymbolPicker";
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, Loading, PageHeader, Segmented, Switch, cx, inputClass } from "../components/ui";
import { api, friendlyError } from "../lib/api";
import { ago, dateTime, price, signedPct } from "../lib/format";
import { ALERTS_CHANGED, useApi, useEvery } from "../lib/hooks";
import { liveStore, useLive } from "../lib/live";
import type { AlertEvent, AlertRule, Channel, ChannelInfo, ReportSchedule, SearchMatch } from "../lib/types";

const CHANNELS: { id: Channel; label: string; icon: ReactNode }[] = [
  { id: "telegram", label: "Telegram", icon: <Send className="size-3.5" aria-hidden /> },
  { id: "email", label: "Email", icon: <Mail className="size-3.5" aria-hidden /> },
  { id: "whatsapp", label: "WhatsApp", icon: <MessageCircle className="size-3.5" aria-hidden /> },
];

const QUICK: SearchMatch[] = [
  { symbol: "^NSEI", name: "Nifty 50", kind: "index" },
  { symbol: "^NSEBANK", name: "Nifty Bank", kind: "index" },
  { symbol: "^BSESN", name: "Sensex", kind: "index" },
  { symbol: "^INDIAVIX", name: "India VIX", kind: "index" },
  { symbol: "GOLD.MCX", name: "Gold futures (MCX)", kind: "commodity" },
  { symbol: "USDINR.CDS", name: "US dollar futures (NSE)", kind: "currency" },
  { symbol: "RELIANCE.NS", name: "Reliance Industries", kind: "stock" },
];

const currencyOf = (symbol: string) => (symbol.startsWith("^") ? "" : "INR");

export default function Alerts() {
  const rules = useApi(api.alertRules, []);
  const channels = useApi(api.alertChannels, []);
  useEvery(rules.refresh, 30_000);
  const ready = (c: Channel) => Boolean(channels.data?.channels[c]?.ready);

  return (
    <div>
      <PageHeader
        title="Alerts"
        subtitle="“Tell me when Nifty crosses 26,000.” Checked on every live trade. Every alert shows here; it is also sent to Telegram, email or WhatsApp once you set those up."
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-6">
          <NewAlert ready={ready} onCreated={rules.reload} />
          <RulesCard rules={rules.data?.rules} error={rules.error} loading={rules.loading} onChanged={rules.refresh} onRetry={rules.reload} ready={ready} />
          <ReportsCard ready={ready} />
        </div>
        <div className="min-w-0 space-y-6">
          <EventsCard />
          <ChannelsCard channels={channels.data?.channels} error={channels.error} onRetry={channels.reload} />
        </div>
      </div>
    </div>
  );
}

// --- a new alert ----------------------------------------------------------------------------------------------------------

function ChannelChips({ value, onChange, ready }: { value: Channel[]; onChange: (v: Channel[]) => void; ready: (c: Channel) => boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2.5 text-[13px] text-ink-2" title="Every alert shows in the dashboard">
        <Bell className="size-3.5" aria-hidden /> Dashboard
      </span>
      {CHANNELS.map((c) => {
        const on = value.includes(c.id);
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== c.id) : [...value, c.id])}
            title={ready(c.id) ? undefined : `${c.label} is not set up yet: see “Where alerts go”`}
            className={cx(
              "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium transition-colors",
              on ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:bg-surface-2",
            )}
          >
            {c.icon}
            {c.label}
            {!ready(c.id) && <span className="text-[11px] font-normal text-ink-3">(not set up)</span>}
          </button>
        );
      })}
    </div>
  );
}

function NewAlert({ ready, onCreated }: { ready: (c: Channel) => boolean; onCreated: () => void }) {
  const { toast } = useFeedback();
  const [inst, setInst] = useState<SearchMatch | null>(null);
  const [metric, setMetric] = useState<"price" | "change_pct">("price");
  const [direction, setDirection] = useState<"above" | "below" | "cross">("above");
  const [level, setLevel] = useState("");
  const [channels, setChannels] = useState<Channel[]>([]);
  const [repeat, setRepeat] = useState<"once" | "every">("once");
  const [cooldown, setCooldown] = useState("30");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const live = useLive(inst ? [inst.symbol] : []);
  const quote = useApi(() => (inst ? api.quotes([inst.symbol], 0).then((r) => r.quotes[0]) : Promise.resolve(undefined)), [inst?.symbol]);
  const tick = inst ? liveStore.tick(inst.symbol) : undefined;
  const nowPrice = tick?.price ?? (quote.data && !quote.data.error ? quote.data.close : undefined);
  const nowChange = tick?.change_pct ?? quote.data?.change_pct;
  const cur = inst ? currencyOf(inst.symbol) : "INR";

  const pickInst = (m: SearchMatch | null) => {
    setInst(m);
    setLevel("");
  };

  const create = async () => {
    if (!inst) return toast("Pick an instrument first.", "error");
    const lv = Number(level.replace(/,/g, ""));
    if (!level.trim() || !Number.isFinite(lv)) return toast(metric === "price" ? "Type the price level, e.g. 26000." : "Type the change in percent, e.g. -1.5.", "error");
    setBusy(true);
    try {
      const r = await api.createAlert({
        symbol: inst.symbol, metric, direction, level: lv, channels, repeat, cooldown_minutes: Math.max(1, Number(cooldown) || 30), note: note.trim(),
      });
      toast(`Alert set: ${r.text}.`, "ok");
      if (r.warning) toast(r.warning, "info");
      if (r.channel_warning) toast(r.channel_warning, "info");
      setLevel("");
      setNote("");
      onCreated();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title="New alert" icon={<Plus className="size-4" />} subtitle="It goes off when the price (or today’s change) crosses your level between two trades." />
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Instrument">
          <SymbolPicker value={inst} onPick={pickInst} label="Instrument" quick={QUICK} />
        </Field>
        <Field label="Watch">
          <Segmented
            value={metric}
            onChange={(v) => {
              setMetric(v);
              setLevel("");
            }}
            options={[
              { value: "price", label: "Price" },
              { value: "change_pct", label: "Today’s change %" },
            ]}
            label="What to watch"
          />
        </Field>
        <Field label="When it">
          <select value={direction} onChange={(e) => setDirection(e.target.value as typeof direction)} className={inputClass} aria-label="Direction">
            <option value="above">crosses above</option>
            <option value="below">crosses below</option>
            <option value="cross">crosses either way</option>
          </select>
        </Field>
        <Field
          label={metric === "price" ? `Level${cur ? " (₹)" : " (points)"}` : "Level (% today, e.g. -1.5)"}
          hint={
            inst &&
            (metric === "price"
              ? nowPrice !== undefined && `Now ${price(nowPrice, cur)}${live ? " · live" : ""}`
              : nowChange !== undefined && `Today ${signedPct(nowChange)}${live ? " · live" : ""}`)
          }
        >
          <div className="flex gap-2">
            <input inputMode="decimal" value={level} onChange={(e) => setLevel(e.target.value)} placeholder={metric === "price" ? "26000" : "-1.5"} className={inputClass} aria-label="Level" />
            {metric === "price" && nowPrice !== undefined && (
              <Button size="md" variant="ghost" onClick={() => setLevel(String(Math.round(nowPrice)))} title="Start from the current price">
                Use now
              </Button>
            )}
          </div>
        </Field>
        <Field label="Also send to" className="md:col-span-2">
          <ChannelChips value={channels} onChange={setChannels} ready={ready} />
        </Field>
        <Field label="Repeat">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              value={repeat}
              onChange={setRepeat}
              options={[
                { value: "once", label: "Once" },
                { value: "every", label: "Every crossing" },
              ]}
              label="Repeat"
            />
            {repeat === "every" && (
              <label className="inline-flex items-center gap-1.5 text-xs text-ink-2">
                at most every
                <input value={cooldown} onChange={(e) => setCooldown(e.target.value)} inputMode="numeric" className={cx(inputClass, "h-8 w-16")} aria-label="Minutes between alerts" />
                min
              </label>
            )}
          </div>
        </Field>
        <Field label="Note (optional)">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. book half profit" className={inputClass} />
        </Field>
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="primary" icon={<BellRing className="size-4" />} busy={busy} onClick={create}>
          Set alert
        </Button>
      </div>
    </Card>
  );
}

// --- the rules ------------------------------------------------------------------------------------------------------------

function RulesCard({
  rules,
  error,
  loading,
  onChanged,
  onRetry,
  ready,
}: {
  rules?: AlertRule[];
  error: string | null;
  loading: boolean;
  onChanged: () => void;
  onRetry: () => void;
  ready: (c: Channel) => boolean;
}) {
  const { toast, confirm } = useFeedback();
  const symbols = useMemo(() => (rules || []).filter((r) => r.enabled).map((r) => r.symbol), [rules]);
  const live = useLive(symbols);
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (id: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(id);
    try {
      const r = (await fn()) as AlertRule | undefined;
      if (done) toast(done, "ok");
      if (r?.warning) toast(r.warning, "info");
      onChanged();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (r: AlertRule) => {
    if (!(await confirm({ title: "Delete this alert?", body: r.text, confirmLabel: "Delete", danger: true }))) return;
    act(r.id, () => api.deleteAlert(r.id), "Alert deleted.");
  };

  return (
    <Card pad={false}>
      <div className="px-5 pt-5">
        <CardHeader title="Your alerts" subtitle={live ? "Values move with every trade." : "Values refresh every 30 s."} />
      </div>
      {error && <ErrorNote message={error} onRetry={onRetry} className="mx-5 mb-4" />}
      {loading && !rules ? (
        <Loading />
      ) : !rules?.length ? (
        <div className="px-5 pb-5">
          <Empty title="No alerts yet" icon={<Bell className="size-5" />}>
            Set one above, e.g. Nifty 50 crosses above 26,000, or a stock down 2% today.
          </Empty>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-y border-line bg-surface-2 text-xs text-ink-2">
              <tr>
                <th className="px-5 py-2 font-medium">Alert</th>
                <th className="px-3 py-2 text-right font-medium">Now</th>
                <th className="px-3 py-2 text-right font-medium">Distance</th>
                <th className="px-3 py-2 font-medium">Sent to</th>
                <th className="px-3 py-2 font-medium">Went off</th>
                <th className="px-3 py-2 font-medium">On</th>
                <th className="px-5 py-2" />
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => {
                const t = liveStore.tick(r.symbol);
                const cur = currencyOf(r.symbol);
                const now = r.metric === "price" ? t?.price ?? r.now?.price : t?.change_pct ?? r.now?.value ?? undefined;
                const dist =
                  now === undefined || now === null
                    ? null
                    : r.metric === "price"
                      ? `${signedPct(100 * (r.level / now - 1))}`
                      : `${(r.level - now > 0 ? "+" : "−") + Math.abs(r.level - now).toFixed(2)} pts`;
                return (
                  <tr key={r.id} className={cx("border-b border-line last:border-0", !r.enabled && "text-ink-3")}>
                    <td className="px-5 py-2.5">
                      <Link to={`/instrument/${encodeURIComponent(r.symbol)}`} className="font-medium hover:text-accent">
                        {r.text}
                      </Link>
                      <div className="text-xs text-ink-3">
                        {r.repeat === "once" ? "Once" : `Every crossing, at most every ${r.cooldown_minutes} min`}
                        {r.note && ` · ${r.note}`}
                      </div>
                    </td>
                    <td className="num px-3 py-2.5 text-right">{now === undefined || now === null ? "—" : r.metric === "price" ? price(now, cur) : signedPct(now)}</td>
                    <td className="num px-3 py-2.5 text-right text-ink-2" title="How far the level is from now">
                      {dist || "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        <Badge>Dashboard</Badge>
                        {r.channels.map((c) => (
                          <Badge key={c} tone={ready(c) ? "accent" : "warn"} title={ready(c) ? undefined : "Not set up yet"}>
                            {CHANNELS.find((x) => x.id === c)?.label}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-ink-2">{r.fire_count ? `${r.fire_count}× · ${ago(r.last_fired_at)}` : "Not yet"}</td>
                    <td className="px-3 py-2.5">
                      <Switch
                        on={r.enabled}
                        disabled={busy === r.id}
                        label={r.enabled ? "Switch this alert off" : "Switch this alert on"}
                        onChange={(v) => act(r.id, () => api.updateAlert(r.id, { enabled: v }), v ? "Alert on: it counts crossings from now." : "Alert off.")}
                      />
                    </td>
                    <td className="px-5 py-2.5 text-right">
                      <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => remove(r)} disabled={busy === r.id} aria-label={`Delete ${r.text}`} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// --- notifications --------------------------------------------------------------------------------------------------------

function Delivery({ channel, status }: { channel: string; status: string }) {
  if (channel === "app") return null;
  const label = CHANNELS.find((c) => c.id === channel)?.label || channel;
  if (status === "sent")
    return (
      <Badge tone="up">
        <CheckCircle2 className="size-3" aria-hidden /> {label}
      </Badge>
    );
  if (status === "not set up") return <Badge title={`${label} is not set up: the alert was shown here only`}>{label}: not set up</Badge>;
  return (
    <Badge tone="down" title={status}>
      <XCircle className="size-3" aria-hidden /> {label} failed
    </Badge>
  );
}

function EventItem({ e }: { e: AlertEvent }) {
  const [open, setOpen] = useState(false);
  const Icon = e.kind === "report" ? FileText : e.kind === "test" ? Send : e.kind === "trading" ? Activity : BellRing;
  const long = e.kind === "report" || e.body.length > 160;
  return (
    <li className={cx("px-5 py-3", !e.read && "bg-accent-soft")}>
      <div className="flex items-start gap-2.5">
        <Icon className={cx("mt-0.5 size-4 shrink-0", e.kind === "price" ? "text-accent" : e.kind === "trading" ? "text-warn" : "text-ink-2")} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm font-medium">{e.title}</span>
            <span className="shrink-0 text-xs text-ink-3" title={dateTime(e.created_at)}>
              {ago(e.created_at)}
            </span>
          </div>
          {!long && <p className="mt-0.5 whitespace-pre-line text-[13px] text-ink-2">{e.body}</p>}
          {long && (
            <button className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-accent" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              {open ? "Hide" : e.kind === "report" ? "Read the report" : "Show all"}
              <ChevronDown className={cx("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
            </button>
          )}
          {long && open && (
            <div className="mt-2 rounded-lg border border-line bg-surface p-3">
              {e.kind === "report" ? <Markdown text={e.body} /> : <p className="whitespace-pre-line text-[13px]">{e.body}</p>}
            </div>
          )}
          {Object.keys(e.deliveries).some((c) => c !== "app") && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {Object.entries(e.deliveries).map(([c, s]) => (
                <Delivery key={c} channel={c} status={s} />
              ))}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

function EventsCard() {
  const { toast, confirm } = useFeedback();
  const ev = useApi(() => api.alertEvents({ limit: 50 }), []);
  useEvery(ev.refresh, 15_000);
  const markAll = async () => {
    try {
      await api.markAlertsRead();
      window.dispatchEvent(new Event(ALERTS_CHANGED));
      ev.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    }
  };
  const clear = async () => {
    if (!(await confirm({ title: "Clear every notification?", body: "Your alerts stay; only the list of past notifications is emptied.", confirmLabel: "Clear", danger: true }))) return;
    try {
      await api.clearAlertEvents();
      window.dispatchEvent(new Event(ALERTS_CHANGED));
      ev.reload();
    } catch (e) {
      toast(friendlyError(e), "error");
    }
  };
  return (
    <Card pad={false}>
      <div className="px-5 pt-5">
        <CardHeader
          title="Notifications"
          subtitle={ev.data ? (ev.data.unread ? `${ev.data.unread} unread` : "All read") : undefined}
          right={
            ev.data?.events.length ? (
              <>
                <Button size="sm" variant="ghost" icon={<CheckCheck className="size-3.5" />} onClick={markAll} disabled={!ev.data.unread}>
                  Mark read
                </Button>
                <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={clear} aria-label="Clear notifications" />
              </>
            ) : undefined
          }
        />
      </div>
      {ev.error && <ErrorNote message={ev.error} onRetry={ev.reload} className="mx-5 mb-4" />}
      {ev.loading && !ev.data ? (
        <Loading />
      ) : !ev.data?.events.length ? (
        <p className="px-5 pb-5 text-sm text-ink-2">Nothing yet. Alerts that go off, and scheduled reports you send here, show up in this list.</p>
      ) : (
        <ul className="max-h-[560px] divide-y divide-line overflow-y-auto border-t border-line">
          {ev.data.events.map((e) => (
            <EventItem key={e.id} e={e} />
          ))}
        </ul>
      )}
    </Card>
  );
}

// --- channels ---------------------------------------------------------------------------------------------------------------

const HOW: Record<Channel, ReactNode> = {
  telegram: (
    <>
      Create a bot with <b>@BotFather</b> (/newbot) and copy its token. Send <b>/start</b> to your bot, then find your chat id at
      api.telegram.org/bot&lt;token&gt;/getUpdates.
    </>
  ),
  email: (
    <>
      Any SMTP mailbox. For Gmail: smtp.gmail.com, port 587, and an <b>App Password</b> (Google account → Security), not your normal password.
    </>
  ),
  whatsapp: (
    <>
      Through Twilio: Account SID and Auth Token from console.twilio.com, and Twilio’s WhatsApp number (in the sandbox, first send its join code from your phone).
    </>
  ),
};

function ChannelsCard({ channels, error, onRetry }: { channels?: Record<string, ChannelInfo>; error: string | null; onRetry: () => void }) {
  const { toast } = useFeedback();
  const [busy, setBusy] = useState<Channel | null>(null);
  const test = async (c: Channel) => {
    setBusy(c);
    try {
      await api.testChannel(c);
      toast(`Test sent to ${CHANNELS.find((x) => x.id === c)?.label}. Check that it arrived.`, "ok");
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card>
      <CardHeader title="Where alerts go" subtitle="Keys are set only in Backend/.env (never here), then restart the backend: docker compose up -d." />
      {error && <ErrorNote message={error} onRetry={onRetry} className="mb-3" />}
      <ul className="space-y-3">
        <li className="flex items-center gap-2.5 text-sm">
          <Bell className="size-4 text-ink-2" aria-hidden />
          <span className="font-medium">Dashboard</span>
          <Badge tone="up" className="ml-auto">
            Always on
          </Badge>
        </li>
        {CHANNELS.map((c) => {
          const info = channels?.[c.id];
          return (
            <li key={c.id} className="rounded-lg border border-line p-3">
              <div className="flex items-center gap-2.5 text-sm">
                <span className="text-ink-2">{c.icon}</span>
                <span className="font-medium">{c.label}</span>
                {info?.ready ? (
                  <Badge tone="up" className="ml-auto">
                    Set up
                  </Badge>
                ) : (
                  <Badge className="ml-auto">{info ? "Not set up" : "…"}</Badge>
                )}
              </div>
              {info?.ready ? (
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-ink-2">
                  <span>Sends to {info.to}</span>
                  <Button size="sm" icon={<Send className="size-3.5" />} busy={busy === c.id} onClick={() => test(c.id)}>
                    Send a test
                  </Button>
                </div>
              ) : (
                info && (
                  <div className="mt-2 space-y-1.5 text-xs text-ink-2">
                    <p>{HOW[c.id]}</p>
                    <p>
                      Add to Backend/.env: <span className="font-mono text-[11px] text-ink">{(info.missing || []).join(", ")}</span>
                    </p>
                  </div>
                )
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// --- scheduled reports ---------------------------------------------------------------------------------------------------------

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "45 8 * * 1-5" -> "Weekdays 08:45"; other patterns as they are. */
export function cronText(cron: string, tz = "Asia/Kolkata"): string {
  const p = cron.trim().split(/\s+/);
  if (p.length !== 5 || !/^\d+$/.test(p[0]) || !/^\d+$/.test(p[1]) || p[2] !== "*" || p[3] !== "*") return cron;
  const hm = `${p[1].padStart(2, "0")}:${p[0].padStart(2, "0")}${tz === "Asia/Kolkata" ? " IST" : ` (${tz})`}`;
  if (p[4] === "*") return `Every day ${hm}`;
  if (p[4] === "1-5") return `Weekdays ${hm}`;
  const days = p[4].split(",").map((d) => WEEKDAYS[Number(d) % 7]);
  return days.every(Boolean) ? `${days.join(", ")} ${hm}` : `${cron}`;
}

function ReportsCard({ ready }: { ready: (c: Channel) => boolean }) {
  const { toast, confirm } = useFeedback();
  const reps = useApi(api.reports, []);
  const [busy, setBusy] = useState<string | null>(null);

  const save = async (r: ReportSchedule, body: { notify?: Channel[]; enabled?: boolean }, done: string) => {
    setBusy(r.id);
    try {
      await api.setReportNotify(r.id, body);
      toast(done, "ok");
      reps.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (r: ReportSchedule, on: boolean) => {
    if (on) {
      const ok = await confirm({
        title: `Turn on “${r.label}”?`,
        body: `The ${r.agent_name} runs it ${cronText(r.cron, r.timezone).toLowerCase()}: one AI run each time (it uses your Claude credits). Its answer shows in Notifications${r.notify?.length ? " and is sent to " + r.notify.join(", ") : ""}.`,
        confirmLabel: "Turn on",
      });
      if (!ok) return;
    }
    save(r, { enabled: on, notify: r.notify ?? [] }, on ? `“${r.label}” is on.` : `“${r.label}” is off.`);
  };

  const runNow = async (r: ReportSchedule) => {
    const ok = await confirm({ title: `Run “${r.label}” now?`, body: "The agent runs it once now (one AI run, about a minute). Its answer goes where this report is sent.", confirmLabel: "Run now" });
    if (!ok) return;
    setBusy(r.id);
    try {
      if (r.notify === null) await api.setReportNotify(r.id, { notify: [] });
      await api.runSchedule(r.id);
      toast("Report ready: see Notifications.", "ok");
      reps.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card pad={false}>
      <div className="px-5 pt-5">
        <CardHeader title="Scheduled reports" icon={<FileText className="size-4" />} subtitle="An agent’s regular report, e.g. the daily pre-market report, delivered to you." />
      </div>
      {reps.error && <ErrorNote message={reps.error} onRetry={reps.reload} className="mx-5 mb-4" />}
      {reps.loading && !reps.data ? (
        <Loading />
      ) : !reps.data?.reports.length ? (
        <p className="px-5 pb-5 text-sm text-ink-2">
          No agent has a schedule. Add one on an agent’s page (<Link to="/agents" className="text-accent">Agents</Link>).
        </p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {reps.data.reports.map((r) => (
            <li key={r.id} className="px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium">{r.label}</div>
                  <div className="text-xs text-ink-2">
                    {r.agent_name} · {cronText(r.cron, r.timezone)}
                    {r.last_run_at && ` · last run ${ago(r.last_run_at)} (${r.last_status})`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="ghost" icon={<Play className="size-3.5" />} busy={busy === r.id} onClick={() => runNow(r)}>
                    Run now
                  </Button>
                  <Switch on={r.enabled} disabled={busy === r.id} label={r.enabled ? `Turn ${r.label} off` : `Turn ${r.label} on`} onChange={(v) => toggle(r, v)} />
                </div>
              </div>
              <div className="mt-3">
                <ChannelChips
                  value={r.notify || []}
                  ready={ready}
                  onChange={(v) => save(r, { notify: v }, v.length ? `“${r.label}” goes to ${v.join(", ")} too.` : `“${r.label}” shows in the dashboard only.`)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
