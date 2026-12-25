import {
  Activity,
  Bell,
  Bot,
  CalendarDays,
  CandlestickChart,
  DatabaseZap,
  FlaskConical,
  GraduationCap,
  History,
  Layers,
  Layers3,
  LayoutDashboard,
  ListChecks,
  Menu,
  Microscope,
  Moon,
  Radar,
  Server,
  ShieldCheck,
  Sun,
  Target,
  TriangleAlert,
  Users,
  Wallet,
  Workflow,
  Brain,
  X,
  Trophy,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { api } from "../lib/api";
import { ALERTS_CHANGED, useApi, useEvery, useInterval, useTheme } from "../lib/hooks";
import type { Health } from "../lib/types";
import { useFeedback } from "./feedback";
import { SymbolSearch } from "./SymbolSearch";
import { cx } from "./ui";

const NAV: { to: string; label: string; icon: ReactNode; end?: boolean }[] = [
  { to: "/", label: "Overview", icon: <LayoutDashboard className="size-4" />, end: true },
  { to: "/markets", label: "Markets", icon: <CandlestickChart className="size-4" /> },
  { to: "/options", label: "Option chain", icon: <Layers className="size-4" /> },
  { to: "/scan", label: "Watchlist scan", icon: <Radar className="size-4" /> },
  { to: "/assistant", label: "AI assistant", icon: <Bot className="size-4" /> },
  { to: "/predictions", label: "Predictions", icon: <Target className="size-4" /> },
  { to: "/validation", label: "Model validation", icon: <FlaskConical className="size-4" /> },
  { to: "/portfolio", label: "Paper portfolio", icon: <Wallet className="size-4" /> },
  { to: "/autotrader", label: "Auto trader", icon: <Zap className="size-4" /> },
  { to: "/trades", label: "Trade history", icon: <History className="size-4" /> },
  { to: "/intelligence", label: "Market intelligence", icon: <Brain className="size-4" /> },
  { to: "/strategies", label: "Strategies", icon: <Workflow className="size-4" /> },
  { to: "/nifty-options", label: "NIFTY options 5-layer", icon: <Layers3 className="size-4" /> },
  { to: "/trial", label: "Strategy trial", icon: <Trophy className="size-4" /> },
  { to: "/options-trial", label: "NIFTY options trial", icon: <Activity className="size-4" /> },
  { to: "/trade-intelligence", label: "Trade intelligence", icon: <DatabaseZap className="size-4" /> },
  { to: "/learning", label: "Learning", icon: <GraduationCap className="size-4" /> },
  { to: "/research", label: "Strategy research", icon: <Microscope className="size-4" /> },
  { to: "/control", label: "Control room", icon: <ShieldCheck className="size-4" /> },
  { to: "/events", label: "Events", icon: <CalendarDays className="size-4" /> },
  { to: "/alerts", label: "Alerts", icon: <Bell className="size-4" /> },
  { to: "/agents", label: "Agents", icon: <Users className="size-4" /> },
  { to: "/system", label: "System", icon: <Server className="size-4" /> },
];

export function Layout() {
  const [theme, toggle] = useTheme();
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  const health = useApi(api.health, []);
  useInterval(health.reload, 60_000, true);
  const models = useApi(api.models, []);
  useInterval(models.reload, 60_000, true);
  const ready = models.data ? models.data.models.filter((m) => m.status === "ready").length : 0;

  return (
    <div className="flex min-h-screen">
      {menu && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setMenu(false)} />}
      <aside
        className={cx(
          "fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col border-r border-line bg-surface transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          menu ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-14 items-center gap-2.5 border-b border-line px-4">
          <span className="flex size-8 items-center justify-center rounded-lg bg-[#1b64be] text-white">
            <Activity className="size-4.5" aria-hidden />
          </span>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold text-ink">Market Intelligence</div>
            <div className="truncate text-[11px] text-ink-3">Agentic AI · India</div>
          </div>
          <button className="ml-auto text-ink-2 lg:hidden" aria-label="Close menu" onClick={() => setMenu(false)}>
            <X className="size-5" />
          </button>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-3" aria-label="Main">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              onClick={() => setMenu(false)}
              className={({ isActive }) =>
                cx(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive || (n.to === "/markets" && loc.pathname.startsWith("/instrument")) ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
                )
              }
            >
              {n.icon}
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-3 border-t border-line p-4">
          <StatusList health={health.data} error={health.error} ready={ready} />
          <div className="flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-xs text-ink-2">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-up" aria-hidden />
            <span>Paper trading only. Research, not investment advice.</span>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur lg:px-8">
          <button className="text-ink-2 lg:hidden" aria-label="Open menu" onClick={() => setMenu(true)}>
            <Menu className="size-5" />
          </button>
          <SymbolSearch />
          <div className="ml-auto flex items-center gap-1">
            <NavLink to="/validation" className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-ink-2 hover:bg-surface-2 md:flex">
              <ListChecks className="size-3.5" aria-hidden />
              How reliable are the models?
            </NavLink>
            <AlertBell />
            <button
              onClick={toggle}
              className="flex size-9 items-center justify-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink"
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
            >
              {theme === "dark" ? <Sun className="size-4.5" /> : <Moon className="size-4.5" />}
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 lg:px-8">
          {health.data?.database_warning && (
            <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-xl border border-transparent bg-down-soft px-4 py-3 text-sm text-down">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{health.data.database_warning}</span>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}

/** The bell in the header: unread notifications, and a toast when a new one arrives while the app is open. */
function AlertBell() {
  const { toast } = useFeedback();
  const loc = useLocation();
  const [unread, setUnread] = useState(0);
  const since = useRef<string | null>(null);
  const check = async () => {
    try {
      const first = since.current === null;
      const r = await api.alertEvents(first ? { limit: 1 } : { limit: 5, after: since.current! });
      setUnread(r.unread);
      const newest = r.events[0]?.created_at;
      if (first) {
        since.current = newest || new Date().toISOString();
        return;
      }
      if (newest) since.current = newest;
      // Toast what arrived (oldest first), but not on the Alerts page, which lists them itself.
      if (!loc.pathname.startsWith("/alerts")) for (const e of r.events.slice(0, 3).reverse()) toast(e.title, e.kind === "price" ? "ok" : "info");
    } catch {
      /* the backend being down shows in the status list; the bell just keeps its last count */
    }
  };
  const checkRef = useRef(check);
  checkRef.current = check;
  useEffect(() => {
    void checkRef.current();
  }, [loc.pathname]);
  useEffect(() => {
    const on = () => void checkRef.current();
    window.addEventListener(ALERTS_CHANGED, on);
    return () => window.removeEventListener(ALERTS_CHANGED, on);
  }, []);
  useEvery(() => void checkRef.current(), 20_000);
  return (
    <NavLink
      to="/alerts"
      className="relative flex size-9 items-center justify-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink"
      aria-label={unread ? `Alerts: ${unread} unread` : "Alerts"}
      title={unread ? `${unread} unread notification${unread === 1 ? "" : "s"}` : "Alerts"}
    >
      <Bell className="size-4.5" aria-hidden />
      {unread > 0 && (
        <span className="num absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--status-critical)] px-1 text-[10px] font-semibold leading-none text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </NavLink>
  );
}

function StatusList({ health, error, ready }: { health?: Health; error: string | null; ready: number }) {
  const items: { label: string; ok: boolean | null; text?: string; failText?: string; title: string }[] = error
    ? [{ label: "Backend", ok: false, title: error }]
    : [
        { label: "Backend", ok: health ? health.ok : null, title: health ? `Version ${health.version}, database ${health.database}` : "Checking…" },
        {
          label: "Finance models",
          ok: health ? Boolean(health.ml_server?.reachable) : null,
          text: health?.ml_server?.reachable && ready ? `${ready} ready` : undefined,
          title: health?.ml_server?.reachable ? "The ML server answers" : `The ML server is not reachable${health?.ml_server?.error ? ` (${String(health.ml_server.error)})` : ""}`,
        },
        {
          label: "Market data",
          ok: health?.market_data ? health.market_data.ok !== false : null,
          text: health?.market_data?.provider === "upstox" ? "Upstox" : "Yahoo",
          failText: "Yahoo (Upstox failing)",
          title: health?.market_data?.error || health?.market_data?.covers || "Where prices come from",
        },
      ];
  const llm = health?.llm?.model ? String(health.llm.model) : null;
  return (
    <ul className="space-y-1.5 text-xs" aria-label="Service status">
      {items.map((i) => (
        <li key={i.label} className="flex items-center justify-between gap-2" title={i.title}>
          <span className="text-ink-2">{i.label}</span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className={cx("size-2 rounded-full", i.ok === null ? "pulse bg-ink-3" : i.ok ? "bg-[var(--status-good)]" : "bg-[var(--status-critical)]")} aria-hidden />
            <span className={i.ok === false ? "text-down" : "text-ink-2"}>{i.ok === null ? "Checking" : i.ok ? i.text || "Online" : i.failText || "Offline"}</span>
          </span>
        </li>
      ))}
      {llm && (
        <li className="flex items-center justify-between gap-2" title={`The agents think with ${llm} (${String(health?.llm?.provider)})`}>
          <span className="text-ink-2">AI model</span>
          <span className="truncate font-medium text-ink-2">{llm}</span>
        </li>
      )}
    </ul>
  );
}
