// Where the backend is, and the dashboard sign-in: the sign-in page always comes first.
//
// Run with its own server (npm run dev / preview), the browser calls /api/... and that server only forwards the calls.
// Built as a static site with VITE_BACKEND_URL set (Render), the browser calls the backend directly. Either way it
// signs in: the admin (an account the backend made once from ADMIN_USERNAME / ADMIN_PASSWORD, its password then changed
// on the Profile page), everyone else with an account the admin made (Users page). The API key never reaches the browser.
//
// A sign-in gives an access token (4 hours, sent on every call) and a refresh token (30 days). The access token is
// renewed with the refresh token before it runs out (and whenever the backend refuses it), so nobody types the
// password again while their account stays active. Switched off, deleted or a new password: the refresh fails and the
// sign-in page comes back.

import { useSyncExternalStore } from "react";

const BACKEND_URL = ((import.meta.env.VITE_BACKEND_URL as string | undefined) || "").trim().replace(/\/+$/, "");

/** True when the page talks to the backend directly (a static site), false through the frontend's own server. */
export const DIRECT = Boolean(BACKEND_URL);

/** Prefix of every backend path: the frontend's own proxy, or the backend itself. */
export const API_BASE = DIRECT ? BACKEND_URL : "/api";

export type Me = { username: string; name: string; role: "admin" | "user" };

type Session = {
  access_token: string;
  access_expires_at: number;
  refresh_token: string;
  refresh_expires_at: number;
  user: Me;
};

const STORE = "mi-session";
const RENEW_BEFORE_MS = 5 * 60_000; // renew the access token this long before it runs out
const listeners = new Set<() => void>();

function valid(s: unknown): s is Session {
  const v = s as Session | null;
  return Boolean(
    v &&
      typeof v.access_token === "string" &&
      typeof v.refresh_token === "string" &&
      typeof v.access_expires_at === "number" &&
      typeof v.refresh_expires_at === "number" &&
      v.user &&
      typeof v.user.username === "string",
  );
}

function read(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || "null");
    if (valid(s) && s.refresh_expires_at * 1000 > Date.now()) return s;
  } catch {
    /* a broken entry counts as signed out */
  }
  return null;
}

let session: Session | null = read();
let renewTimer: number | undefined;

function notify() {
  listeners.forEach((l) => l());
}

function set(s: Session | null) {
  session = s;
  try {
    if (s) localStorage.setItem(STORE, JSON.stringify(s));
    else localStorage.removeItem(STORE);
  } catch {
    /* private mode: the sign-in lasts until the tab closes */
  }
  planRenewal();
  notify();
}

/** Renews the access token a little before it runs out, while the page is open. */
function planRenewal() {
  window.clearTimeout(renewTimer);
  if (!session) return;
  const wait = Math.max(5_000, session.access_expires_at * 1000 - Date.now() - RENEW_BEFORE_MS);
  renewTimer = window.setTimeout(() => void ensureFresh(true).catch(() => undefined), Math.min(wait, 2_147_000_000));
}

let renewing: Promise<boolean> | null = null;

/** Trades the refresh token for a new pair. False = the sign-in has ended (and the page is signed out). Throws when
 * the backend did not answer (the sign-in is kept: it may just be waking up). */
async function renew(): Promise<boolean> {
  const current = session;
  if (!current) return false;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: current.refresh_token }),
    });
  } catch {
    throw new Error("backend unreachable");
  }
  if (res.status === 401 || res.status === 403) {
    if (session === current) set(null);
    return false;
  }
  if (!res.ok) throw new Error(`refresh failed (${res.status})`);
  const body = (await res.json()) as Session;
  if (!valid(body)) throw new Error("refresh answer not understood");
  if (session === current || session?.refresh_token === current.refresh_token) set(body);
  return true;
}

/** Makes sure the access token is good for a while (or renews it now with force). One renewal at a time. */
export async function ensureFresh(force = false): Promise<boolean> {
  if (!session) return false;
  if (!force && session.access_expires_at * 1000 - Date.now() > 60_000) return true;
  if (!renewing) renewing = renew().finally(() => (renewing = null));
  return renewing;
}

if (typeof window !== "undefined") {
  // Another tab signed in, out, or renewed.
  window.addEventListener("storage", (e) => {
    if (e.key === STORE) {
      session = read();
      planRenewal();
      notify();
    }
  });
  // A laptop that slept past the renewal: renew as soon as the page is looked at again.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void ensureFresh().catch(() => undefined);
  });
  if (session) {
    planRenewal();
    // On opening the page: a fresh pair and the account's current name and role (or the sign-in page, when the admin
    // switched the account off meanwhile).
    void ensureFresh(true).catch(() => undefined);
  }
}

/** Headers that open the backend: the access token when signed in. */
export function authHeaders(): Record<string, string> {
  return session ? { Authorization: `Bearer ${session.access_token}` } : {};
}

/** A backend URL for EventSource, which cannot send headers: the access token rides in ?token=. */
export function withToken(url: string): string {
  if (!session) return url;
  return `${url}${url.includes("?") ? "&" : "?"}token=${encodeURIComponent(session.access_token)}`;
}

