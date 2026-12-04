/**
 * Read models. Every number on screen is computed here from platform state;
 * nothing is typed in by hand. Results are cached per platform version.
 */
import { confusionAt, scoreAll } from '../engine/metrics';
import { DAY, HOUR } from '../engine/rng';
import type { Typology } from '../engine/types';
import { TEAM, type Alert, type Case, type Platform } from './platform';

/** Per platform cache: results are only reused for the same platform at the same version. */
const caches = new WeakMap<Platform, Map<string, { v: number; value: unknown }>>();
function memo<T>(p: Platform, key: string, fn: () => T, bucket = 0): T {
  const k = `${key}:${bucket}`;
  let cache = caches.get(p);
  if (!cache) { cache = new Map(); caches.set(p, cache); }
  const hit = cache.get(k);
  if (hit && hit.v === p.version) return hit.value as T;
  const value = fn();
  cache.set(k, { v: p.version, value });
  return value;
}

export const TYPOLOGY_COLOR: Record<Typology, string> = {
  impersonation: '#a78bfa',
  account_takeover: '#fb7185',
  mule: '#f59e0b',
  romance_investment: '#38bdf8',
  invoice_redirection: '#34d399',
  unusual_payment: '#94a3b8',
};

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function kpis(p: Platform, now: number) {
  return memo(p, 'kpis', () => {
    const cases = [...p.cases.values()];
    const open = cases.filter((c) => c.status !== 'closed');
    const closed7 = cases.filter((c) => c.closedAt && c.closedAt >= now - 7 * DAY);
    const alerts = [...p.alerts.values()];
    const heldNow = alerts.filter((a) => a.status === 'held').reduce((s, a) => s + a.amount, 0);
    const protected30 = alerts.filter((a) => a.status === 'blocked' && a.ts >= now - 30 * DAY).reduce((s, a) => s + a.amount, 0);
    const lostConfirmed = alerts.filter((a) => a.status === 'released' && p.cases.get(a.caseId)?.outcome && p.cases.get(a.caseId)?.outcome !== 'genuine').reduce((s, a) => s + a.amount, 0);
    const labelled7 = p.labelled().filter((r) => r.ts >= now - 7 * DAY);
    const labelled30 = p.labelled();
    const c7 = confusionAt(labelled7, p.config);
    const c30 = confusionAt(labelled30, p.config);
    const decided = closed7.map((c) => (c.closedAt! - c.createdAt) / 60000);
    const firstTouch = cases.filter((c) => c.firstActionAt && c.createdAt >= now - 7 * DAY).map((c) => (c.firstActionAt! - c.createdAt) / 60000);
    const closedAll = cases.filter((c) => c.status === 'closed');
    return {
      open: open.length,
      highWaiting: open.filter((c) => c.band === 'high' && !c.assignee).length,
      breaching: open.filter((c) => c.slaDueAt < now).length,
      awaitingApproval: open.filter((c) => c.status === 'awaiting_approval').length,
      medianDecisionMin: median(decided),
      medianFirstTouchMin: median(firstTouch),
      heldNow,
      protected30,
      lostConfirmed,
      paymentsScored24h: p.records.filter((r) => r.ts >= now - DAY).length,
      paymentsScored30d: p.records.length,
      alerts24h: alerts.filter((a) => a.ts >= now - DAY).length,
      fpr7: c7.fpr,
      disturbed7: c7.disturbedPer10k,
      recall30: c30.recall,
      valueRecall30: c30.valueRecall,
      precisionDecided: closedAll.length ? closedAll.filter((c) => c.outcome !== 'genuine').length / closedAll.length : 0,
      closed7: closed7.length,
    };
  }, Math.floor(now / 15000));
}

export function dailyAlerts(p: Platform, now: number, days = 30) {
  return memo(p, 'daily', () => {
    const start = now - days * DAY;
    const out = Array.from({ length: days }, (_, i) => {
      const d = new Date(start + (i + 1) * DAY);
      return { label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), values: {} as Record<string, number> };
    });
    for (const a of p.alerts.values()) {
      if (a.ts < start) continue;
      const i = Math.min(days - 1, Math.floor((a.ts - start) / DAY));
      out[i].values[a.typology] = (out[i].values[a.typology] ?? 0) + 1;
    }
    return out;
  }, Math.floor(now / 60000));
}

