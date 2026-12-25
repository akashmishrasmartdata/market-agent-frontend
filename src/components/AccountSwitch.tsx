// The dashboard's Demo / Real account switch (header), the dialog that guards Real, and the banner shown on Real.

import { CircleCheck, CircleX, FlaskConical, Landmark, ShieldAlert, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { account, refreshAccountMode, useAccountMode, type AccountState } from "../lib/account";
import { friendlyError } from "../lib/api";
import { useMe } from "../lib/auth";
import { useFeedback } from "./feedback";
import { Button, ErrorNote, Field, Loading, cx, inputClass } from "./ui";

/** The header's switch: the admin flips it; everyone else sees which account the dashboard is on. */
export function AccountSwitch() {
  const m = useAccountMode();
  const me = useMe();
  const isAdmin = me?.role === "admin";
  const { confirm, toast } = useFeedback();
  const [asking, setAsking] = useState(false);
  const real = m?.mode === "real";
  const warn = real && !m?.real_on;

  if (!isAdmin) {
    return (
      <span
        className={cx("hidden h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium sm:inline-flex", real ? "bg-down-soft text-down" : "bg-surface-2 text-ink-2")}
        title={real ? "The admin has the dashboard on the real Upstox account" : "Paper trading: nothing reaches a broker"}
      >
        {real ? <Landmark className="size-3.5" aria-hidden /> : <FlaskConical className="size-3.5" aria-hidden />}
        {real ? "Real account" : "Demo account"}
      </span>
    );
  }

  const toDemo = async () => {
    const ok = await confirm({
      title: "Switch to the demo account?",
      body: "New orders go back to paper trading. Positions already open at Upstox stay there with their stop losses; close them from the Upstox account page or the Upstox app.",
      confirmLabel: "Switch to demo",
    });
    if (!ok) return;
    try {
      await account.setMode("demo");
      await refreshAccountMode();
      toast("Demo account: everything trades on paper again.", "ok");
    } catch (e) {
      toast(friendlyError(e), "error");
    }
  };

  return (
    <>
      <div
        role="radiogroup"
        aria-label="Account"
        className={cx("flex h-8 shrink-0 items-center rounded-full border p-0.5 text-xs font-medium", warn ? "border-warn" : real ? "border-down" : "border-line", "bg-surface-2")}
      >
        <button
          role="radio"
          aria-checked={!real}
          onClick={() => real && void toDemo()}
          title="Demo account: paper trading, nothing reaches a broker"
          className={cx("flex h-7 items-center gap-1 rounded-full px-2.5 transition-colors", !real ? "bg-surface text-ink shadow-sm" : "text-ink-3 hover:text-ink")}
        >
          <FlaskConical className="size-3.5" aria-hidden />
          <span className="hidden sm:inline">Demo</span>
        </button>
        <button
          role="radio"
          aria-checked={real}
          onClick={() => !real && setAsking(true)}
          title={real ? (warn ? `Real account chosen, but: ${m?.problems.join("; ")}` : "Real account: orders reach your Upstox account") : "Switch to your real Upstox account"}
          className={cx("flex h-7 items-center gap-1 rounded-full px-2.5 transition-colors", real ? (warn ? "bg-warn text-white" : "bg-[var(--status-critical)] text-white") : "text-ink-3 hover:text-ink")}
        >
          <Landmark className="size-3.5" aria-hidden />
          <span className="hidden sm:inline">Real</span>
        </button>
      </div>
      {asking && <RealDialog onClose={() => setAsking(false)} />}
    </>
  );
}

/** Going Real: every check shown, then the typed phrase. */
export function RealDialog({ onClose }: { onClose: () => void }) {
  const [st, setSt] = useState<AccountState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast } = useFeedback();
  const nav = useNavigate();

  useEffect(() => {
    account.state().then(setSt, (e) => setErr(friendlyError(e)));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const checks = st
    ? [
        { ok: st.real_orders_enabled, text: "Real orders are allowed on this server", fix: "Set LIVE_TRADING_ENABLED=1 in the backend's Environment on Render, then deploy." },
        { ok: st.connected, text: st.connected ? `Upstox connected${st.session?.user_id ? ` (${st.session.user_id})` : ""}` : "Upstox connected today", fix: "Open the Upstox account page and press Connect Upstox (the sign-in ends every day at 3:30 IST)." },
        { ok: !st.kill_all, text: "The global kill switch is off", fix: "Release it in the Control room first." },
      ]
    : [];
  const ready = checks.length > 0 && checks.every((c) => c.ok);

  const go = async () => {
    setBusy(true);
    try {
      await account.setMode("real", phrase.trim());
      await refreshAccountMode();
      toast("Real account: your orders and the agents you allowed now use real money at Upstox.", "ok");
      onClose();
    } catch (e) {
      setErr(friendlyError(e));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="real-title" className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-line bg-surface p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-down-soft text-down">
              <ShieldAlert className="size-4.5" aria-hidden />
            </span>
            <div>
              <h2 id="real-title" className="text-base font-semibold text-ink">Switch to your real Upstox account?</h2>
              <p className="mt-0.5 text-sm text-ink-2">Real money. Read this once before you switch.</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-ink-2 hover:bg-surface-2" aria-label="Close" disabled={busy}>
            <X className="size-5" />
          </button>
        </div>

        <ul className="space-y-1.5 rounded-lg bg-surface-2 p-3 text-sm text-ink-2">
          <li>• Orders you place on the Upstox account page go to Upstox and use your real money.</li>
          <li>• An agent trades real money only if you set it to Upstox and allowed it on the Safety page, each with its own most-per-order limit. The others stay on paper.</li>
          <li>• Strategy trials, replays and research always stay on paper.</li>
          <li>• Upstox's sign-in ends every day at 3:30 IST. Until you connect again, nothing new reaches Upstox.</li>
          <li>• Upstox takes orders only from the static IP registered in your Upstox app. Orders from any other address are refused.</li>
        </ul>

        {!st && !err && <Loading label="Checking…" />}
        {st && (
          <ul className="space-y-2" aria-label="Checks">
            {checks.map((c) => (
              <li key={c.text} className="flex items-start gap-2 text-sm">
                {c.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-up" aria-hidden /> : <CircleX className="mt-0.5 size-4 shrink-0 text-down" aria-hidden />}
                <span>
                  <span className={c.ok ? "text-ink" : "font-medium text-ink"}>{c.text}</span>
                  {!c.ok && <span className="block text-xs text-ink-3">{c.fix}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {st && !st.connected && (
          <Button
            onClick={() => {
              onClose();
              nav("/account");
            }}
            icon={<Landmark className="size-4" />}
          >
            Open the Upstox account page
          </Button>
        )}
        {st && (
          <Field label={`Type "${st.real_phrase}" to confirm`}>
            <input
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              disabled={!ready}
              autoComplete="off"
              spellCheck={false}
              className={cx(inputClass, "font-mono")}
              placeholder={st.real_phrase}
            />
          </Field>
        )}
        {err && <ErrorNote message={err} />}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={busy}>
            Stay on demo
          </Button>
          <Button variant="danger" busy={busy} disabled={!ready || phrase.trim() !== st?.real_phrase} onClick={() => void go()} icon={<Landmark className="size-4" />}>
            Switch to real
          </Button>
        </div>
      </div>
    </div>
  );
}

/** A strip above every page while the dashboard is on the Real account (the admin only). */
export function AccountBanner() {
  const m = useAccountMode();
  const me = useMe();
  if (!m || m.mode !== "real" || me?.role !== "admin") return null;
  if (!m.real_on) {
    return (
      <div role="alert" className="mb-5 flex flex-wrap items-start gap-x-3 gap-y-1 rounded-xl bg-warn/15 px-4 py-2.5 text-sm text-ink">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
        <span className="min-w-0 flex-1">
          <b>Real account chosen, but nothing reaches Upstox now:</b> {m.problems.join("; ")}. Agents trade on paper until it is fixed.
        </span>
        <Link to="/account" className="font-medium text-accent hover:underline">
          Upstox account
        </Link>
      </div>
    );
  }
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-down-soft px-4 py-2.5 text-sm text-down">
      <Landmark className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <b>Real account.</b> Your orders, and the agents you allowed, use real money at Upstox.
      </span>
      <Link to="/account" className="font-medium underline-offset-2 hover:underline">
        Upstox account
      </Link>
    </div>
  );
}