/** The backend refused the access token: renew it once. True = try the call again. */
export async function renewAfterRefusal(): Promise<boolean> {
  if (!session) return false;
  try {
    return await ensureFresh(true);
  } catch {
    return false;
  }
}

const WHERE_TO = "mi-after-sign-in";

/** Signed out on a dashboard address (a bookmark, or a sign-in that ran out): keep it for after the sign-in and show
 * the landing page at / instead. */
export function rememberWhereTo() {
  const { pathname, search, hash } = window.location;
  if (pathname === "/" || pathname === "/signin") return;
  try {
    sessionStorage.setItem(WHERE_TO, pathname + search + hash);
  } catch {
    /* private mode: after the sign-in, the overview */
  }
  window.history.replaceState(null, "", "/");
}

function takeWhereTo(): string {
  try {
    const to = sessionStorage.getItem(WHERE_TO);
    sessionStorage.removeItem(WHERE_TO);
    if (to && to.startsWith("/") && !to.startsWith("//")) return to;
  } catch {
    /* nothing kept */
  }
  return "/";
}

/** Signing out on purpose: back to the landing page at /, nothing kept for later. */
export function signOut() {
  try {
    sessionStorage.removeItem(WHERE_TO);
  } catch {
    /* nothing kept */
  }
  window.history.replaceState(null, "", "/");
  set(null);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useSignedIn(): boolean {
  return useSyncExternalStore(subscribe, () => session !== null);
}

/** Who is signed in. */
export function useMe(): Me | null {
  return useSyncExternalStore(subscribe, () => session?.user ?? null);
}

/** Until when this browser stays signed in (epoch seconds; the refresh token's end), 0 when signed out. */
export function useSignedInUntil(): number {
  return useSyncExternalStore(subscribe, () => session?.refresh_expires_at ?? 0);
}

/** The signed-in account, with its details, for the Profile page (GET /auth/me). */
export type Profile = Me & {
  via: "sign-in" | "key";
  account?: { active: boolean; created_at: string | null; last_login_at: string | null; password_changed_at: string | null };
};

export type AccountChange = { currentPassword: string; newPassword?: string; name?: string; username?: string };

/** The signed-in account changes itself (PUT /auth/me). This browser stays signed in with the fresh pair the backend
 * sends back; a new password signs every other browser out. Throws an Error with words a user can act on. */
export async function updateAccount(change: AccountChange): Promise<{ signedOutElsewhere: boolean }> {
  await ensureFresh().catch(() => undefined);
  const body: Record<string, string> = { current_password: change.currentPassword };
  if (change.newPassword) body.new_password = change.newPassword;
  if (change.name !== undefined) body.name = change.name;
  if (change.username !== undefined) body.username = change.username;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/me`, { method: "PUT", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify(body) });
  } catch {
    throw new Error("The backend did not answer. Try again in a moment.");
  }
  let out: Partial<Session> & { detail?: unknown; signed_out_elsewhere?: boolean } = {};
  try {
    out = await res.json();
  } catch {
    out = {};
  }
  const signedOutElsewhere = Boolean(out.signed_out_elsewhere);
  if (res.ok && valid(out)) {
    set({ access_token: out.access_token, access_expires_at: out.access_expires_at, refresh_token: out.refresh_token, refresh_expires_at: out.refresh_expires_at, user: out.user });
    return { signedOutElsewhere };
  }
  if (res.status === 401) throw new Error("Your sign-in has ended. Sign in again.");
  if (res.status === 404 || res.status === 405) throw new Error("The backend cannot change accounts yet (it is an older build). Push and deploy the backend, then try again.");
  if (res.status === 422) {
    const where = JSON.stringify(out.detail ?? "");
    if (where.includes("new_password")) throw new Error("The new password needs at least 8 characters.");
    if (where.includes("username")) throw new Error("A username is 3 to 40 letters, digits, dot, dash or underscore, with no spaces.");
    throw new Error("Check the fields and try again.");
  }
  throw new Error(typeof out.detail === "string" ? out.detail : `Saving failed (${res.status}). Try again.`);
}

/** Trades a username and password for the tokens. Throws an Error with words a user can act on. */
export async function signIn(username: string, password: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: username.trim(), password }),
    });
  } catch {
    throw new Error(
      DIRECT
        ? "The backend did not answer. A free Render backend that was asleep needs about a minute to wake: try again shortly."
        : "The frontend's server did not answer. Check that npm run dev is still running, then try again.",
    );
  }
  let body: Partial<Session> & { detail?: unknown } = {};
  try {
    body = await res.json();
  } catch {
    body = {};
  }
  if (!res.ok || !valid(body)) {
    if (res.status === 404) throw new Error("The backend has no sign-in yet (it is an older build). Push and deploy the backend, set ADMIN_USERNAME and ADMIN_PASSWORD on it, then try again.");
    if (res.status >= 500 && res.status !== 503 && typeof body.detail !== "string")
      throw new Error("The backend did not answer. A free Render backend that was asleep needs about a minute to wake: try again shortly.");
    if (res.status === 422) throw new Error("Enter your username and password.");
    throw new Error(typeof body.detail === "string" ? body.detail : `Sign-in failed (${res.status}). Try again.`);
  }
  // The dashboard opens where the person was going (or the overview), not at /signin.
  window.history.replaceState(null, "", takeWhereTo());
  set(body);
}