export function hourlyScored(p: Platform, now: number) {
  return memo(p, 'hourly', () => {
    const out = new Array(24).fill(0);
    for (const r of p.records) {
      if (r.ts < now - 24 * HOUR) continue;
      out[Math.min(23, Math.floor((r.ts - (now - 24 * HOUR)) / HOUR))]++;
    }
    return out;
  }, Math.floor(now / 60000));
}

export function workload(p: Platform, now: number) {
  return memo(p, 'workload', () => TEAM.map((u) => {
    const all = [...p.cases.values()];
    const mine = all.filter((c) => c.assignee === u.id);
    // Closed counts use the person who closed the case, the same definition as "Closed by me" on My desk.
    const closedBy = all.filter((c) => c.closedBy === u.id);
    return {
      user: u,
      open: mine.filter((c) => c.status !== 'closed').length,
      closed24: closedBy.filter((c) => c.closedAt && c.closedAt >= now - DAY).length,
      closed7: closedBy.filter((c) => c.closedAt && c.closedAt >= now - 7 * DAY).length,
    };
  }), Math.floor(now / 60000));
}

export function caseAlerts(p: Platform, c: Case): Alert[] {
  return c.alertIds.map((id) => p.alerts.get(id)!).sort((a, b) => a.ts - b.ts);
}

export function liveScores(p: Platform) {
  return memo(p, 'scores', () => scoreAll(p.labelled(), p.config));
}

export interface TimelineItem { ts: number; kind: 'payment' | 'in' | 'session' | 'event' | 'contact' | 'alert' | 'note'; title: string; detail?: string; tone?: 'high' | 'med' | 'low' | 'accent' | 'info'; ref?: string }

/** Everything that happened around the customer, merged from every source system. */
export function caseTimeline(p: Platform, c: Case): TimelineItem[] {
  const s = p.engine.store;
  const alerts = caseAlerts(p, c);
  const from = Math.min(...alerts.map((a) => a.ts)) - 3 * DAY;
  const to = Math.max(c.closedAt ?? 0, p.now(), ...alerts.map((a) => a.ts)) + 1;
  const items: TimelineItem[] = [];
  const alertByTx = new Map(alerts.map((a) => [a.txId, a]));
  for (const acc of s.accountsByCustomer.get(c.customerId) ?? []) {
    for (const t of s.txByAccount.get(acc.id) ?? []) {
      if (t.ts < from || t.ts > to || t.rail === 'CARD' || t.rail === 'DD') continue;
      const a = alertByTx.get(t.id);
      if (t.dir === 'out' && t.rail === 'FPS') {
        items.push({ ts: t.ts, kind: 'payment', title: `Faster Payment ${'£' + Math.round(t.amount).toLocaleString('en-GB')} to ${t.counterparty}`, detail: `Ref ${t.reference}${a ? ` · score ${a.score}` : ''}`, tone: a ? (a.band === 'high' ? 'high' : 'med') : 'low', ref: t.sessionId });
      } else if (t.dir === 'in') {
        items.push({ ts: t.ts, kind: 'in', title: `${t.rail === 'INTERNAL' ? 'Transfer in from' : 'Received from'} ${t.counterparty}: ${'£' + Math.round(t.amount).toLocaleString('en-GB')}`, detail: acc.kind === 'savings' ? 'Savings account' : undefined, tone: 'info' });
      } else if (t.rail === 'INTERNAL') {
        items.push({ ts: t.ts, kind: 'payment', title: `Transfer out ${'£' + Math.round(t.amount).toLocaleString('en-GB')} to own account`, detail: acc.kind === 'savings' ? 'From savings' : undefined, tone: 'info' });
      }
      if (t.sessionId && t.dir === 'out') {
        const ss = s.sessions.get(t.sessionId);
        if (ss) {
          const dev = s.devices.get(ss.deviceId);
          const flags = [ss.onCall && 'on a phone call', ss.remoteAccess && 'remote access tool running', ss.confirmDwellSec > 90 && `${ss.confirmDwellSec}s on confirm screen`].filter(Boolean).join(', ');
          items.push({ ts: ss.ts, kind: 'session', title: `${ss.channel === 'app' ? 'App' : 'Web'} session on ${dev?.label ?? 'unknown device'} in ${ss.city}`, detail: `${Math.round(ss.durationSec / 60)} min session${flags ? ` · ${flags}` : ''}`, tone: flags ? 'med' : undefined });
        }
      }
    }
  }
  for (const e of s.eventsByCustomer.get(c.customerId) ?? []) {
    if (e.ts < from || e.ts > to) continue;
    const risky = ['sim_swap', 'password_reset', 'new_device', 'payee_amended', 'limit_increase', 'login_new_location'].includes(e.kind);
    items.push({ ts: e.ts, kind: 'event', title: e.detail, tone: risky ? 'high' : 'accent' });
  }
  for (const n of s.contactsByCustomer.get(c.customerId) ?? []) {
    if (n.ts < from - 4 * DAY || n.ts > to) continue;
    items.push({ ts: n.ts, kind: 'contact', title: `${n.channel === 'phone' ? 'Call' : n.channel === 'chat' ? 'Chat' : 'Branch visit'} with contact centre`, detail: n.summary, tone: 'accent' });
  }
  for (const a of alerts) items.push({ ts: a.ts + 1, kind: 'alert', title: `KovaRisk alert ${a.id}: score ${a.score}, ${a.status === 'held' ? 'payment held' : a.status === 'blocked' ? 'payment blocked' : 'payment released'}`, detail: a.fired.slice(0, 3).map((f) => f.id).join(' · '), tone: a.band === 'high' ? 'high' : 'med' });
  for (const n of c.notes) items.push({ ts: n.ts, kind: 'note', title: n.kind === 'decision' ? 'Decision' : n.kind === 'contact' ? 'Customer contact' : n.kind === 'system' ? 'System' : 'Note', detail: n.text, tone: n.kind === 'decision' ? 'accent' : undefined });
  return items.sort((a, b) => b.ts - a.ts);
}

