// The public landing page: what everyone sees first, before signing in (App.tsx). An agentic AI trading intelligence
// platform's front page: the section flow of the SmartAgentic orchestration landing, in this dashboard's own colours
// (theme tokens, so it follows light / dark like the dashboard). Every number on it comes from the product itself; the
// chart and the agent run in the hero are labelled illustrations, never made-up prices. Laid out for phones first.

import "@fontsource/ibm-plex-sans/300.css";
import "@fontsource/ibm-plex-sans/300-italic.css";
import "@fontsource/ibm-plex-sans/400-italic.css";
import "@fontsource/ibm-plex-sans/700.css";
import {
  Activity,
  ArrowRight,
  Bell,
  Bot,
  Brain,
  CandlestickChart,
  Check,
  CircleHelp,
  DatabaseZap,
  FileText,
  FlaskConical,
  GraduationCap,
  History,
  Layers,
  Layers3,
  Loader2,
  Lock,
  Menu,
  Microscope,
  Moon,
  Newspaper,
  Plus,
  Power,
  Radar,
  Radio,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  Trophy,
  Users,
  Wallet,
  Workflow,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { createElement, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { cx } from "../components/ui";
import { useTheme } from "../lib/hooks";

// ---------------------------------------------------------------------------------------------------------------
// Motion helpers (CSS in index.css: .mi-reveal, .mi-marquee, .mi-flow, .mi-float-*, .mi-glow, .mi-ping-svg; all off for
// reduced motion)

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function Reveal({ children, className, delay = 0, y = 30, style, as = "div" }: { children: ReactNode; className?: string; delay?: number; y?: number; style?: CSSProperties; as?: "div" | "span" }) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return createElement(
    as,
    { ref, className: cx("mi-reveal", shown && "mi-in", className), style: { transitionDelay: `${delay}ms`, ["--mi-reveal-y" as string]: `${y}px`, ...style } },
    children,
  );
}

const SIGN_IN = "/signin";

function SignInButton({ children = "Sign in", big = false }: { children?: ReactNode; big?: boolean }) {
  return (
    <Link
      to={SIGN_IN}
      className={cx(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-accent font-medium text-accent-ink shadow-lg shadow-accent/25 transition hover:opacity-90",
        big ? "px-6 py-3 text-sm" : "px-4 py-2 text-sm",
      )}
    >
      {children}
      {big && <ArrowRight className="size-4" />}
    </Link>
  );
}

/** The dashboard's own mark (components/Layout.tsx). */
function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={cx("flex shrink-0 items-center justify-center rounded-lg bg-[#1b64be] text-white", small ? "size-6" : "size-8")}>
      <Activity className={small ? "size-3.5" : "size-4.5"} aria-hidden />
    </span>
  );
}

function LiveDot() {
  return (
    <span className="relative flex size-2 shrink-0">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-up opacity-60 motion-reduce:animate-none" />
      <span className="relative inline-flex size-2 rounded-full bg-up" />
    </span>
  );
}

/** A section's small label above its heading. */
function Eyebrow({ children, icon: Icon = Sparkles, left = false }: { children: ReactNode; icon?: LucideIcon; left?: boolean }) {
  return (
    <div className={cx("mb-4 flex", left ? "justify-start" : "justify-center")}>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-medium uppercase tracking-[0.14em] text-accent shadow-sm">
        <Icon className="size-3.5" aria-hidden />
        {children}
      </span>
    </div>
  );
}

/** A word or phrase of a heading, in the accent gradient. */
function Hl({ children }: { children: ReactNode }) {
  return <span className="bg-gradient-to-r from-accent via-s1 to-s3 bg-clip-text text-transparent">{children}</span>;
}

/** A section's heading: label, title and lead. Split (title left, lead right) on wide screens, centred, or stacked. */
function SectionHead({ eyebrow, icon, title, lead, layout = "split" }: { eyebrow: string; icon?: LucideIcon; title: ReactNode; lead?: ReactNode; layout?: "split" | "center" | "stack" }) {
  const center = layout === "center";
  return (
    <Reveal className={cx(layout === "split" ? "mb-10 grid gap-4 sm:mb-14 lg:grid-cols-[1.2fr_1fr] lg:items-end lg:gap-12" : "mb-10 sm:mb-12", center && "mx-auto max-w-3xl text-center")}>
      <div>
        <Eyebrow icon={icon} left={!center}>
          {eyebrow}
        </Eyebrow>
        <h2 className="text-[1.85rem] font-semibold leading-[1.15] tracking-tight text-ink sm:text-4xl lg:text-[2.6rem]">{title}</h2>
      </div>
      {lead && <p className={cx("text-[15px] leading-relaxed text-ink-2 sm:text-base", center ? "mx-auto mt-4 max-w-2xl" : layout === "stack" ? "mt-4 max-w-xl" : "lg:pb-1.5")}>{lead}</p>}
    </Reveal>
  );
}

