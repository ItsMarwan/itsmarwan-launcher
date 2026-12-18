const STORAGE_KEY = 'itsmarwan:auth-return-to';
const MAX_AGE_MS = 10 * 60 * 1000;

/** Only same-site, path-style destinations are allowed. Rejects `//host`, `/\host`, schemes and the
 *  login pages themselves (returning to /login after signing in would be pointless). */
export function sanitizeReturnTo(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  const path = value.trim();
  if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return null;
  if (/[\u0000-\u001f\\]/.test(path)) return null;
  if (path === '/login' || path.startsWith('/login/') || path.startsWith('/login?')) return null;
  return path.length > 500 ? null : path;
}

export function rememberReturnTo(path: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    const safe = sanitizeReturnTo(path);
    if (!safe) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ path: safe, at: Date.now() }));
  } catch {
    // Storage can be blocked (private mode); signing in still works, it just lands on the homepage.
  }
}

/** Reads and clears the remembered destination. Returns null if there is none, it expired, or it is unsafe. */
export function consumeReturnTo(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(STORAGE_KEY);
    const parsed = JSON.parse(raw) as { path?: unknown; at?: unknown };
    if (typeof parsed.path !== 'string' || typeof parsed.at !== 'number') return null;
    if (Date.now() - parsed.at > MAX_AGE_MS) return null;
    return sanitizeReturnTo(parsed.path);
  } catch {
    return null;
  }
}

/** True when a destination is waiting to be applied (does not clear it). */
export function hasPendingReturnTo(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}
