import { CalendarClock, Eye, EyeOff, KeyRound, LogIn, LogOut, ShieldCheck, UserCog, UserRound } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useFeedback } from "../components/feedback";
import { Badge, Button, Card, CardHeader, ErrorNote, Field, Loading, Notice, PageHeader, cx, inputClass } from "../components/ui";
import { http } from "../lib/api";
import { signOut, updateAccount, useMe, useSignedInUntil, type Profile as ProfileData } from "../lib/auth";
import { ago, dateTime } from "../lib/format";
import { useApi } from "../lib/hooks";
import { MIN_PASSWORD, USERNAME_RULE } from "../lib/users";

/** The signed-in account's own page: the admin sees the admin's details, a user their own. Name and password are changed
 * here (the admin may also rename itself); a user's username stays the admin's to change. */
export default function Profile() {
  const me = useMe();
  const profile = useApi(() => http.get<ProfileData>("/auth/me"), [me?.username, me?.name]);
  const until = useSignedInUntil();
  const isAdmin = me?.role === "admin";
  const p = profile.data;
  const acc = p?.account;
  const name = p?.name || me?.name || "";
  const username = p?.username || me?.username || "";

  return (
    <>
      <PageHeader
        title="Profile"
        subtitle={isAdmin ? "Your admin account: its details, and where to change its name and password." : "Your account on this dashboard: its details, and where to change your name and password."}
        right={
          <Button variant="secondary" icon={<LogOut className="size-4" />} onClick={signOut}>
            Sign out
          </Button>
        }
      />
      {profile.error && !p && <ErrorNote message={profile.error} onRetry={profile.reload} className="mb-4" />}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="lg:row-span-2">
          <div className="flex flex-wrap items-center gap-4">
            <div className="grid size-14 shrink-0 place-items-center rounded-full bg-accent text-lg font-semibold text-accent-ink" aria-hidden>
              {initials(name || username)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-lg font-semibold text-ink">{name || username || "—"}</div>
              <div className="truncate font-mono text-sm text-ink-2">@{username}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge tone={isAdmin ? "accent" : "neutral"}>
                  {isAdmin ? <ShieldCheck className="size-3.5" /> : <UserRound className="size-3.5" />}
                  {isAdmin ? "Admin" : "User"}
                </Badge>
                {acc && <Badge tone={acc.active ? "up" : "down"}>{acc.active ? "Active" : "Switched off"}</Badge>}
              </div>
            </div>
          </div>

          {profile.loading && !p ? (
            <Loading className="mt-6" />
          ) : (
            <dl className="mt-6 divide-y divide-line border-t border-line">
              <Detail label="Name">{name || "—"}</Detail>
              <Detail label="Username">
                <span className="font-mono">{username}</span>
              </Detail>
              <Detail label="Role" hint={isAdmin ? "Manages who can sign in (Users page)" : "An account made by the admin"}>
                {isAdmin ? "Admin" : "User"}
              </Detail>
              <Detail label="Account made" icon={<CalendarClock className="size-3.5" />}>
                <When iso={acc?.created_at} />
              </Detail>
              <Detail label="Last sign-in" icon={<LogIn className="size-3.5" />}>
                <When iso={acc?.last_login_at} />
              </Detail>
              <Detail label="Password changed" icon={<KeyRound className="size-3.5" />}>
                <When iso={acc?.password_changed_at} />
              </Detail>
              <Detail label="This browser stays signed in until" hint="The sign-in renews itself every few hours; signing out ends it at once">
                {until ? dateTime(new Date(until * 1000).toISOString()) : "—"}
              </Detail>
            </dl>
          )}

          {isAdmin && (
            <Notice tone="accent" icon={<UserCog className="size-4 text-accent" />} className="mt-5">
              You decide who can sign in: add, edit, switch off or delete accounts on the{" "}
              <Link to="/users" className="font-medium text-accent underline">
                Users page
              </Link>
              .
            </Notice>
          )}
        </Card>

        <EditProfile key={`${username}|${name}`} isAdmin={isAdmin} name={name} username={username} onSaved={profile.reload} />
        <ChangePassword onSaved={profile.reload} />
      </div>
    </>
  );
}

function initials(s: string): string {
  const parts = s.trim().split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function Detail({ label, hint, icon, children }: { label: string; hint?: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
      <dt className="min-w-0 text-[13px] text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          {icon}
          {label}
        </span>
        {hint && <div className="text-xs text-ink-3">{hint}</div>}
      </dt>
      <dd className="text-sm font-medium text-ink sm:text-right">{children}</dd>
    </div>
  );
}

function When({ iso }: { iso: string | null | undefined }) {
  if (!iso) return <span className="text-ink-3">—</span>;
  return (
    <span title={dateTime(iso)}>
      {dateTime(iso)} <span className="font-normal text-ink-3">· {ago(iso)}</span>
    </span>
  );
}

function PasswordInput({ value, onChange, autoComplete, autoFocus }: { value: string; onChange: (v: string) => void; autoComplete: string; autoFocus?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} maxLength={200} autoComplete={autoComplete} autoFocus={autoFocus} className={cx(inputClass, "pr-10")} />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-ink-3 hover:text-ink"
        aria-label={show ? "Hide password" : "Show password"}
        title={show ? "Hide password" : "Show password"}
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function EditProfile({ isAdmin, name, username, onSaved }: { isAdmin: boolean; name: string; username: string; onSaved: () => void }) {
  const { toast } = useFeedback();
  const [newName, setNewName] = useState(name);
  const [newUsername, setNewUsername] = useState(username);
  const [current, setCurrent] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uname = newUsername.trim();
  const nameChanged = newName.trim() !== name;
  const usernameChanged = isAdmin && uname.toLowerCase() !== username;
  const usernameError = isAdmin && !USERNAME_RULE.test(uname) ? "3 to 40 letters, digits, dot, dash or underscore; no spaces." : null;
  const currentError = !current ? "Enter your current password to confirm." : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!nameChanged && !usernameChanged) {
      toast("Nothing to save: change the name" + (isAdmin ? " or the username" : "") + " first.", "info");
      return;
    }
    if (usernameError || currentError || busy) return;
    setBusy(true);
    setError(null);
    try {
      await updateAccount({ currentPassword: current, name: nameChanged ? newName.trim() : undefined, username: usernameChanged ? uname : undefined });
      toast(usernameChanged ? `Saved. Sign in as “${uname.toLowerCase()}” from now on.` : "Saved.", "ok");
      setCurrent("");
      setTried(false);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Name and username" subtitle={isAdmin ? "How you appear, and the name you sign in with." : "How you appear. Your username is set by the admin."} icon={<UserRound className="size-4" />} />
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={100} className={inputClass} placeholder="e.g. Akash Mishra" />
        </Field>
        <Field label="Username" error={tried ? usernameError : null} hint={isAdmin ? "Capitals do not matter. Your sessions stay signed in." : "Only the admin can change it."}>
          <input
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            maxLength={40}
            autoCapitalize="none"
            spellCheck={false}
            autoComplete="username"
            disabled={!isAdmin}
            className={cx(inputClass, "font-mono")}
          />
        </Field>
        <Field label="Current password" error={tried ? currentError : null} hint="Asked again so nobody else can change your account on an open screen.">
          <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" />
        </Field>
        {error && <ErrorNote message={error} />}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" busy={busy}>
            Save
          </Button>
        </div>
      </form>
    </Card>
  );
}

function ChangePassword({ onSaved }: { onSaved: () => void }) {
  const { toast } = useFeedback();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentError = !current ? "Enter your current password." : null;
  const nextError = next.length < MIN_PASSWORD ? `At least ${MIN_PASSWORD} characters.` : next === current ? "Choose a password different from the current one." : null;
  const againError = again !== next ? "The two new passwords are not the same." : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (currentError || nextError || againError || busy) return;
    setBusy(true);
    setError(null);
    try {
      await updateAccount({ currentPassword: current, newPassword: next });
      toast("Password changed. You stay signed in here; every other browser is signed out.", "ok");
      setCurrent("");
      setNext("");
      setAgain("");
      setTried(false);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Change password" subtitle="You stay signed in on this browser; every other browser is signed out." icon={<KeyRound className="size-4" />} />
      <form onSubmit={submit} className="space-y-4">
        <Field label="Current password" error={tried ? currentError : null}>
          <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" />
        </Field>
        <Field label="New password" error={tried ? nextError : null} hint={`At least ${MIN_PASSWORD} characters. A longer one is safer.`}>
          <PasswordInput value={next} onChange={setNext} autoComplete="new-password" />
        </Field>
        <Field label="New password again" error={tried ? againError : null}>
          <PasswordInput value={again} onChange={setAgain} autoComplete="new-password" />
        </Field>
        {error && <ErrorNote message={error} />}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" busy={busy} icon={<KeyRound className="size-4" />}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  );
}