/** Counts up to a number the first time it is seen. */
function CountUp({ to }: { to: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(() => (reducedMotion() || typeof IntersectionObserver === "undefined" ? to : 0));
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || typeof IntersectionObserver === "undefined") return;
    let frame = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        const start = performance.now();
        const tick = (t: number) => {
          const p = Math.min(1, (t - start) / 1200);
          setValue(Math.round(to * (1 - Math.pow(1 - p, 3))));
          if (p < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [to]);
  return (
    <span ref={ref} className="num">
      {value}
    </span>
  );
}

const h2bold = "text-[1.9rem] leading-tight font-bold text-ink sm:text-4xl md:text-5xl";
const card = "rounded-2xl border border-line bg-surface";
const section = "scroll-mt-16 px-4 py-16 sm:px-6 sm:py-24";

// ---------------------------------------------------------------------------------------------------------------

const SECTIONS: [string, string][] = [
  ["#platform", "Platform"],
  ["#agents", "AI agents"],
  ["#intelligence", "Intelligence"],
  ["#capabilities", "Capabilities"],
  ["#use-cases", "Use cases"],
  ["#faq", "FAQ"],
];

function Nav() {
  const [theme, toggle] = useTheme();
  const [menu, setMenu] = useState(false);
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-line bg-surface/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <a href="#top" className="flex min-w-0 items-center gap-2.5" onClick={() => setMenu(false)}>
          <Logo />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-semibold text-ink">Market Intelligence</span>
            <span className="hidden text-[11px] text-ink-3 min-[380px]:block">Agentic AI · India</span>
          </span>
        </a>
        <nav className="hidden items-center gap-7 text-sm text-ink-2 lg:flex" aria-label="Sections">
          {SECTIONS.map(([href, label]) => (
            <a key={href} href={href} className="transition hover:text-ink">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={toggle}
            className="grid size-10 place-items-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink"
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            {theme === "dark" ? <Sun className="size-4.5" /> : <Moon className="size-4.5" />}
          </button>
          <SignInButton />
          <button
            type="button"
            onClick={() => setMenu((v) => !v)}
            className="grid size-10 place-items-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink lg:hidden"
            aria-label={menu ? "Close the menu" : "Open the menu"}
            aria-expanded={menu}
          >
            {menu ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {/* the sections, for phones and tablets */}
      {menu && (
        <nav className="mi-line-in border-t border-line bg-surface px-4 py-3 shadow-lg sm:px-6 lg:hidden" aria-label="Sections">
          <div className="mx-auto grid max-w-7xl grid-cols-2 gap-1 sm:grid-cols-3">
            {SECTIONS.map(([href, label]) => (
              <a key={href} href={href} onClick={() => setMenu(false)} className="rounded-lg px-3 py-3 text-sm font-medium text-ink-2 transition hover:bg-surface-2 hover:text-ink">
                {label}
              </a>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}

// --- the hero's illustration: a candlestick chart with an agent's trade on it, and the agent run beside it --------

type Candle = { o: number; h: number; l: number; c: number };

/** A fixed, seeded walk (the same picture every time): a range, then a breakout. Shapes only, no prices. */
function makeCandles(n = 46): Candle[] {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const out: Candle[] = [];
  let p = 100;
  for (let i = 0; i < n; i++) {
    const drift = i < 30 ? (i % 9 < 4 ? 0.35 : -0.35) : 0.9;
    const o = p;
    const c = o + drift + (rnd() - 0.5) * 2.4;
    const h = Math.max(o, c) + rnd() * 1.4;
    const l = Math.min(o, c) - rnd() * 1.4;
    out.push({ o, h, l, c });
    p = c;
  }
  return out;
}

function HeroChart() {
  const candles = useMemo(() => makeCandles(), []);
  const W = 640;
  const H = 260;
  const pad = 14;
  const entryAt = 31;
  const entry = candles[entryAt].c;
  const stop = entry - 3.2;
  // The target sits above the run so far: the trade is still open in the picture.
  const target = Math.max(...candles.slice(entryAt).map((c) => c.h)) + 2.5;
  const lo = Math.min(stop, ...candles.map((c) => c.l)) - 1;
  const hi = target + 2;
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (H - pad * 2);
  const step = (W - pad * 2) / candles.length;
  const x = (i: number) => pad + i * step + step / 2;
  const ma = candles.map((_, i) => {
    const s = candles.slice(Math.max(0, i - 8), i + 1);
    return s.reduce((a, c) => a + c.c, 0) / s.length;
  });
  const last = candles[candles.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full" role="img" aria-label="Illustration: a candlestick chart where an agent buys a breakout, with its stop and target">
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={pad} x2={W - pad} y1={pad + f * (H - pad * 2)} y2={pad + f * (H - pad * 2)} className="stroke-line" strokeWidth="1" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
      ))}
      {/* the trade: entry, target, stop */}
      <rect x={x(entryAt)} width={W - pad - x(entryAt)} y={y(target)} height={y(entry) - y(target)} className="fill-up-soft" />
      <rect x={x(entryAt)} width={W - pad - x(entryAt)} y={y(entry)} height={y(stop) - y(entry)} className="fill-down-soft" />
      {[
        { v: target, cls: "stroke-up" },
        { v: entry, cls: "stroke-accent" },
        { v: stop, cls: "stroke-down" },
      ].map((l) => (
        <line key={l.v} x1={x(entryAt)} x2={W - pad} y1={y(l.v)} y2={y(l.v)} className={l.cls} strokeWidth="1" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
      ))}
      {candles.map((c, i) => {
        const up = c.c >= c.o;
        return (
          <g key={i} className={up ? "stroke-up fill-up" : "stroke-down fill-down"}>
            <line x1={x(i)} x2={x(i)} y1={y(c.h)} y2={y(c.l)} strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <rect x={x(i) - step * 0.32} width={step * 0.64} y={y(Math.max(c.o, c.c))} height={Math.max(1, Math.abs(y(c.o) - y(c.c)))} rx="1" />
          </g>
        );
      })}
      <polyline points={ma.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" className="stroke-accent" strokeWidth="1.8" strokeLinejoin="round" opacity="0.9" vectorEffect="non-scaling-stroke" />
      {/* the agent's signal */}
      <path d={`M${x(entryAt)},${y(candles[entryAt].l) + 8} l6,10 l-12,0 Z`} className="fill-accent" />
      <circle cx={x(candles.length - 1)} cy={y(last.c)} r="4" className="fill-accent" />
      <circle cx={x(candles.length - 1)} cy={y(last.c)} r="4" className="fill-accent mi-ping-svg" />
    </svg>
  );
}

/** The trade levels, as HTML labels over the chart (text in a stretched SVG would be squashed on a phone). */
function ChartLegend() {
  return (
    <div className="pointer-events-none absolute right-3 top-3 flex flex-col items-end gap-1 text-[10px] font-semibold">
      <span className="rounded bg-up-soft px-1.5 py-0.5 text-up">Target</span>
      <span className="rounded bg-accent-soft px-1.5 py-0.5 text-accent">Entry ▲ agent signal</span>
      <span className="rounded bg-down-soft px-1.5 py-0.5 text-down">Stop</span>
    </div>
  );
}

// --- the agent network: the Supervisor in the middle, its specialists around it, one trade moving through them ------

type AgentNode = { id: string; label: string; who: string; icon: LucideIcon; x: number; y: number; says: string };

/** Positions are percent of the graph box (a hexagon around the middle). */
const NODES: AgentNode[] = [
  { id: "data", label: "Market data", who: "Market data agent", icon: CandlestickChart, x: 50, y: 12, says: "Live 15-minute bars for the Nifty 500, from the exchange feed" },
  { id: "tech", label: "Technical", who: "Technical agent", icon: Activity, x: 84, y: 31, says: "Breakout above the range, volume above its average" },
  { id: "news", label: "News & events", who: "News agent", icon: Newspaper, x: 84, y: 69, says: "No results, expiry or RBI event in the no-trade window" },
  { id: "pred", label: "Predictions", who: "Prediction agent", icon: Target, x: 50, y: 88, says: "Its model beat “no change” here, so the forecast counts" },
  { id: "risk", label: "Risk", who: "Risk engine", icon: ShieldCheck, x: 16, y: 69, says: "Size within limits, stop under the range, target set" },
  { id: "trade", label: "Paper trader", who: "Paper trader", icon: Wallet, x: 16, y: 31, says: "Order filled at the live offer, in its own paper book" },
];

const LOG: { who: string; text: string }[] = [
  { who: "Supervisor", text: "Goal: find a set-up in the Nifty 500 and trade it on paper" },
  ...NODES.map((n) => ({ who: n.who, text: n.says })),
  { who: "Supervisor", text: "Trade report written. Every number came from code, not the AI." },
];

function AgentNetwork() {
  const [step, setStep] = useState(() => (reducedMotion() ? LOG.length - 1 : 0));
  useEffect(() => {
    if (reducedMotion()) return;
    const t = window.setInterval(() => setStep((s) => (s + 1) % LOG.length), 1800);
    return () => window.clearInterval(t);
  }, []);
  const active = step >= 1 && step <= NODES.length ? step - 1 : -1;
  const supervisorOn = active < 0;
  const finished = step === LOG.length - 1;
  const shown = LOG.map((l, i) => ({ ...l, i })).slice(Math.max(0, step - 2), step + 1);
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface/90 text-left shadow-2xl shadow-black/10 backdrop-blur">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
            <Workflow className="size-3.5" />
          </span>
          <span className="truncate text-xs font-semibold text-ink">Agent network</span>
        </div>
        <span className="shrink-0 text-[10px] uppercase tracking-wider text-ink-3">Supervisor + 6 specialists</span>
      </div>

      <div className="relative aspect-square sm:aspect-[5/4]">
        <div className="pointer-events-none absolute left-1/2 top-1/2 size-40 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent-soft blur-2xl" />
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polygon points={NODES.map((n) => `${n.x},${n.y}`).join(" ")} fill="none" className="stroke-line" strokeWidth="1" strokeDasharray="2 5" vectorEffect="non-scaling-stroke" />
          {NODES.map((n, i) => (
            <line
              key={n.id}
              x1="50"
              y1="50"
              x2={n.x}
              y2={n.y}
              vectorEffect="non-scaling-stroke"
              strokeWidth={i === active ? 2 : 1}
              strokeDasharray={i === active ? undefined : "3 4"}
              className={cx("transition-colors duration-500", i === active ? "stroke-accent" : "stroke-line")}
            />
          ))}
        </svg>
        {/* data moving out to every agent; the busy one gets the bright, fast stream */}
        {NODES.map((n, i) => (
          <span
            key={n.id}
            className="mi-packet pointer-events-none absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink-3/50"
            style={{ ["--mi-x" as string]: `${n.x}%`, ["--mi-y" as string]: `${n.y}%`, animationDelay: `${i * 0.55}s` }}
          />
        ))}
        {active >= 0 &&
          [0, 0.55].map((d) => (
            <span
              key={`${step}-${d}`}
              className="mi-packet pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_10px_var(--accent)]"
              style={{ ["--mi-x" as string]: `${NODES[active].x}%`, ["--mi-y" as string]: `${NODES[active].y}%`, animationDuration: "1.1s", animationDelay: `${d}s` }}
            />
          ))}

        {/* the Supervisor */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <span className="mi-ring absolute inset-0 rounded-2xl border-2 border-accent/50" />
          <span className="mi-ring absolute inset-0 rounded-2xl border-2 border-accent/50" style={{ animationDelay: "1.2s" }} />
          <div
            className={cx(
              "relative flex flex-col items-center gap-1 rounded-2xl bg-gradient-to-br from-[#1b64be] to-[#0d3b73] px-3 py-2.5 text-white shadow-xl shadow-accent/30 transition-transform duration-500 sm:px-4 sm:py-3",
              supervisorOn && "scale-110",
            )}
          >
            <Brain className="size-5 sm:size-6" />
            <span className="whitespace-nowrap text-[11px] font-semibold sm:text-xs">Supervisor</span>
          </div>
        </div>

        {/* the specialists */}
        {NODES.map((n, i) => {
          const on = i === active;
          const done = finished || (active >= 0 && i < active);
          return (
            <div key={n.id} className="absolute flex w-[84px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5 text-center sm:w-24" style={{ left: `${n.x}%`, top: `${n.y}%` }}>
              <span
                className={cx(
                  "relative grid size-10 place-items-center rounded-xl border bg-surface shadow-sm transition-all duration-500 sm:size-12",
                  on ? "scale-110 border-accent text-accent shadow-lg shadow-accent/25 ring-4 ring-accent-soft" : done ? "border-up/40 text-up" : "border-line text-ink-2",
                )}
              >
                {on ? <Loader2 className="size-4.5 animate-spin motion-reduce:animate-none sm:size-5" /> : <n.icon className="size-4.5 sm:size-5" />}
                {done && !on && (
                  <span className="absolute -right-1.5 -top-1.5 grid size-4 place-items-center rounded-full bg-up text-white">
                    <Check className="size-2.5" strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className={cx("text-[10px] font-medium leading-tight sm:text-[11px]", on ? "text-ink" : "text-ink-2")}>{n.label}</span>
            </div>
          );
        })}
      </div>

      {/* what the agents are saying */}
      <div className="flex h-[104px] flex-col justify-end gap-1 overflow-hidden border-t border-line bg-surface-2/60 px-4 py-3 font-mono text-[11px] leading-snug sm:h-[92px]">
        {shown.map((l) => {
          const latest = l.i === step;
          return (
            <div key={l.i} className={cx("mi-line-in", latest ? "text-ink" : "text-ink-3")}>
              <span className={latest ? "text-accent" : undefined}>{l.who}</span>
              <span className="text-ink-3"> › </span>
              {l.text}
              {latest && <span className="ml-0.5 inline-block animate-pulse text-accent motion-reduce:animate-none">▍</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Hero() {
  const inner = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  // Drifts down and fades while it scrolls away (large screens only: on a phone or tablet the hero is taller than the
  // screen).
  useEffect(() => {
    if (reducedMotion() || !matchMedia("(min-width: 1024px)").matches) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const s = sectionRef.current;
        const el = inner.current;
        if (!s || !el) return;
        const p = Math.min(1, Math.max(0, window.scrollY / Math.max(1, s.offsetHeight)));
        el.style.transform = `translateY(${p * 110}px)`;
        el.style.opacity = String(1 - p * 0.85);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <section ref={sectionRef} id="top" className="relative isolate overflow-hidden px-4 pb-14 pt-28 sm:px-6 sm:pb-20 sm:pt-32 lg:pt-36">
      {/* a faint chart grid behind the hero */}
      <div
        className="pointer-events-none absolute inset-0 -z-10 opacity-50 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]"
        style={{ backgroundImage: "linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px)", backgroundSize: "48px 48px" }}
      />
      <div ref={inner} className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:will-change-transform">
        <div className="text-center lg:text-left">
          <Reveal className="mb-6 flex justify-center lg:justify-start">
            <span className="inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs text-ink-2 shadow-sm">
              <Sparkles className="size-3.5 text-accent" />
              Agentic AI for traders
              <span className="hidden h-3 w-px bg-line min-[400px]:block" />
              <span className="hidden items-center gap-1.5 text-ink-3 min-[400px]:inline-flex">
                <LiveDot /> Live NSE · BSE · MCX
              </span>
            </span>
          </Reveal>
          <h1 className="text-[2.5rem] font-bold leading-[1.06] tracking-tight sm:text-6xl lg:text-[3.6rem] xl:text-7xl">
            <Reveal as="span" className="block text-ink">
              Agentic trading intelligence
            </Reveal>
            <Reveal as="span" delay={80} className="block bg-gradient-to-r from-ink via-accent to-s1 bg-clip-text pb-2 text-transparent">
              for Indian markets.
            </Reveal>
          </h1>
          <Reveal delay={250}>
            <p className="mx-auto mt-5 max-w-xl text-base text-ink-2 sm:mt-6 sm:text-lg lg:mx-0">
              A Supervisor agent and its team of specialists scan the market, read the charts, check every forecast against
              what really happened and trade their own paper books on live prices. Every number is computed in code, never
              by the AI.
            </p>
          </Reveal>
          <Reveal delay={400} className="mx-auto mt-8 flex max-w-sm flex-col items-stretch gap-3 sm:mt-10 sm:max-w-none sm:flex-row sm:items-center sm:justify-center lg:justify-start">
            <SignInButton big>Sign in</SignInButton>
            <a href="#agents" className="inline-flex items-center justify-center gap-2 rounded-full border border-line bg-surface px-6 py-3 text-sm font-medium text-ink transition hover:border-ink-3">
              <Bot className="size-4" />
              See how the agents trade
            </a>
          </Reveal>
          <Reveal delay={520} className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-ink-2 lg:justify-start">
            {["Numbers computed in code", "Forecasts validated walk-forward", "Paper trading only"].map((t) => (
              <span key={t} className="inline-flex items-center gap-1.5">
                <Check className="size-3.5 text-up" strokeWidth={2.5} />
                {t}
              </span>
            ))}
          </Reveal>
        </div>
        <Reveal delay={300} y={40} className="mx-auto w-full max-w-xl lg:max-w-none">
          <AgentNetwork />
          <p className="mt-3 text-center text-xs text-ink-3">Illustration of how the agents work together on one trade.</p>
        </Reveal>
      </div>
      <div className="mi-float-a absolute left-4 top-32 -z-10 size-40 rounded-full bg-accent-soft blur-3xl sm:left-10 sm:size-56" />
      <div className="mi-float-b absolute right-4 top-56 -z-10 size-44 rounded-full bg-up-soft blur-3xl sm:right-16 sm:size-64" />
    </section>
  );
}

// --- the desk: one example trade on a chart, with the report the Reporter agent writes for it ----------------------

const REASONS: { who: string; icon: LucideIcon; text: string }[] = [
  { who: "Technical agent", icon: CandlestickChart, text: "Closed above the range on 15-minute bars, volume above its average" },
  { who: "Prediction agent", icon: Target, text: "Its model beat “no change” on this instrument, so the forecast counts" },
  { who: "News agent", icon: Newspaper, text: "No results, expiry or RBI event inside the no-trade window" },
  { who: "Risk engine", icon: ShieldCheck, text: "Size within the book's limits; stop under the range, target set" },
];

function Desk() {
  return (
    <section id="desk" className={section}>
      <div className="mx-auto max-w-6xl">
        <SectionHead
          eyebrow="Explainable trades"
          icon={FileText}
          title={
            <>
              Every trade comes with <Hl>its reasons</Hl>
            </>
          }
          lead="The Reporter agent writes down why a trade was taken, which agents agreed and how it will end, so you can check every decision instead of trusting a black box."
        />
        <Reveal y={40}>
          <div className="overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-2xl shadow-black/10">
            <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-3 sm:px-4">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="size-2.5 shrink-0 rounded-full bg-down/60" />
                <span className="size-2.5 shrink-0 rounded-full bg-warn/60" />
                <span className="size-2.5 shrink-0 rounded-full bg-up/60" />
                <span className="ml-2 truncate text-xs text-ink-2 sm:ml-3">
                  <span className="hidden sm:inline">market-intelligence / desk / </span>example trade
                </span>
              </div>
              <div className="hidden items-center gap-1 rounded-lg border border-line bg-surface-2 p-0.5 text-[11px] text-ink-2 sm:flex">
                {["1m", "5m", "15m", "1h", "1D"].map((t) => (
                  <span key={t} className={cx("rounded-md px-2 py-0.5", t === "15m" && "bg-surface font-semibold text-ink shadow-sm")}>
                    {t}
                  </span>
                ))}
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-accent">
                <Wallet className="size-3" />
                Paper
              </span>
            </div>
            <div className="grid md:grid-cols-[1fr_340px]">
              <div className="relative h-[220px] border-line p-3 sm:h-[280px] md:h-auto md:min-h-[340px] md:border-r">
                <HeroChart />
                <ChartLegend />
              </div>
              <div className="border-t border-line p-4 md:border-t-0">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
                      <FileText className="size-4" />
                    </span>
                    <span className="min-w-0 leading-tight">
                      <span className="block text-sm font-semibold text-ink">Trade report</span>
                      <span className="block text-[11px] text-ink-3">by the Reporter agent</span>
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full bg-up-soft px-2.5 py-1 text-[11px] font-semibold text-up">▲ Buy · paper</span>
                </div>
                <ul className="space-y-2">
                  {REASONS.map((r) => (
                    <li key={r.who} className="flex items-start gap-2.5 rounded-lg bg-surface-2/60 px-2.5 py-2">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-up text-white">
                        <Check className="size-3" strokeWidth={3} />
                      </span>
                      <span className="min-w-0 leading-snug">
                        <span className="block text-[11px] font-semibold text-ink">{r.who}</span>
                        <span className="block text-[11px] text-ink-2">{r.text}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 border-t border-line pt-3 text-[11px] leading-snug text-ink-2">
                  <span className="font-semibold text-ink">Exit plan:</span> the target, the stop or the end of the session,
                  whichever comes first.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-px border-t border-line bg-line">
              {[
                { icon: Brain, label: "Specialist agents", val: "9 skills" },
                { icon: Target, label: "Finance models", val: "17 models" },
                { icon: Wallet, label: "Trading", val: "Paper books" },
              ].map((c) => (
                <div key={c.label} className="flex items-center gap-3 bg-surface px-3 py-3 sm:px-4">
                  <span className="hidden size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent sm:grid">
                    <c.icon className="size-4" />
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate text-[10px] text-ink-3 sm:text-[11px]">{c.label}</span>
                    <span className="block truncate text-xs font-semibold text-ink sm:text-sm">{c.val}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-ink-3">Illustration of one trade report. Live prices and real paper trades are inside, after you sign in.</p>
        </Reveal>
      </div>
    </section>
  );
}

/** The instruments on the desk, moving like a ticker (names only: the prices are inside, after the sign-in). */
function TickerTape() {
  const items: { name: string; up: boolean }[] = [
    { name: "NIFTY 50", up: true },
    { name: "BANK NIFTY", up: false },
    { name: "SENSEX", up: true },
    { name: "INDIA VIX", up: false },
    { name: "NIFTY 500", up: true },
    { name: "GOLD MCX", up: true },
    { name: "SILVER MCX", up: false },
    { name: "CRUDE OIL MCX", up: true },
    { name: "USD / INR", up: false },
  ];
  const spark = (up: boolean, i: number) => {
    const pts = Array.from({ length: 12 }, (_, k) => {
      const wave = Math.sin((k + i) * 1.3) * 3 + Math.cos((k * 7 + i) * 0.7) * 2;
      return `${k * 5},${12 - (up ? k * 0.6 : -k * 0.6) + wave - (up ? 0 : 7)}`;
    }).join(" ");
    return <polyline points={pts} fill="none" strokeWidth="1.4" className={up ? "stroke-up" : "stroke-down"} />;
  };
  const doubled = [...items, ...items];
  return (
    <div className="relative border-y border-line bg-surface/70 py-3">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center bg-gradient-to-r from-surface via-surface to-transparent pl-4 pr-8 sm:pl-6 sm:pr-10">
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-ink-2">
          <LiveDot /> <span className="hidden sm:inline">On the desk</span>
        </span>
      </div>
      <div className="overflow-hidden">
        <div className="mi-marquee flex w-max gap-8 pl-12 sm:pl-44">
          {doubled.map((it, i) => (
            <span key={`${it.name}-${i}`} className="inline-flex items-center gap-2.5 whitespace-nowrap text-xs font-semibold text-ink" aria-hidden={i >= items.length}>
              {it.name}
              <svg viewBox="0 0 55 24" className="h-4 w-12" aria-hidden>
                {spark(it.up, i)}
              </svg>
            </span>
          ))}
        </div>
      </div>
      <div className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-surface to-transparent sm:w-24" />
    </div>
  );
}

function PlatformStats() {
  const items: { icon: LucideIcon; n: number; label: string; d: string }[] = [
    { icon: CandlestickChart, n: 4, label: "Live markets", d: "NSE, BSE, MCX and NSE currency futures, tick by tick" },
    { icon: Radar, n: 500, label: "Stocks scanned", d: "The Nifty 500, bar by bar, for the set-ups each strategy asks for" },
    { icon: Brain, n: 17, label: "Finance models", d: "Forecasting, classification and sentiment, each tested walk-forward" },
    { icon: Bot, n: 9, label: "Specialist agents", d: "Coordinated by one Supervisor that routes every question" },
  ];
  return (
    <section id="platform" className={section}>
      <div className="mx-auto max-w-6xl">
        <SectionHead
          eyebrow="The platform"
          icon={Activity}
          title={
            <>
              One AI desk for the <Hl>whole Indian market</Hl>
            </>
          }
          lead="Exchange data, finance models and a team of AI agents in one place, built for NSE, BSE and MCX from the first line of code."
        />
        <Reveal y={20} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
          <div className="grid grid-cols-2 gap-px bg-line lg:grid-cols-4">
            {items.map((it) => (
              <div key={it.label} className="group relative bg-surface p-4 sm:p-7">
                <span className="mb-4 grid size-9 place-items-center rounded-lg bg-accent-soft text-accent sm:mb-5">
                  <it.icon className="size-4.5" aria-hidden />
                </span>
                <div className="text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
                  <CountUp to={it.n} />
                </div>
                <div className="mt-2 text-sm font-medium text-ink">{it.label}</div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-2 sm:text-[13px]">{it.d}</p>
                <span className="absolute inset-x-0 bottom-0 h-0.5 origin-left scale-x-0 bg-gradient-to-r from-accent to-s3 transition-transform duration-500 group-hover:scale-x-100" />
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-3 border-t border-line bg-surface-2/50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-3">Data straight from the source</span>
            <div className="flex flex-wrap gap-2">
              {["Upstox", "NSE", "BSE", "MCX", "NSE currency"].map((s) => (
                <span key={s} className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink-2">
                  {s}
                </span>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/** Each tool a trader juggles today, and what replaces it on the desk. */
const SWAPS: { icon: LucideIcon; from: string; pain: string; to: string }[] = [
  { icon: CandlestickChart, from: "Broker terminal", pain: "Prices, but no reasoning", to: "Live prices, with agents reading every bar" },
  { icon: Layers, from: "Option-chain website", pain: "Numbers without context", to: "Open interest, PCR, max pain and IV in one view" },
  { icon: Activity, from: "Charting tool", pain: "Checked by hand, one chart at a time", to: "The Nifty 500 scanned by fixed rules on finished bars" },
  { icon: Newspaper, from: "News sites", pain: "Results and RBI dates are easy to miss", to: "An events calendar with no-trade windows" },
  { icon: FileText, from: "Spreadsheet backtests", pain: "Slow, and easy to get wrong", to: "Strategies tested on past bars before they trade" },
  { icon: Brain, from: "Model notebooks", pain: "Forecasts nobody checked", to: "Forecasts that count only when validated" },
];

function Consolidation() {
  return (
    <section id="why" className={cx(section, "border-y border-line bg-surface/60")}>
      <div className="mx-auto max-w-6xl">
        <SectionHead
          eyebrow="Why one desk"
          icon={Layers}
          title={
            <>
              From a dozen tabs to <Hl>one AI desk</Hl>
            </>
          }
          lead="Most traders juggle a broker terminal, an option-chain site, charts, news and spreadsheets. Market Intelligence puts all of it in one place and lets the agents do the legwork."
        />
        <Reveal y={20} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
          <div className="hidden grid-cols-[1fr_64px_1fr] items-center border-b border-line bg-surface-2/50 px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.14em] sm:grid">
            <span className="text-ink-3">Separate tools</span>
            <span />
            <span className="inline-flex items-center gap-2 text-accent">
              <Logo small />
              Market Intelligence
            </span>
          </div>
          <ul className="divide-y divide-line">
            {SWAPS.map((s) => (
              <li key={s.from} className="group grid gap-3 px-4 py-4 transition hover:bg-surface-2/40 sm:grid-cols-[1fr_64px_1fr] sm:items-center sm:px-6">
                <div className="flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-3">
                    <s.icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 leading-snug">
                    <span className="block text-sm font-medium text-ink-2 line-through decoration-ink-3/60">{s.from}</span>
                    <span className="block text-xs text-ink-3">{s.pain}</span>
                  </span>
                </div>
                <div className="hidden justify-center sm:flex" aria-hidden>
                  <span className="grid size-8 place-items-center rounded-full border border-line bg-surface text-accent transition group-hover:translate-x-1 group-hover:border-accent/40">
                    <ArrowRight className="size-4" />
                  </span>
                </div>
                <div className="flex items-start gap-3 rounded-xl border border-accent/20 bg-accent-soft px-3 py-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-up text-white">
                    <Check className="size-3" strokeWidth={3} aria-hidden />
                  </span>
                  <span className="text-sm font-medium text-ink">{s.to}</span>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-col items-start gap-3 border-t border-line bg-surface-2/50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <span className="text-sm text-ink-2">All of it under one sign-in, on your phone, tablet or laptop.</span>
            <Link to={SIGN_IN} className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline">
              Open the desk <ArrowRight className="size-4" />
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/** How a trade happens: the agents' pipeline, signal to report. */
function AgentPipeline() {
  const steps: { icon: LucideIcon; t: string; d: string }[] = [
    { icon: Radar, t: "Scan", d: "The Nifty 500 and the indices, bar by bar, for the set-ups a strategy asks for." },
    { icon: CandlestickChart, t: "Signal", d: "Market structure, price action, volume and levels, by fixed rules on finished bars." },
    { icon: Target, t: "Forecast check", d: "A model's forecast counts only where it has beaten “no change” for that instrument." },
    { icon: ShieldCheck, t: "Risk", d: "Position size, stop, target, daily limits, events and the global kill switch." },
    { icon: Wallet, t: "Paper order", d: "Filled at the live bid and offer in the trader's own paper book." },
    { icon: GraduationCap, t: "Review & learn", d: "Every trade and every skipped signal reviewed; rule changes tested on past bars first." },
  ];
  return (
    <section id="agents" className={cx(section, "border-y border-line bg-surface/60")}>
      <div className="mx-auto max-w-6xl">
        <SectionHead
          layout="center"
          eyebrow="Agentic trading"
          icon={Bot}
          title={
            <>
              A team of AI agents runs <Hl>every trade</Hl>
            </>
          }
          lead="From the first scan to the final report, each step has its own agent and its own checks, and you can read every decision afterwards."
        />
        <div className="relative grid gap-4 sm:grid-cols-2 sm:gap-6 md:grid-cols-3 lg:grid-cols-6 lg:gap-4">
          <div className="pointer-events-none absolute left-[8%] right-[8%] top-7 hidden h-px bg-gradient-to-r from-transparent via-accent/50 to-transparent lg:block" />
          {steps.map((s, i) => (
            <Reveal key={s.t} delay={i * 90} className="relative">
              {/* a row on a phone, a column from tablets up */}
              <div className="flex h-full items-start gap-4 rounded-2xl border border-line bg-surface p-4 text-left sm:flex-col sm:items-center sm:border-0 sm:bg-transparent sm:p-0 sm:text-center">
                <span className="relative z-10 grid size-12 shrink-0 place-items-center rounded-2xl border border-line bg-surface shadow-sm sm:size-14">
                  <s.icon className="size-5 text-accent sm:size-6" />
                  <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-accent text-[10px] font-bold text-accent-ink">{i + 1}</span>
                </span>
                <div className="min-w-0">
                  <div className="font-medium text-ink sm:mt-4">{s.t}</div>
                  <div className="mt-1 text-xs leading-relaxed text-ink-2 sm:mt-1.5">{s.d}</div>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// The intelligence layer: the Supervisor, its specialist agents, and what the desk covers.

function FlowPath({ d, delay = 0 }: { d: string; delay?: number }) {
  return (
    <g>
      <path d={d} className="stroke-line" strokeWidth="1.25" fill="none" />
      <path d={d} className="mi-flow stroke-accent" strokeWidth="2" fill="none" strokeLinecap="round" strokeDasharray="0 200 12 200" style={{ animationDelay: `${delay}s` }} />
      <circle r="5.5" className="fill-accent-soft">
        <animateMotion dur="3.2s" repeatCount="indefinite" begin={`${delay}s`} path={d} />
      </circle>
      <circle r="2.6" className="fill-accent">
        <animateMotion dur="3.2s" repeatCount="indefinite" begin={`${delay}s`} path={d} />
      </circle>
    </g>
  );
}

const SPECIALISTS: { t: string; s: string; icon: LucideIcon }[] = [
  { t: "Market data", s: "Upstox · NSE · BSE · MCX", icon: CandlestickChart },
  { t: "Technical", s: "Indicators · patterns · levels", icon: Activity },
  { t: "Fundamentals & news", s: "Health 0–100 · FinBERT", icon: Newspaper },
  { t: "Predictions", s: "Kronos · Chronos-2 · LightGBM", icon: Target },
  { t: "Risk", s: "Limits · stops · kill switch", icon: ShieldCheck },
  { t: "Backtesting", s: "Walk-forward · replays", icon: FlaskConical },
];

type Group = { id: string; short: string; title: string; sub: string; tag: string; icon: LucideIcon; items: string[] };

const GROUPS: Group[] = [
  { id: "markets", short: "Markets", title: "Live markets", sub: "NSE · BSE · MCX · currency futures", tag: "Tick by tick", icon: CandlestickChart, items: ["Nifty 50", "Bank Nifty", "Sensex", "India VIX", "Nifty 500", "Gold MCX", "Silver MCX", "Crude oil MCX", "US dollar NSE"] },
  { id: "models", short: "Models", title: "Finance models", sub: "Forecasts · classification · sentiment", tag: "17 models", icon: Brain, items: ["Kronos", "Chronos-2", "LightGBM", "XGBoost", "FinBERT"] },
  { id: "options", short: "Options", title: "Options", sub: "Chain · open interest · volatility", tag: "Option chain", icon: Layers, items: ["Open interest", "Put-call ratio", "Max pain", "Implied volatility", "NIFTY 5-layer", "Options trial"] },
  { id: "trading", short: "Trading", title: "Strategies & paper trading", sub: "Scan · enter · manage · exit", tag: "Paper only", icon: Workflow, items: ["Auto trader", "Strategy builder", "Strategy trial", "Risk engine", "Trade reports", "Learning"] },
  { id: "research", short: "Research", title: "Research", sub: "Prove it before you trust it", tag: "Walk-forward", icon: Microscope, items: ["Model validation", "Strategy research", "Trade intelligence", "Replays", "Datasets"] },
  { id: "alerts", short: "Alerts", title: "Alerts & events", sub: "Know before the market moves", tag: "Notify", icon: Bell, items: ["Telegram", "Email", "WhatsApp", "Results", "F&O expiries", "RBI · CPI · GDP"] },
];

const FILTERS = [{ id: "all", label: "All" }, ...GROUPS.map((g) => ({ id: g.id, label: g.short }))];

/** Two letters for a name, or its first letter and its number ("Nifty 50" N50, "Nifty 500" N500, "Chronos-2" C2). */
function Monogram({ name }: { name: string }) {
  const words = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const num = words.find((w) => /^\d+$/.test(w));
  const letters = num ? `${words[0][0]}${num}`.slice(0, 4) : words.slice(0, 2).map((w) => w[0]).join("");
  return <span className="text-[11px] font-bold text-accent">{(letters || name.slice(0, 2)).toUpperCase()}</span>;
}

function GroupCard({ g, idx }: { g: Group; idx: number }) {
  return (
    <Reveal delay={idx * 60} y={20}>
      <div className={cx(card, "overflow-hidden shadow-sm transition hover:border-accent/40")}>
        <div className="flex items-start justify-between gap-4 border-b border-line bg-surface-2/50 px-4 py-4 md:px-5">
          <div className="flex min-w-0 items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-surface shadow-sm">
              <g.icon className="size-5 text-ink-2" strokeWidth={1.6} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold leading-tight text-ink">{g.title}</h3>
              <p className="mt-1 text-xs leading-snug text-ink-3">{g.sub}</p>
            </div>
          </div>
          <div className="hidden shrink-0 items-center gap-1 whitespace-nowrap pt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-accent sm:flex">
            <span className="text-ink-3">→</span>
            {g.tag}
          </div>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-x-2 gap-y-4 p-4 sm:flex sm:flex-wrap sm:gap-x-4 sm:gap-y-5 md:p-5">
          {g.items.map((name) => (
            <div key={name} className="flex shrink-0 flex-col items-center gap-2 sm:w-[88px]">
              <div className="grid size-11 place-items-center rounded-xl border border-line bg-accent-soft sm:size-12">
                <Monogram name={name} />
              </div>
              <span className="line-clamp-2 text-center text-[10px] leading-tight text-ink-2 sm:text-[11px]">{name}</span>
            </div>
          ))}
        </div>
      </div>
    </Reveal>
  );
}

function IntelligenceLayer() {
  const [filter, setFilter] = useState("all");
  const pillX = [120, 280, 440, 600, 760, 920];
  const shown = filter === "all" ? GROUPS : GROUPS.filter((g) => g.id === filter);
  return (
    <section id="intelligence" className={cx(section, "relative")}>
      <div className="mx-auto max-w-6xl">
        <Reveal className="mb-10 text-center">
          <Eyebrow icon={Brain}>The intelligence layer</Eyebrow>
          <h2 className={h2bold}>Across the whole market</h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-ink-2 md:text-base">
            A Supervisor agent sends every question to the right specialist: market data, technical, fundamentals, news,
            economics, predictions, risk, backtesting and recommendations.
          </p>
        </Reveal>

        <div className="relative w-full">
          <div className="pointer-events-none absolute left-1/2 top-1 z-0 hidden size-28 -translate-x-1/2 rounded-full bg-accent-soft blur-2xl md:block" />
          <svg className="pointer-events-none absolute inset-x-0 top-0 z-0 hidden h-[248px] w-full md:block" viewBox="0 0 1040 248" preserveAspectRatio="none" aria-hidden>
            {pillX.map((x, i) => (
              <FlowPath key={x} delay={i * 0.25} d={`M 520 22 C 520 110, ${x} 170, ${x} 248`} />
            ))}
          </svg>
          <div className="relative z-10 flex justify-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-5 py-2.5 shadow-sm">
              <Logo small />
              <span className="text-sm font-semibold text-ink">Market Intelligence</span>
            </div>
          </div>
          <div className="pointer-events-none relative z-10 mt-6 text-center md:absolute md:inset-x-0 md:top-[110px] md:mt-0">
            <div className="text-lg font-semibold text-ink md:text-xl">Supervisor agent</div>
            <div className="mt-2 text-[10px] uppercase tracking-[0.18em] text-ink-3 sm:text-[11px] sm:tracking-[0.22em] md:text-xs">Data · Models · Strategies · Risk · Reports</div>
          </div>
          <div className="relative z-10 mt-6 grid grid-cols-2 gap-2.5 md:mt-[200px] md:grid-cols-3 lg:grid-cols-6">
            {SPECIALISTS.map((p, i) => (
              <Reveal key={p.t} delay={i * 50} y={10}>
                <div className="h-full rounded-xl border border-line bg-surface px-3 py-3 transition hover:border-accent/40 hover:shadow-sm">
                  <div className="mb-1.5 flex items-center gap-2">
                    <div className="grid size-6 shrink-0 place-items-center rounded-md bg-accent-soft">
                      <p.icon className="size-3.5 text-accent" />
                    </div>
                    <div className="truncate text-[11px] font-semibold leading-tight text-ink">{p.t}</div>
                  </div>
                  <div className="text-[10px] leading-snug text-ink-3 sm:truncate sm:pl-8">{p.s}</div>
                </div>
              </Reveal>
            ))}
          </div>

          <div className="relative">
            <svg className="pointer-events-none absolute inset-0 z-0 hidden h-full w-full md:block" viewBox="0 0 1040 1000" preserveAspectRatio="none" aria-hidden>
              {pillX.map((x, i) => (
                <FlowPath key={x} delay={0.4 + i * 0.2} d={`M ${x} 0 L ${x} 1000`} />
              ))}
            </svg>
            {/* filters: one scrollable row on a phone, wrapped from tablets up */}
            <div className="relative z-10 -mx-4 mt-8 flex gap-2 overflow-x-auto px-4 py-3 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  aria-pressed={filter === f.id}
                  className={cx(
                    "shrink-0 rounded-full px-3.5 py-2 text-xs font-medium transition",
                    filter === f.id ? "bg-accent text-accent-ink shadow-sm" : "border border-line bg-surface text-ink-2 hover:text-ink",
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative z-10 mt-4 flex flex-col gap-4 sm:mt-6 sm:gap-6">
              {shown.map((g, i) => (
                <GroupCard key={g.id} g={g} idx={i} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------

function MarqueeRow({ names, reverse = false }: { names: string[]; reverse?: boolean }) {
  const doubled = [...names, ...names];
  return (
    <div className="relative overflow-hidden">
      <div className={cx("flex w-max gap-3", reverse ? "mi-marquee-reverse" : "mi-marquee")}>
        {doubled.map((name, i) => (
          <div key={`${name}-${i}`} className="inline-flex shrink-0 items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 shadow-sm" aria-hidden={i >= names.length}>
            <div className="grid size-7 place-items-center overflow-hidden rounded-md bg-accent-soft">
              <Monogram name={name} />
            </div>
            <span className="whitespace-nowrap text-sm font-medium text-ink">{name}</span>
          </div>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-page to-transparent sm:w-28" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-page to-transparent sm:w-28" />
    </div>
  );
}

function Coverage() {
  const row1 = ["Upstox", "NSE", "BSE", "MCX", "NSE currency", "Nifty 500", "Bank Nifty", "India VIX", "Claude", "Kronos", "Chronos-2", "LightGBM"];
  const row2 = ["XGBoost", "FinBERT", "Telegram", "Email", "WhatsApp", "Option chain", "Events calendar", "Walk-forward tests", "Paper books", "Trade reports", "Strategy trial", "Options trial"];
  const stats = ["4 live markets", "17 finance models", "9 specialist agents", "11 trial strategies", "16 options configurations", "3 alert channels"];
  return (
    <section className="overflow-hidden border-y border-line bg-surface/60 py-16 sm:py-20">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 md:px-10">
        <SectionHead
          layout="center"
          eyebrow="Data, models and channels"
          icon={DatabaseZap}
          title={
            <>
              Everything a trader checks. <Hl>One AI desk.</Hl>
            </>
          }
          lead="Prices straight from the exchanges through Upstox, forecasts from dedicated finance models, and alerts to the channels you already use, under one sign-in."
        />
      </div>
      <div className="mx-auto mb-10 max-w-5xl sm:px-6 md:px-10">
        <div className="space-y-3 overflow-hidden">
          <MarqueeRow names={row1} />
          <MarqueeRow names={row2} reverse />
        </div>
      </div>
      <div className="mx-auto max-w-5xl px-4 sm:px-6 md:px-10">
        <div className="mb-8 flex flex-wrap justify-center gap-2">
          {stats.map((label) => (
            <span key={label} className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-ink-2">
              {label}
            </span>
          ))}
        </div>
        <div className="flex flex-col items-center justify-center gap-4 pt-2 sm:flex-row">
          <p className="text-center text-xs text-ink-3">Accounts are made by your admin. Have one? Open the desk.</p>
          <Link to={SIGN_IN} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90">
            <Activity className="size-3.5" />
            Open the desk <ArrowRight className="size-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}

// --- capabilities: a bento of the desk's modules, each with a small picture of what it does (pictures only, no data) --

/** A smooth, seeded line for the pictures (the same every time). */
function wave(n: number, seed: number, drift: number) {
  return Array.from({ length: n }, (_, i) => 50 - i * drift + Math.sin(i * 0.7 + seed) * 9 + Math.cos(i * 1.9 + seed * 2) * 4);
}

function VisLive() {
  const id = useId();
  const lines = [wave(40, 1, 0.55), wave(40, 4, 0.25)];
  const path = (pts: number[]) => pts.map((v, i) => `${i ? "L" : "M"}${(i / (pts.length - 1)) * 300},${v}`).join(" ");
  return (
    <div className="relative h-full">
      <svg viewBox="0 0 300 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--accent)", stopOpacity: 0.28 }} />
            <stop offset="1" style={{ stopColor: "var(--accent)", stopOpacity: 0 }} />
          </linearGradient>
        </defs>
        <path d={`${path(lines[0])} L300,100 L0,100 Z`} fill={`url(#${id})`} />
        <path d={path(lines[0])} fill="none" className="stroke-accent" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d={path(lines[1])} fill="none" className="stroke-s3" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" opacity="0.8" />
      </svg>
      <div className="relative flex items-start justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {["NIFTY 50", "BANK NIFTY", "GOLD MCX"].map((t) => (
            <span key={t} className="rounded-md border border-line bg-surface/90 px-1.5 py-0.5 text-[10px] font-semibold text-ink-2">
              {t}
            </span>
          ))}
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-up-soft px-2 py-0.5 text-[10px] font-semibold text-up">
          <LiveDot /> Live
        </span>
      </div>
    </div>
  );
}

function VisOptions() {
  const calls = [0.3, 0.45, 0.62, 0.9, 0.55, 0.38, 0.25];
  const puts = [0.22, 0.35, 0.5, 0.8, 0.66, 0.42, 0.3];
  return (
    <div className="flex h-full flex-col justify-center gap-1.5">
      <div className="mb-0.5 grid grid-cols-[1fr_auto_1fr] text-[9px] font-semibold uppercase tracking-wider text-ink-3">
        <span className="text-right">Calls OI</span>
        <span className="px-2">Strike</span>
        <span>Puts OI</span>
      </div>
      {calls.map((c, i) => (
        <div key={i} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="flex justify-end">
            <span className="h-1.5 rounded-full bg-down/70" style={{ width: `${c * 100}%` }} />
          </div>
          <span className={cx("size-1.5 rounded-full", i === 3 ? "bg-accent" : "bg-ink-3/40")} />
          <div>
            <span className="block h-1.5 rounded-full bg-up/70" style={{ width: `${puts[i] * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function VisForecast() {
  const hist = wave(24, 2, 0.6).map((v) => v + 8);
  const x = (i: number) => (i / 23) * 130;
  const last = hist[hist.length - 1];
  return (
    <svg viewBox="0 0 200 100" preserveAspectRatio="none" className="h-full w-full">
      <polygon points={`130,${last} 200,${last - 34} 200,${last + 18}`} className="fill-accent-soft" />
      <polyline points={hist.map((v, i) => `${x(i)},${v}`).join(" ")} fill="none" className="stroke-ink-2" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      <line x1="130" y1={last} x2="200" y2={last - 8} className="stroke-accent" strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
      <line x1="130" x2="130" y1="4" y2="96" className="stroke-line" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function VisAgents() {
  const rows = [
    { t: "Trader 1", d: "Scanning the Nifty 500", s: "Scanning", cls: "bg-accent-soft text-accent" },
    { t: "Trader 2", d: "Managing a paper trade", s: "In a trade", cls: "bg-up-soft text-up" },
    { t: "Trader 3", d: "Waiting for its time window", s: "Waiting", cls: "bg-surface-3 text-ink-2" },
  ];
  return (
    <div className="flex h-full flex-col justify-center gap-1.5">
      {rows.map((r) => (
        <div key={r.t} className="flex items-center gap-2.5 rounded-lg border border-line bg-surface px-2.5 py-1.5">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
            <Bot className="size-3.5" />
          </span>
          <span className="min-w-0 flex-1 truncate text-[11px] text-ink-2">
            <span className="font-semibold text-ink">{r.t}</span> · {r.d}
          </span>
          <span className={cx("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold", r.cls)}>{r.s}</span>
        </div>
      ))}
    </div>
  );
}

function VisValidation() {
  return (
    <div className="flex h-full flex-col justify-center gap-3">
      {[
        { t: "Model", w: 52, cls: "bg-up" },
        { t: "No change", w: 82, cls: "bg-ink-3/40" },
      ].map((b) => (
        <div key={b.t}>
          <div className="mb-1 text-[10px] font-semibold text-ink-2">{b.t} · forecast error</div>
          <div className="h-2 rounded-full bg-surface-3">
            <div className={cx("h-2 rounded-full", b.cls)} style={{ width: `${b.w}%` }} />
          </div>
        </div>
      ))}
      <span className="inline-flex w-fit items-center gap-1 rounded-full bg-up-soft px-2 py-0.5 text-[10px] font-semibold text-up">
        <Check className="size-3" strokeWidth={3} /> Beat “no change”: counts
      </span>
    </div>
  );
}

function VisStrategy() {
  return (
    <div className="flex h-full flex-col justify-center gap-2">
      <div className="rounded-lg border border-line bg-surface px-2.5 py-2 font-mono text-[10px] leading-snug text-ink-2">“Buy when a 15-minute bar closes above the opening range; stop under the range.”</div>
      <span className="inline-flex w-fit items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
        <FlaskConical className="size-3" /> Tested on past bars first
      </span>
    </div>
  );
}

function VisTrials() {
  return (
    <div className="flex h-full flex-col justify-center gap-1.5">
      {[0.92, 0.74, 0.58, 0.41].map((w, i) => (
        <div key={w} className="flex items-center gap-2">
          <span className="w-4 text-right text-[10px] font-semibold text-ink-3">{i + 1}</span>
          <span className="w-16 shrink-0 truncate text-[10px] text-ink-2">Strategy {String.fromCharCode(65 + i)}</span>
          <div className="h-2 flex-1 rounded-full bg-surface-3">
            <div className="h-2 rounded-full bg-gradient-to-r from-accent to-s3" style={{ width: `${w * 100}%`, opacity: 1 - i * 0.18 }} />
          </div>
        </div>
      ))}
      <span className="mt-1 text-[10px] text-ink-3">Each in its own paper book</span>
    </div>
  );
}

function VisDataset() {
  const cells = useMemo(() => Array.from({ length: 6 * 30 }, (_, i) => (Math.sin(i * 12.9898) * 43758.5453) % 1), []);
  return (
    <div className="grid h-full grid-cols-[repeat(30,minmax(0,1fr))] content-center gap-[3px]">
      {cells.map((v, i) => (
        <span key={i} className="aspect-square rounded-[2px] bg-accent" style={{ opacity: 0.08 + Math.abs(v) * 0.7 }} />
      ))}
    </div>
  );
}

function BentoCard({ icon: Icon, t, d, wide = false, delay = 0, children }: { icon: LucideIcon; t: string; d: string; wide?: boolean; delay?: number; children: ReactNode }) {
  return (
    <Reveal delay={delay} className={cx(wide && "md:col-span-2")}>
      <div className="group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface p-5 transition duration-300 hover:-translate-y-1 hover:border-accent/40 hover:shadow-xl hover:shadow-accent/5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent transition-transform group-hover:scale-110">
            <Icon className="size-4.5" aria-hidden />
          </span>
          <h3 className="font-semibold text-ink">{t}</h3>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-ink-2">{d}</p>
        <div className="mt-auto pt-5">
          <div className="h-32 overflow-hidden rounded-xl border border-line bg-surface-2/60 p-3" aria-hidden>
            {children}
          </div>
        </div>
      </div>
    </Reveal>
  );
}

function Modules() {
  return (
    <section id="capabilities" className={section}>
      <div className="mx-auto max-w-6xl">
        <SectionHead
          eyebrow="Capabilities"
          icon={Layers3}
          title={
            <>
              Eight modules. <Hl>One AI desk.</Hl>
            </>
          }
          lead="Every page of the dashboard has an agent behind it, and every number on it is computed in code."
        />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <BentoCard wide icon={CandlestickChart} t="Live markets" d="Nifty, Bank Nifty, Sensex, VIX, MCX and the rupee, pushed to your screen the moment they trade.">
            <VisLive />
          </BentoCard>
          <BentoCard delay={80} icon={Layers} t="Option chain" d="Open interest, put-call ratio, max pain and implied volatility for every expiry.">
            <VisOptions />
          </BentoCard>
          <BentoCard delay={160} icon={Target} t="Predictions" d="Forecasts from 17 finance models, each with the record of how it turned out.">
            <VisForecast />
          </BentoCard>
          <BentoCard wide icon={Zap} t="Auto trader" d="AI traders that scan the Nifty 500, then enter, manage and exit on their own paper books, inside their risk limits.">
            <VisAgents />
          </BentoCard>
          <BentoCard delay={80} icon={FlaskConical} t="Model validation" d="Walk-forward tests against “no change”: a model only counts where it beats it.">
            <VisValidation />
          </BentoCard>
          <BentoCard delay={160} icon={Workflow} t="Strategies" d="Write a strategy in plain words; it is turned into rules and tested before it trades.">
            <VisStrategy />
          </BentoCard>
          <BentoCard wide icon={Trophy} t="Trials" d="Eleven strategies with ₹10 lakh each and sixteen NIFTY options set-ups with ₹5 lakh each, side by side on paper.">
            <VisTrials />
          </BentoCard>
          <BentoCard wide delay={80} icon={DatabaseZap} t="Trade intelligence" d="Every minute of the session and every trade kept as research datasets you can download.">
            <VisDataset />
          </BentoCard>
        </div>
      </div>
    </section>
  );
}

// --- use cases: one tab per way of trading ------------------------------------------------------------------------

const USE_CASES: { id: string; icon: LucideIcon; label: string; caption: string; title: string; text: string; agents: string[]; pages: string[] }[] = [
  {
    id: "intraday",
    icon: Zap,
    label: "Intraday",
    caption: "Minutes to hours",
    title: "For intraday traders",
    text: "Agents watch the Nifty 500 on 1-minute and 15-minute bars and act inside the risk limits you set.",
    agents: ["Scan the Nifty 500 bar by bar for your set-ups", "Enter, manage and exit on their own paper books", "Respect position size, stops and daily limits"],
    pages: ["Markets", "Auto trader", "Trade history"],
  },
  {
    id: "options",
    icon: Layers3,
    label: "Options",
    caption: "Chains and expiries",
    title: "For options traders",
    text: "Open interest, put-call ratio, max pain and implied volatility for every expiry, plus the NIFTY 5-layer strategy.",
    agents: ["Read the option chain for every expiry", "Run the NIFTY 5-layer strategy on paper", "Compare sixteen options set-ups side by side"],
    pages: ["Options", "NIFTY options", "Options trial"],
  },
  {
    id: "swing",
    icon: CandlestickChart,
    label: "Swing & positional",
    caption: "Days to weeks",
    title: "For swing and positional traders",
    text: "Daily forecasts, company health and the events calendar, for trades that last days or weeks.",
    agents: ["Forecast prices with validated finance models", "Score company health from 0 to 100", "Flag results, expiries and RBI dates ahead of time"],
    pages: ["Predictions", "Instrument pages", "Events"],
  },
  {
    id: "research",
    icon: Microscope,
    label: "Research",
    caption: "Prove it first",
    title: "For researchers",
    text: "Prove an idea before trusting it, with walk-forward tests, replays and full trade datasets.",
    agents: ["Test every model against “no change”", "Replay strategies on past bars", "Keep every trade and minute for research"],
    pages: ["Validation", "Research", "Trade intelligence"],
  },
  {
    id: "teams",
    icon: Users,
    label: "Teams",
    caption: "One admin, many traders",
    title: "For teams",
    text: "One admin, many traders: the admin makes and switches off accounts, and everyone works from the same desk.",
    agents: ["The admin adds, edits, switches off and deletes accounts", "Everyone sees the same desk and paper books", "Alerts on Telegram, email and WhatsApp"],
    pages: ["Users (admin only)", "Alerts", "Control room"],
  },
  {
    id: "learning",
    icon: GraduationCap,
    label: "Learning",
    caption: "No money at risk",
    title: "For learners",
    text: "Learn on live prices with no money at risk, with every trade explained in plain words.",
    agents: ["Paper trading only, at live prices", "A plain-words report for every trade", "An AI assistant that answers questions about the data"],
    pages: ["Assistant", "Learning", "Trade reports"],
  },
];

function UseCases() {
  const [tab, setTab] = useState(USE_CASES[0].id);
  const uc = USE_CASES.find((u) => u.id === tab) ?? USE_CASES[0];
  return (
    <section id="use-cases" className={section}>
      <div className="mx-auto max-w-6xl">
        <SectionHead
          eyebrow="Use cases"
          icon={Users}
          title={
            <>
              Built around <Hl>how you trade</Hl>
            </>
          }
          lead="Pick your style. The same team of agents, set up for the way you work."
        />
        <Reveal y={20} className="grid gap-4 lg:grid-cols-[300px_1fr] lg:gap-6">
          {/* the tabs: a scrollable row on a phone, a list beside the panel on wide screens */}
          <div role="tablist" aria-label="Ways of trading" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:flex-col lg:overflow-visible [&::-webkit-scrollbar]:hidden">
            {USE_CASES.map((u) => {
              const on = u.id === tab;
              return (
                <button
                  key={u.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(u.id)}
                  className={cx(
                    "flex shrink-0 items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition lg:py-3",
                    on ? "border-accent/40 bg-accent-soft shadow-sm" : "border-line bg-surface hover:border-ink-3/40",
                  )}
                >
                  <span className={cx("grid size-8 shrink-0 place-items-center rounded-lg", on ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2")}>
                    <u.icon className="size-4" aria-hidden />
                  </span>
                  <span className="leading-tight">
                    <span className={cx("block whitespace-nowrap text-sm font-medium", on ? "text-ink" : "text-ink-2")}>{u.label}</span>
                    <span className="hidden text-xs text-ink-3 lg:block">{u.caption}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div key={uc.id} role="tabpanel" className="mi-line-in relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-8">
            <uc.icon className="pointer-events-none absolute -right-6 -top-6 size-40 text-accent opacity-[0.06]" aria-hidden />
            <h3 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{uc.title}</h3>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-2 sm:text-base">{uc.text}</p>
            <div className="mt-6 grid gap-6 sm:mt-8 md:grid-cols-[1.3fr_1fr]">
              <div>
                <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">What the agents do</div>
                <ul className="space-y-2.5">
                  {uc.agents.map((a) => (
                    <li key={a} className="flex items-start gap-2.5 text-sm text-ink">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-up-soft text-up">
                        <Check className="size-3" strokeWidth={3} aria-hidden />
                      </span>
                      {a}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">Where you work</div>
                <div className="flex flex-wrap gap-2">
                  {uc.pages.map((p) => (
                    <span key={p} className="rounded-lg border border-line bg-surface-2/60 px-2.5 py-1.5 text-xs font-medium text-ink-2">
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-5">
              <SignInButton>Sign in to start</SignInButton>
              <span className="text-xs text-ink-3">Paper trading only. Research, not investment advice.</span>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

// --- trust: the guardrails, and how accounts are kept safe -------------------------------------------------------

function Trust() {
  const guards: { icon: LucideIcon; t: string; d: string }[] = [
    { icon: Power, t: "Global kill switch", d: "Stops every trader at once" },
    { icon: Zap, t: "Circuit breakers", d: "Pause trading when limits are hit" },
    { icon: Target, t: "Risk limits", d: "Position size, stops and daily limits" },
    { icon: FlaskConical, t: "Validated models only", d: "Forecasts count only where they beat “no change”" },
    { icon: History, t: "Audit log", d: "Every action is recorded" },
  ];
  const principles: { icon: LucideIcon; t: string; d: string }[] = [
    { icon: Brain, t: "Numbers from code", d: "Prices, forecasts and P&L come from code and models. The AI explains them; it never makes them up." },
    { icon: Wallet, t: "Paper trading only", d: "Every trader trades its own paper book at live prices. No order reaches the exchange." },
    { icon: FileText, t: "Every trade explained", d: "Why it was taken, how it was managed and why it closed, in plain words." },
    { icon: Radio, t: "Live, not delayed", d: "Prices and trades are pushed from the exchange feed to your screen as they happen." },
    { icon: Users, t: "Admin-managed accounts", d: "Only people the admin adds can sign in, and a switched-off account is signed out." },
    { icon: Lock, t: "Sign-in that renews itself", d: "A short sign-in renews quietly in the background, so you are not asked for your password all day." },
  ];
  return (
    <section id="trust" className={cx(section, "border-y border-line bg-surface/60")}>
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16">
        <div>
          <SectionHead
            layout="stack"
            eyebrow="Built on trust"
            icon={ShieldCheck}
            title={
              <>
                Guardrails at <Hl>every layer</Hl>
              </>
            }
            lead="Agents act only inside hard limits, and every account is made by your admin. Nothing is left to the AI's judgement alone."
          />
          <Reveal y={20} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                <ShieldCheck className="size-4 text-up" aria-hidden />
                Safety controls
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">On every trader</span>
            </div>
            <ul className="divide-y divide-line">
              {guards.map((g) => (
                <li key={g.t} className="flex items-center gap-3 px-4 py-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
                    <g.icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block text-sm font-medium text-ink">{g.t}</span>
                    <span className="block text-xs text-ink-3">{g.d}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-up-soft px-2 py-0.5 text-[10px] font-semibold text-up">
                    <span className="size-1.5 rounded-full bg-up" /> Built in
                  </span>
                </li>
              ))}
            </ul>
          </Reveal>
        </div>
        <div className="grid content-center gap-x-8 gap-y-8 sm:grid-cols-2">
          {principles.map(({ icon: Icon, t, d }, i) => (
            <Reveal key={t} delay={(i % 2) * 80} className="border-t border-line pt-5">
              <Icon className="mb-3 size-5 text-accent" aria-hidden />
              <div className="font-semibold text-ink">{t}</div>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{d}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function FAQ() {
  const [open, setOpen] = useState<number | null>(0);
  const items = [
    {
      q: "Does it place real trades?",
      a: "No. Every AI trader trades its own paper book at live market prices, and no order reaches the exchange. It is research, not investment advice.",
    },
    {
      q: "What do the AI agents actually do?",
      a: "A Supervisor agent sends each question or task to a specialist: market data, technical, fundamentals and news, economics, predictions, risk, backtesting or recommendations. The agents read numbers computed in code and explain them; the paper traders act on fixed rules inside their risk limits.",
    },
    {
      q: "Does the AI make up the numbers?",
      a: "No. Prices, indicators, forecasts and P&L are computed in code and by the finance models. The AI agents read them, explain them and answer questions about them.",
    },
    {
      q: "How reliable are the forecasts?",
      a: "Each model is tested walk-forward against “the price stays the same”, and the results are shown as they are. A forecast only counts where its model beat that test.",
    },
    {
      q: "Where do the prices come from?",
      a: "Straight from the exchanges through Upstox: NSE, BSE, MCX and NSE currency futures, pushed tick by tick while the market is open. Indian markets only.",
    },
    {
      q: "Who can sign in?",
      a: "Only people the admin gives an account. The admin adds, edits, switches off and deletes accounts from the Users page, and a switched-off account cannot sign in.",
    },
    {
      q: "Will I have to enter my password again and again?",
      a: "No. Your sign-in renews itself in the background, so you stay signed in for up to 30 days unless you sign out or the admin switches your account off.",
    },
    {
      q: "Does it work on my phone?",
      a: "Yes. This page, the sign-in and every page of the dashboard fit phones, tablets and laptops, in light or dark mode.",
    },
  ];
  return (
    <section id="faq" className={section}>
      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <SectionHead
            layout="stack"
            eyebrow="FAQ"
            icon={CircleHelp}
            title={
              <>
                Questions, <Hl>answered</Hl>
              </>
            }
            lead="What the desk does, where its numbers come from and how accounts work."
          />
          <Reveal className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
                <Users className="size-4.5" aria-hidden />
              </span>
              <div className="leading-tight">
                <div className="text-sm font-semibold text-ink">Need an account?</div>
                <div className="mt-0.5 text-xs text-ink-2">Accounts are made by your admin.</div>
              </div>
            </div>
            <div className="mt-4">
              <SignInButton>I have an account: sign in</SignInButton>
            </div>
          </Reveal>
        </div>
        <div className="space-y-3">
          {items.map((it, i) => {
            const on = open === i;
            return (
              <Reveal key={it.q} delay={Math.min(i, 4) * 40} y={14}>
                <div className={cx("overflow-hidden rounded-2xl border bg-surface transition", on ? "border-accent/40 shadow-sm" : "border-line")}>
                  <button
                    type="button"
                    onClick={() => setOpen(on ? null : i)}
                    aria-expanded={on}
                    className="flex w-full items-center gap-4 px-4 py-4 text-left transition hover:bg-surface-2/50 sm:px-5"
                  >
                    <span className={cx("num w-6 shrink-0 text-xs font-semibold", on ? "text-accent" : "text-ink-3")}>{String(i + 1).padStart(2, "0")}</span>
                    <span className="flex-1 font-medium text-ink">{it.q}</span>
                    <span className={cx("grid size-7 shrink-0 place-items-center rounded-full border transition", on ? "rotate-45 border-accent/40 bg-accent-soft text-accent" : "border-line text-ink-2")}>
                      <Plus className="size-3.5" aria-hidden />
                    </span>
                  </button>
                  <div className={cx("grid transition-all duration-300", on ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
                    <div className="overflow-hidden">
                      <p className="px-4 pb-5 pl-14 text-sm leading-relaxed text-ink-2 sm:px-5 sm:pl-[60px]">{it.a}</p>
                    </div>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function CTA() {
  return (
    <section className="px-4 pb-16 sm:px-6 sm:pb-24">
      <Reveal className="relative isolate mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-br from-[#1b64be] via-[#164f99] to-[#0d3b73] px-5 py-14 text-center text-white shadow-2xl shadow-accent/20 sm:px-12 sm:py-20">
        <div
          className="pointer-events-none absolute inset-0 -z-10 opacity-20 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]"
          style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.25) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.25) 1px, transparent 1px)", backgroundSize: "40px 40px" }}
        />
        <div className="mi-glow pointer-events-none absolute -left-20 -top-20 -z-10 size-72 rounded-full bg-white/10 blur-3xl" />
        <div className="mi-glow pointer-events-none absolute -bottom-24 -right-16 -z-10 size-80 rounded-full bg-[#00b894]/20 blur-3xl" />
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.14em] text-white/90">
          <Sparkles className="size-3.5" aria-hidden />
          Your AI desk is waiting
        </span>
        <h2 className="mx-auto mt-5 max-w-3xl text-[1.9rem] font-semibold leading-tight tracking-tight sm:text-5xl">Live markets. Honest models. AI agents that show their work.</h2>
        <p className="mx-auto mt-4 max-w-xl text-sm text-white/75 sm:text-base">Sign in with the account your admin gave you, and the agents are already at work.</p>
        <div className="mx-auto mt-8 flex max-w-sm flex-col items-stretch gap-3 sm:max-w-none sm:flex-row sm:justify-center">
          <Link to={SIGN_IN} className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#0d3b73] shadow-lg transition hover:bg-white/90">
            Sign in to the desk <ArrowRight className="size-4" />
          </Link>
          <a href="#agents" className="inline-flex items-center justify-center gap-2 rounded-full border border-white/30 px-6 py-3 text-sm font-medium text-white transition hover:bg-white/10">
            <Bot className="size-4" />
            See how the agents trade
          </a>
        </div>
        <div className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-white/75">
          {["Paper trading only", "Numbers computed in code", "Works on every device"].map((t) => (
            <span key={t} className="inline-flex items-center gap-1.5">
              <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
              {t}
            </span>
          ))}
        </div>
      </Reveal>
    </section>
  );
}

function Footer() {
  const cols: { t: string; links: [string, string][] }[] = [
    { t: "Platform", links: [["#platform", "Overview"], ["#agents", "AI agents"], ["#desk", "Explainable trades"], ["#intelligence", "Intelligence layer"]] },
    { t: "Product", links: [["#capabilities", "Capabilities"], ["#use-cases", "Use cases"], ["#trust", "Safety"], ["#faq", "FAQ"]] },
  ];
  return (
    <footer className="border-t border-line bg-surface/60 px-4 pt-12 sm:px-6 sm:pt-16">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 pb-10 sm:grid-cols-3 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="col-span-2 sm:col-span-3 lg:col-span-1">
          <div className="flex items-center gap-2.5">
            <Logo />
            <span className="leading-tight">
              <span className="block text-sm font-semibold text-ink">Market Intelligence</span>
              <span className="block text-[11px] text-ink-3">Agentic AI · India</span>
            </span>
          </div>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-2">Agentic trading intelligence for NSE, BSE and MCX: AI agents, validated models and paper trading on live prices.</p>
        </div>
        {cols.map((c) => (
          <div key={c.t}>
            <div className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">{c.t}</div>
            <ul className="space-y-2.5 text-sm">
              {c.links.map(([href, label]) => (
                <li key={href}>
                  <a href={href} className="text-ink-2 transition hover:text-ink">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div>
          <div className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">Account</div>
          <ul className="space-y-2.5 text-sm">
            <li>
              <Link to={SIGN_IN} className="text-ink-2 transition hover:text-ink">
                Sign in
              </Link>
            </li>
            <li className="text-ink-3">Accounts are made by your admin</li>
          </ul>
        </div>
      </div>
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 border-t border-line py-6 text-xs text-ink-3 sm:flex-row">
        <span>Market Intelligence · Indian markets only</span>
        <span className="inline-flex items-center gap-1.5 text-center">
          <ShieldCheck className="size-3.5 shrink-0 text-up" aria-hidden />
          Paper trading only. Research, not investment advice.
        </span>
      </div>
    </footer>
  );
}

export default function Landing() {
  // Smooth jumps to the sections, only while the landing page is open.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.scrollBehavior;
    const title = document.title;
    if (!reducedMotion()) html.style.scrollBehavior = "smooth";
    document.title = "Market Intelligence · Agentic trading intelligence for Indian markets";
    return () => {
      html.style.scrollBehavior = before;
      document.title = title;
    };
  }, []);
  return (
    <div className="min-h-screen overflow-x-hidden bg-page text-ink">
      <Nav />
      <main>
        <Hero />
        <TickerTape />
        <PlatformStats />
        <AgentPipeline />
        <Desk />
        <IntelligenceLayer />
        <Consolidation />
        <Modules />
        <Coverage />
        <UseCases />
        <Trust />
        <FAQ />
        <CTA />
      </main>
      <Footer />
    </div>
  );
}