export interface NetNode { id: string; kind: 'customer' | 'mule' | 'external' | 'cashout'; label: string; caseId?: string; flagged: boolean; x: number; y: number; value: number }
export interface NetEdge { from: string; to: string; amount: number; count: number; fraud: boolean }

/** Money flow graph around alerted payments in the last 30 days, laid out with a small force simulation. */
export function network(p: Platform) {
  return memo(p, 'network', () => {
    const s = p.engine.store;
    const nodes = new Map<string, NetNode>();
    const edges = new Map<string, NetEdge>();
    const keyToAccount = new Map<string, { customerId: string }>();
    for (const a of s.accounts.values()) keyToAccount.set(`${a.sortCode}/${a.number}`, { customerId: a.customerId });
    const caseOf = (cid: string) => [...p.cases.values()].filter((c) => c.customerId === cid).sort((a, b) => b.createdAt - a.createdAt)[0]?.id;
    const addNode = (id: string, kind: NetNode['kind'], label: string, flagged: boolean, caseId?: string) => {
      const n = nodes.get(id);
      if (n) { n.flagged ||= flagged; n.value++; return n; }
      const nn: NetNode = { id, kind, label, caseId, flagged, x: 0, y: 0, value: 1 };
      nodes.set(id, nn);
      return nn;
    };
    const addEdge = (from: string, to: string, amount: number, fraud: boolean) => {
      const k = `${from}>${to}`;
      const e = edges.get(k) ?? { from, to, amount: 0, count: 0, fraud: false };
      e.amount += amount; e.count++; e.fraud ||= fraud;
      edges.set(k, e);
    };
    // Receiving keys with more than one paying customer, or linked to a flagged alert
    const benCustomers = new Map<string, Set<string>>();
    for (const a of p.alerts.values()) {
      if (!a.beneficiaryKey) continue;
      const set = benCustomers.get(a.beneficiaryKey) ?? new Set();
      set.add(a.customerId);
      benCustomers.set(a.beneficiaryKey, set);
    }
    for (const [key, custs] of benCustomers) {
      const internal = keyToAccount.get(key);
      const toId = internal ? `C:${internal.customerId}` : `K:${key}`;
      if (!internal && custs.size < 2) continue;
      const muleCust = internal ? s.customers.get(internal.customerId) : undefined;
      addNode(toId, internal ? 'mule' : 'external', internal ? muleCust!.name : `Account ••${key.slice(-4)}`, p.watchlist.has(key) || !!(internal && p.restricted.has(internal.customerId)), internal ? caseOf(internal.customerId) : undefined);
      for (const cid of custs) {
        const cust = s.customers.get(cid)!;
        addNode(`C:${cid}`, 'customer', cust.name, true, caseOf(cid));
        const amt = (s.outFpsByCustomer.get(cid) ?? []).filter((t) => t.beneficiaryKey === key).reduce((x, t) => x + t.amount, 0);
        addEdge(`C:${cid}`, toId, amt, true);
      }
    }
    // Mule accounts: inbound senders and cash out
    for (const a of p.alerts.values()) {
      if (a.typology !== 'mule') continue;
      const mid = `C:${a.customerId}`;
      const mule = s.customers.get(a.customerId)!;
      addNode(mid, 'mule', mule.name, true, a.caseId);
      nodes.get(mid)!.kind = 'mule';
      addNode(`K:${a.beneficiaryKey}`, 'cashout', a.payeeName, true);
      addEdge(mid, `K:${a.beneficiaryKey}`, a.amount, true);
      for (const acc of s.accountsByCustomer.get(a.customerId) ?? []) {
        for (const t of s.txByAccount.get(acc.id) ?? []) {
          if (t.dir !== 'in' || t.rail !== 'FPS' || !t.senderKey || t.linkedTxId) continue;
          const sid = `X:${t.senderKey}`;
          addNode(sid, 'external', t.counterparty, false);
          addEdge(sid, mid, t.amount, true);
        }
      }
    }
    layout([...nodes.values()], [...edges.values()]);
    return { nodes: [...nodes.values()], edges: [...edges.values()] };
  });
}

