import "@fontsource/ibm-plex-sans/300.css";
import "@fontsource/ibm-plex-sans/300-italic.css";
import { Activity, AlertTriangle, ArrowLeft, ArrowRight, Brain, CandlestickChart, Check, Eye, EyeOff, Loader2, Moon, ShieldCheck, Sun, Target, Wallet } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { cx } from "../components/ui";
import { signIn } from "../lib/auth";
import { useTheme } from "../lib/hooks";

const input =
  "h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink placeholder:text-ink-3 transition focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent-soft sm:h-11 sm:text-sm";

/** The agents the desk runs, for the side panel (wide screens only). */
const TEAM = [
  { icon: CandlestickChart, t: "Technical agent", d: "Reads the charts on finished bars" },
  { icon: Target, t: "Prediction agent", d: "Counts forecasts only where models beat “no change”" },
  { icon: ShieldCheck, t: "Risk engine", d: "Limits, stops and the kill switch" },
  { icon: Wallet, t: "Paper trader", d: "Trades its own paper book on live prices" },
];

/** The sign-in page, reached from the landing page (same look and theme): the admin (the backend's ADMIN_USERNAME /
 * ADMIN_PASSWORD) or a user the admin made. After that the sign-in renews itself (lib/auth.ts). */
export default function SignIn() {
  const [theme, toggleTheme] = useTheme();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const title = document.title;
    document.title = "Sign in · Market Intelligence";
    return () => {
      document.title = title;
    };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(username, password);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const ready = Boolean(username.trim() && password);

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-page text-ink">
      <header className="relative z-10 border-b border-line bg-surface/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#1b64be] text-white">
              <Activity className="size-4.5" aria-hidden />
            </span>
            <span className="truncate text-sm font-semibold text-ink">Market Intelligence</span>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={toggleTheme}
              className="grid size-10 place-items-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink"
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
            >
              {theme === "dark" ? <Sun className="size-4.5" /> : <Moon className="size-4.5" />}
            </button>
            <Link to="/" className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-2 text-sm text-ink-2 transition hover:text-ink">
              <ArrowLeft className="size-4" />
              <span className="hidden min-[360px]:inline">Back to home</span>
              <span className="min-[360px]:hidden">Home</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[1fr_440px] lg:gap-16">
        {/* the desk's agents, beside the form on wide screens */}
        <section className="hidden lg:block" aria-label="About the desk">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-medium uppercase tracking-[0.14em] text-accent shadow-sm">
            <Brain className="size-3.5" aria-hidden />
            Agentic trading intelligence
          </span>
          <h2 className="mt-5 text-4xl font-semibold leading-tight tracking-tight text-ink xl:text-5xl">
            Your AI desk is <span className="bg-gradient-to-r from-accent via-s1 to-s3 bg-clip-text text-transparent">ready</span>.
          </h2>
          <p className="mt-4 max-w-md text-ink-2">A Supervisor agent and its specialists are watching NSE, BSE and MCX for you, with every number computed in code.</p>
          <ul className="mt-8 grid max-w-lg gap-3 sm:grid-cols-2">
            {TEAM.map((m) => (
              <li key={m.t} className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
                <span className="mb-3 grid size-9 place-items-center rounded-lg bg-accent-soft text-accent">
                  <m.icon className="size-4.5" aria-hidden />
                </span>
                <span className="block text-sm font-semibold text-ink">{m.t}</span>
                <span className="mt-1 block text-xs text-ink-2">{m.d}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="mx-auto w-full max-w-md lg:max-w-none">
          <div className="mb-7 text-center lg:text-left">
            <h1 className="text-[2.1rem] font-semibold leading-tight tracking-tight text-ink sm:text-5xl">
              Welcome <span className="bg-gradient-to-r from-accent via-s1 to-s3 bg-clip-text text-transparent">back</span>
            </h1>
            <p className="mt-3 text-sm text-ink-2">Sign in with the account your admin gave you.</p>
          </div>
          <form onSubmit={submit} className="space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-xl shadow-black/5 sm:p-7">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-ink-2">Username</span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                maxLength={40}
                className={input}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-ink-2">Password</span>
              <div className="relative">
                <input
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  maxLength={200}
                  className={cx(input, "pr-12")}
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-ink-3 transition hover:text-ink"
                  aria-label={show ? "Hide password" : "Show password"}
                  title={show ? "Hide password" : "Show password"}
                >
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </label>
            {error && (
              <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-down/30 bg-down-soft px-3.5 py-3 text-sm text-ink">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-down" aria-hidden />
                <span>{error}</span>
              </div>
            )}
            <button
              type="submit"
              disabled={!ready || busy}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-accent text-sm font-medium text-accent-ink shadow-lg shadow-accent/25 transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none sm:h-11"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              Sign in
              {!busy && <ArrowRight className="size-4" />}
            </button>
            <p className="text-center text-xs text-ink-3">No account? Ask your admin to make one for you.</p>
          </form>
          <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-ink-3 lg:justify-start">
            {["Stays signed in safely", "Paper trading only", "Research, not investment advice"].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5">
                <Check className="size-3.5 text-up" strokeWidth={2.5} aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </main>
      <div
        className="pointer-events-none absolute inset-0 -z-10 opacity-40 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)]"
        style={{ backgroundImage: "linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px)", backgroundSize: "48px 48px" }}
      />
      <div className="mi-float-a pointer-events-none absolute left-6 top-32 -z-10 size-40 rounded-full bg-accent-soft blur-3xl sm:left-10" />
      <div className="mi-float-b pointer-events-none absolute bottom-24 right-6 -z-10 size-48 rounded-full bg-up-soft blur-3xl sm:right-20" />
    </div>
  );
}
