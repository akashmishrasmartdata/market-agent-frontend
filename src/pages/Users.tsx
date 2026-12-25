import { Check, Copy, Eye, EyeOff, Pencil, ShieldAlert, Trash2, UserPlus, Users as UsersIcon, WandSparkles, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useFeedback } from "../components/feedback";
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, PageHeader, Switch, cx, inputClass } from "../components/ui";
import { friendlyError } from "../lib/api";
import { useMe } from "../lib/auth";
import { ago, dateTime } from "../lib/format";
import { useApi } from "../lib/hooks";
import { MIN_PASSWORD, USERNAME_RULE, generatePassword, users, type DashboardUser } from "../lib/users";

/** The admin's page: who can sign in to the dashboard. Nobody else sees it (the menu hides it, the backend refuses). */
export default function Users() {
  const me = useMe();
  if (me?.role !== "admin") {
    return (
      <Card>
        <Empty title="Only the admin can manage users" icon={<ShieldAlert className="size-5" />}>
          Ask the admin to add, change or switch on an account.
        </Empty>
      </Card>
    );
  }
  return <UsersAdmin />;
}

function UsersAdmin() {
  const { toast, confirm } = useFeedback();
  const list = useApi(() => users.list(), []);
  const [editing, setEditing] = useState<DashboardUser | "new" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = list.data?.users ?? [];
  const label = (u: DashboardUser) => u.name || u.username;

  const setActive = async (u: DashboardUser, active: boolean) => {
    if (
      !active &&
      !(await confirm({
        title: `Switch off ${label(u)}?`,
        body: "They are signed out at once and cannot sign in until you switch them on again.",
        confirmLabel: "Switch off",
        danger: true,
      }))
    )
      return;
    setBusy(u.id);
    try {
      await users.update(u.id, { active });
      toast(active ? `${label(u)} can sign in now.` : `${label(u)} is switched off and signed out.`, "ok");
      list.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (u: DashboardUser) => {
    if (
      !(await confirm({
        title: `Delete ${label(u)}?`,
        body: `The account “${u.username}” is removed for good and signed out at once. To stop them only for a while, switch the account off instead.`,
        confirmLabel: "Delete",
        danger: true,
      }))
    )
      return;
    setBusy(u.id);
    try {
      await users.remove(u.id);
      toast(`${label(u)} is deleted.`, "ok");
      list.refresh();
    } catch (e) {
      toast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        subtitle="Who can sign in to this dashboard. Only active accounts can sign in. You, the admin, are the only one who sees this page; your own account is on your Profile."
        right={
          <Button variant="primary" icon={<UserPlus className="size-4" />} onClick={() => setEditing("new")}>
            New user
          </Button>
        }
      />
      <Card pad={false}>
        {list.loading && !list.data ? (
          <Loading className="py-16" />
        ) : list.error ? (
          <div className="p-5">
            <ErrorNote message={list.error} onRetry={list.reload} />
          </div>
        ) : rows.length === 0 ? (
          <Empty
            title="No users yet"
            icon={<UsersIcon className="size-5" />}
            action={
              <Button variant="primary" icon={<UserPlus className="size-4" />} onClick={() => setEditing("new")}>
                New user
              </Button>
            }
          >
            Add an account for each person who should open the dashboard. They sign in with the username and password you
            set here.
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs font-medium text-ink-3">
                  <th className="px-5 py-3 font-medium">Name</th>
                  <th className="px-3 py-3 font-medium">Username</th>
                  <th className="px-3 py-3 font-medium">Can sign in</th>
                  <th className="px-3 py-3 font-medium">Last sign-in</th>
                  <th className="px-3 py-3 font-medium">Added</th>
                  <th className="px-5 py-3 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id} className="border-b border-line last:border-0">
                    <td className="px-5 py-3 font-medium text-ink">{u.name || <span className="text-ink-3">No name</span>}</td>
                    <td className="px-3 py-3 font-mono text-[13px] text-ink-2">{u.username}</td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <Switch on={u.active} onChange={(v) => void setActive(u, v)} label={`${label(u)} can sign in`} disabled={busy === u.id} />
                        <Badge tone={u.active ? "up" : "neutral"}>{u.active ? "Active" : "Switched off"}</Badge>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-ink-2" title={u.last_login_at ? dateTime(u.last_login_at) : undefined}>
                      {u.last_login_at ? ago(u.last_login_at) : <span className="text-ink-3">Never</span>}
                    </td>
                    <td className="px-3 py-3 text-ink-2">{u.created_at ? dateTime(u.created_at) : "—"}</td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1.5">
                        <Button size="sm" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(u)} disabled={busy === u.id}>
                          Edit
                        </Button>
                        <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={() => void remove(u)} disabled={busy === u.id}>
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editing && (
        <UserForm
          user={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            toast(msg, "ok");
            list.refresh();
          }}
        />
      )}
    </div>
  );
}

function UserForm({ user, onClose, onSaved }: { user: DashboardUser | null; onClose: () => void; onSaved: (message: string) => void }) {
  const [name, setName] = useState(user?.name ?? "");
  const [username, setUsername] = useState(user?.username ?? "");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const { toast } = useFeedback();
  const [active, setActive] = useState(user?.active ?? true);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  const uname = username.trim();
  const usernameError = !uname ? "Enter a username." : !USERNAME_RULE.test(uname) ? "3 to 40 letters, digits, dot, dash or underscore; no spaces." : null;
  const passwordError = user
    ? password && password.length < MIN_PASSWORD
      ? `At least ${MIN_PASSWORD} characters, or leave it empty to keep the current one.`
      : null
    : password.length < MIN_PASSWORD
      ? `At least ${MIN_PASSWORD} characters.`
      : null;

  const generate = () => {
    setPassword(generatePassword());
    setShow(true);
    setCopied(false);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      toast("Password copied. Give it to them yourself.", "ok");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("This browser would not copy it. Select the password and copy it by hand.", "error");
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (usernameError || passwordError || busy) return;
    setBusy(true);
    setError(null);
    try {
      const who = name.trim() || uname;
      if (user) {
        const changes: { username?: string; name?: string; password?: string; active?: boolean } = {};
        if (uname.toLowerCase() !== user.username) changes.username = uname;
        if (name.trim() !== (user.name || "")) changes.name = name.trim();
        if (password) changes.password = password;
        if (active !== user.active) changes.active = active;
        if (Object.keys(changes).length === 0) {
          onClose();
          return;
        }
        await users.update(user.id, changes);
        onSaved(password || (changes.active === false) ? `${who} is saved and signed out of every browser.` : `${who} is saved.`);
      } else {
        await users.create({ username: uname, name: name.trim(), password, active });
        onSaved(active ? `${who} can sign in now as “${uname.toLowerCase()}”.` : `${who} is added, switched off.`);
      }
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-form-title"
        onSubmit={submit}
        className="w-full max-w-md space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="user-form-title" className="text-base font-semibold text-ink">
              {user ? `Edit ${user.name || user.username}` : "New user"}
            </h2>
            <p className="mt-0.5 text-sm text-ink-2">{user ? "Change what you need; the rest stays as it is." : "They sign in with this username and password."}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-ink-2 hover:bg-surface-2" aria-label="Close" disabled={busy}>
            <X className="size-5" />
          </button>
        </div>
        <Field label="Name" hint="Shown in the list and in the menu when they sign in.">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoFocus className={inputClass} placeholder="e.g. Ravi Kumar" />
        </Field>
        <Field label="Username" error={tried ? usernameError : null} hint="Letters, digits, dot, dash or underscore. Capitals do not matter.">
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            maxLength={40}
            autoCapitalize="none"
            spellCheck={false}
            autoComplete="off"
            className={cx(inputClass, "font-mono")}
            placeholder="e.g. ravi"
          />
        </Field>
        <Field
          label={user ? "New password" : "Password"}
          error={tried ? passwordError : null}
          hint={
            user
              ? "Leave empty to keep the current one, or press Generate. A new password signs them out of every browser."
              : `At least ${MIN_PASSWORD} characters. Type one or press Generate, then copy it and give it to them yourself.`
          }
        >
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <input
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setCopied(false);
                }}
                maxLength={200}
                autoComplete="new-password"
                spellCheck={false}
                className={cx(inputClass, password ? "pr-[4.25rem]" : "pr-10", show && password && "font-mono")}
              />
              <div className="absolute inset-y-0 right-0 flex items-center">
                {password && (
                  <button
                    type="button"
                    onClick={copy}
                    className="flex h-full w-8 items-center justify-center text-ink-3 hover:text-ink"
                    aria-label={copied ? "Password copied" : "Copy password"}
                    title={copied ? "Copied" : "Copy password"}
                  >
                    {copied ? <Check className="size-4 text-up" /> : <Copy className="size-4" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  className="flex h-full w-9 items-center justify-center text-ink-3 hover:text-ink"
                  aria-label={show ? "Hide password" : "Show password"}
                  title={show ? "Hide password" : "Show password"}
                >
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            <Button type="button" onClick={generate} icon={<WandSparkles className="size-4" />} title="Make a strong random password">
              Generate
            </Button>
          </div>
        </Field>
        <div className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2.5">
          <div>
            <div className="text-sm font-medium text-ink">Can sign in</div>
            <div className="text-xs text-ink-3">{active ? "Active: the account works." : "Switched off: sign-in is refused."}</div>
          </div>
          <Switch on={active} onChange={setActive} label="Can sign in" />
        </div>
        {error && <ErrorNote message={error} />}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" busy={busy}>
            {user ? "Save" : "Add user"}
          </Button>
        </div>
      </form>
    </div>
  );
}