/** One cluster per connected component: the busiest account in the middle, its counterparties around it. */
function layout(nodes: NetNode[], edges: NetEdge[]) {
  const parent = new Map(nodes.map((n) => [n.id, n.id]));
  const find = (x: string): string => { const p = parent.get(x)!; if (p === x) return x; const r = find(p); parent.set(x, r); return r; };
  for (const e of edges) parent.set(find(e.from), find(e.to));
  const degree = new Map<string, number>();
  for (const e of edges) { degree.set(e.from, (degree.get(e.from) ?? 0) + 1); degree.set(e.to, (degree.get(e.to) ?? 0) + 1); }
  const groups = new Map<string, NetNode[]>();
  for (const n of nodes) { const r = find(n.id); groups.set(r, [...(groups.get(r) ?? []), n]); }
  const comps = [...groups.values()].sort((a, b) => b.length - a.length);
  const W = 1000;
  const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(comps.length))));
  const cell = W / cols;
  comps.forEach((comp, i) => {
    const cxx = (i % cols) * cell + cell / 2;
    const cyy = 46 + Math.floor(i / cols) * cell * 0.8 + cell * 0.38;
    const hub = comp.reduce((m, n) => ((degree.get(n.id) ?? 0) > (degree.get(m.id) ?? 0) ? n : m), comp[0]);
    hub.x = cxx; hub.y = cyy;
    const rest = comp.filter((n) => n !== hub).sort((a, b) => a.kind.localeCompare(b.kind));
    const r = Math.min(cell * 0.36, 34 + rest.length * 7);
    rest.forEach((n, k) => {
      const a = (k / Math.max(1, rest.length)) * Math.PI * 2 - Math.PI / 2;
      n.x = cxx + Math.cos(a) * r;
      n.y = cyy + Math.sin(a) * r;
    });
  });
}

export function networkHeight(nodes: NetNode[], edges: NetEdge[]) {
  void edges;
  return Math.max(320, Math.ceil(Math.max(...nodes.map((n) => n.y), 0) + 70));
}
