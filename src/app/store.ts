import { useEffect, useState, useSyncExternalStore } from 'react';
import { LIVE_MS, Platform, PermissionError, type Action } from './platform';

const KEY = 'kovarisk.session.v1';
const SEED = 2026;
const SESSION_MS = 45 * 60_000;

interface Saved { seed: number; start: number; log: Action[] }

function load(): Saved | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Saved;
    if (Date.now() - s.start > SESSION_MS) return null;
    return s;
  } catch {
    return null;
  }
}

let platform: Platform | null = null;
let ticks = 0;

export function getPlatform(): Platform {
  if (platform) return platform;
  const saved = load();
  const start = saved?.start ?? Math.floor(Date.now() / 60_000) * 60_000;
  platform = new Platform(saved?.seed ?? SEED, start);
  if (saved?.log.length) platform.replay(saved.log);
  ticks = platform.log.filter((a) => a.type === 'tick').length;
  return platform;
}

function persist() {
  if (!platform) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ seed: platform.seed, start: platform.sessionStart, log: platform.log } satisfies Saved));
  } catch { /* storage full or blocked: session still works in memory */ }
}

export function sessionEndsAt() {
  return (platform?.sessionStart ?? Date.now()) + SESSION_MS;
}

export function resetSession() {
  try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  platform = null;
  // Works for both builds: clean URLs on Vercel and the hash router inside an artifact.
  history.replaceState(null, '', HASH ? location.pathname + location.search + '#login' : '/login');
  location.reload();
}

type Dist<T> = T extends unknown ? Omit<T, 'at'> : never;
/** Run an action through the platform. Returns an error message instead of throwing. */
export function act(a: Dist<Action>, success?: string): string | null {
  const p = getPlatform();
  try {
    p.dispatch({ ...a, at: Date.now() } as Action);
    persist();
    if (success) toast(success, 'ok');
    return null;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    toast(msg, e instanceof PermissionError ? 'denied' : 'error');
    return msg;
  }
}

export function startLive() {
  const id = window.setInterval(() => {
    const p = getPlatform();
    if (!p.loggedIn || document.hidden) return;
    p.dispatch({ type: 'tick', at: Date.now(), n: ticks++ });
    persist();
  }, LIVE_MS);
  return () => window.clearInterval(id);
}

export function usePlatform(): Platform {
  const p = getPlatform();
  useSyncExternalStore((cb) => p.subscribe(cb), () => p.version);
  return p;
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

// ---------- router ----------
// Clean URLs on a normal host; hash URLs when the build is embedded in a sandboxed viewer.
declare const __HASH_ROUTER__: boolean;
const HASH = typeof __HASH_ROUTER__ !== 'undefined' && __HASH_ROUTER__;
const routeListeners = new Set<() => void>();
export const currentPath = () => (HASH ? '/' + location.hash.replace(/^#\/?/, '') : location.pathname + location.search);
export const hrefFor = (to: string) => (HASH ? '#' + to.replace(/^\//, '') : to);
export function navigate(to: string, replace = false) {
  if (to === currentPath()) return;
  if (HASH) {
    if (replace) history.replaceState(null, '', hrefFor(to)); else location.hash = hrefFor(to);
  } else if (replace) history.replaceState(null, '', to); else history.pushState(null, '', to);
  routeListeners.forEach((f) => f());
  window.scrollTo({ top: 0 });
}
window.addEventListener('popstate', () => routeListeners.forEach((f) => f()));
window.addEventListener('hashchange', () => routeListeners.forEach((f) => f()));
export function usePath() {
  return useSyncExternalStore((cb) => { routeListeners.add(cb); return () => routeListeners.delete(cb); }, currentPath);
}

// ---------- toasts ----------
export interface Toast { id: number; text: string; kind: 'ok' | 'error' | 'denied' | 'info' }
let toasts: Toast[] = [];
let toastId = 0;
const toastListeners = new Set<() => void>();
export function toast(text: string, kind: Toast['kind'] = 'info') {
  const t = { id: ++toastId, text, kind };
  toasts = [...toasts, t].slice(-4);
  toastListeners.forEach((f) => f());
  window.setTimeout(() => { toasts = toasts.filter((x) => x.id !== t.id); toastListeners.forEach((f) => f()); }, 4200);
}
export function useToasts() {
  return useSyncExternalStore((cb) => { toastListeners.add(cb); return () => toastListeners.delete(cb); }, () => toasts);
}

// ---------- theme ----------
export function setTheme(t: 'dark' | 'light') {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('kovarisk.theme', t); } catch { /* ignore */ }
}
