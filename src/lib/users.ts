// The dashboard's users (backend /v1/admin/users): the admin alone lists, adds, edits, switches on/off and deletes them.

import { http } from "./api";

export type DashboardUser = {
  id: string;
  username: string;
  name: string;
  active: boolean;
  last_login_at: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type UserChanges = { username?: string; name?: string; password?: string; active?: boolean };

export const users = {
  list: () => http.get<{ users: DashboardUser[] }>("/v1/admin/users"),
  create: (body: { username: string; name: string; password: string; active: boolean }) => http.post<DashboardUser>("/v1/admin/users", body),
  update: (id: string, changes: UserChanges) => http.put<DashboardUser>(`/v1/admin/users/${encodeURIComponent(id)}`, changes),
  remove: (id: string) => http.del(`/v1/admin/users/${encodeURIComponent(id)}`),
};

/** The backend's rule for a username: 3-40 letters, digits, dot, dash or underscore. */
export const USERNAME_RULE = /^[A-Za-z0-9._-]{3,40}$/;
export const MIN_PASSWORD = 8;

/** A strong random password for a new account, made in the browser with the crypto random source.
    It has a capital, a small letter, a digit and a symbol, and leaves out look-alike characters (0/O, 1/l/I). */
export function generatePassword(length = 14): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "@#$%&*!?-_"];
  const all = sets.join("");
  const size = Math.min(Math.max(length, MIN_PASSWORD), 64);
  // A random whole number below n (n at most 256), every value equally likely.
  const below = (n: number) => {
    const limit = 256 - (256 % n);
    const byte = new Uint8Array(1);
    do crypto.getRandomValues(byte);
    while (byte[0] >= limit);
    return byte[0] % n;
  };
  const pick = (from: string) => from[below(from.length)];
  const chars = [...sets.map(pick), ...Array.from({ length: size - sets.length }, () => pick(all))];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = below(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
