/**
 * Point in time feature store.
 *
 * Every feature for a payment is computed only from records with a timestamp
 * before that payment, so scores never use information from the future. The
 * store indexes a BankSnapshot and accepts new records as they arrive.
 */
import { DAY, HOUR, MIN } from './rng';
import type {
  Account, AccountEvent, BankSnapshot, ContactNote, Customer, Device, ID, Payee, Session, Transaction,
} from './types';

export interface Features {
  txId: ID;
  ts: number;
  customerId: ID;
  accountId: ID;
  amount: number;
  // payment behaviour
  typicalAmount: number;
  amountRatio: number;
  maxPriorAmount: number;
  priorPayments90d: number;
  paymentsToBeneficiaryBefore: number;
  firstToBeneficiaryDaysAgo: number;
  payeeAgeMin: number;
  payeeAmendedHoursAgo: number | null;
  structuringCount24h: number;
  velocity60m: number;
  balanceBefore: number;
  drainRatio: number;
  savingsSweep2h: number;
  // payee and receiving account
  payeeName: string;
  payeeKind: 'person' | 'business' | 'unknown';
  cop: 'match' | 'close' | 'no_match' | 'unknown';
  beneficiaryKey: string;
  beneficiaryAgeDays: number;
  watchlisted: boolean;
  beneficiaryFanIn7d: number;
  // session and account security
  deviceId: string;
  deviceAgeHours: number;
  remoteAccess: boolean;
  onCall: boolean;
  confirmDwellSec: number;
  sessionCity: string;
  homeCity: string;
  newLocation24h: boolean;
  passwordReset24h: boolean;
  simSwap48h: boolean;
  limitIncrease24h: boolean;
  // behaviour
  hourOfDay: number;
  unusualHour: boolean;
  daysSinceLastPayment: number;
  tenureMonths: number;
  // contact centre
  contactSafeAccount7d: string | null;
  contactInvestment30d: string | null;
  // receiving side (mule) signals for the paying account
  accountAgeDays: number;
  inbound60m: number;
  passThroughRatio: number;
  distinctSenders7d: number;
  escalatingSeries: boolean;
  cumulativeToPayee30d: number;
  payeeAddedDaysAgo: number;
}

const SAFE_RX = /safe account|security team|fraud (team|department)|police|protect (it|my money|funds)|move (money|funds|savings)|compromised/i;
const INVEST_RX = /invest|crypto|returns|trading platform|met online|partner .* abroad|medical bills/i;
const STRUCT_BANDS: [number, number][] = [[900, 1000], [4500, 5000], [9000, 10000]];

function upperBound<T extends { ts: number }>(arr: T[], ts: number): number {
  let lo = 0, hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].ts < ts) lo = mid + 1; else hi = mid;
  }
  return lo; // number of items strictly before ts
}

function insertSorted<T extends { ts: number }>(arr: T[], item: T) {
  if (!arr.length || arr[arr.length - 1].ts <= item.ts) arr.push(item);
  else arr.splice(upperBound(arr, item.ts + 1), 0, item);
}

function push<K, V extends { ts: number }>(m: Map<K, V[]>, k: K, v: V) {
  const a = m.get(k);
  if (a) insertSorted(a, v); else m.set(k, [v]);
}

export class FeatureStore {
  customers = new Map<ID, Customer>();
  accounts = new Map<ID, Account>();
  accountsByCustomer = new Map<ID, Account[]>();
  payees = new Map<ID, Payee>();
  sessions = new Map<ID, Session>();
  devices = new Map<string, Device>();
  txById = new Map<ID, Transaction>();
  txByAccount = new Map<ID, Transaction[]>();
  outFpsByCustomer = new Map<ID, Transaction[]>();
  fpsByBeneficiary = new Map<string, Transaction[]>();
  eventsByCustomer = new Map<ID, AccountEvent[]>();
  contactsByCustomer = new Map<ID, ContactNote[]>();
  private balanceCache = new Map<ID, number[]>();

  constructor(snap: BankSnapshot) {
    this.ingest(snap);
  }

  ingest(part: Partial<BankSnapshot>) {
    for (const c of part.customers ?? []) this.customers.set(c.id, c);
    for (const a of part.accounts ?? []) {
      this.accounts.set(a.id, a);
      const list = this.accountsByCustomer.get(a.customerId) ?? [];
      list.push(a);
      this.accountsByCustomer.set(a.customerId, list);
    }
    for (const p of part.payees ?? []) this.payees.set(p.id, p);
    for (const s of part.sessions ?? []) this.sessions.set(s.id, s);
    for (const d of part.devices ?? []) this.devices.set(d.id, d);
    for (const e of part.events ?? []) push(this.eventsByCustomer, e.customerId, e);
    for (const n of part.contacts ?? []) push(this.contactsByCustomer, n.customerId, n);
    for (const t of part.transactions ?? []) {
      this.txById.set(t.id, t);
      push(this.txByAccount, t.accountId, t);
      this.balanceCache.delete(t.accountId);
      if (t.dir === 'out' && t.rail === 'FPS') {
        push(this.outFpsByCustomer, t.customerId, t);
        if (t.beneficiaryKey) push(this.fpsByBeneficiary, t.beneficiaryKey, t);
      }
    }
  }

  /** Balance of an account immediately before `ts`. */
  balanceBefore(accountId: ID, ts: number): number {
    const txs = this.txByAccount.get(accountId) ?? [];
    let prefix = this.balanceCache.get(accountId);
    if (!prefix) {
      prefix = [this.accounts.get(accountId)?.openingBalance ?? 0];
      for (const t of txs) prefix.push(prefix[prefix.length - 1] + (t.dir === 'in' ? t.amount : -t.amount));
      this.balanceCache.set(accountId, prefix);
    }
    return Math.round(prefix[upperBound(txs, ts)] * 100) / 100;
  }

  private window<T extends { ts: number }>(arr: T[] | undefined, from: number, to: number): T[] {
    if (!arr) return [];
    return arr.slice(upperBound(arr, from), upperBound(arr, to));
  }

  compute(t: Transaction, watchlist: ReadonlySet<string>): Features {
    const T = t.ts;
    const cust = this.customers.get(t.customerId)!;
    const acct = this.accounts.get(t.accountId)!;
    const hist = this.window(this.outFpsByCustomer.get(t.customerId), -Infinity, T);
    const hist90 = hist.filter((h) => h.ts >= T - 90 * DAY);
    // Baseline excludes the payee being paid, so a scam series cannot inflate its own baseline.
    const amounts = hist90.filter((h) => h.beneficiaryKey !== t.beneficiaryKey).map((h) => h.amount).sort((a, b) => a - b);
    const p90 = amounts.length >= 3 ? amounts[Math.min(amounts.length - 1, Math.floor(amounts.length * 0.9))] : 150;
    const typical = Math.max(50, p90);
    const toBen = hist.filter((h) => h.beneficiaryKey && h.beneficiaryKey === t.beneficiaryKey);
    const payee = t.payeeId ? this.payees.get(t.payeeId) : undefined;
    const last24 = hist.filter((h) => h.ts >= T - DAY);
    const inBand = (a: number) => STRUCT_BANDS.some(([lo, hi]) => a >= lo && a < hi);
    const balance = this.balanceBefore(t.accountId, T);
    const acctTx = this.window(this.txByAccount.get(t.accountId), T - 2 * HOUR, T);
    const sweep = acctTx.filter((x) => x.dir === 'in' && x.rail === 'INTERNAL').reduce((a, x) => a + x.amount, 0);

    const benTx = this.window(this.fpsByBeneficiary.get(t.beneficiaryKey ?? ''), T - 7 * DAY, T);
    const fanIn = new Set(benTx.map((x) => x.customerId));
    fanIn.delete(t.customerId);

    const session = t.sessionId ? this.sessions.get(t.sessionId) : undefined;
    const device = session ? this.devices.get(session.deviceId) : undefined;
    const ev = this.eventsByCustomer.get(t.customerId);
    const ev24 = this.window(ev, T - DAY, T);
    const ev48 = this.window(ev, T - 2 * DAY, T);
    const contacts7 = this.window(this.contactsByCustomer.get(t.customerId), T - 7 * DAY, T);
    const contacts30 = this.window(this.contactsByCustomer.get(t.customerId), T - 30 * DAY, T);
    const safe = contacts7.find((c) => SAFE_RX.test(c.summary));
    const invest = contacts30.find((c) => INVEST_RX.test(c.summary));

    const hour = new Date(T).getUTCHours();
    const hourSeen = hist.some((h) => {
      const hh = new Date(h.ts).getUTCHours();
      return Math.min(Math.abs(hh - hour), 24 - Math.abs(hh - hour)) <= 1;
    });

    const inbound = this.window(this.txByAccount.get(t.accountId), T - 60 * MIN, T)
      .filter((x) => x.dir === 'in' && x.rail === 'FPS' && x.senderKey !== 'EMPLOYER');
    const inbound60 = inbound.reduce((a, x) => a + x.amount, 0);
    const senders7 = new Set(this.window(this.txByAccount.get(t.accountId), T - 7 * DAY, T)
      .filter((x) => x.dir === 'in' && x.rail === 'FPS' && x.senderKey && x.senderKey !== 'EMPLOYER').map((x) => x.senderKey));

    const prevToBen = toBen.map((x) => x.amount);
    const payeeRecent = !!payee && T - payee.addedAt < 30 * DAY;
    const escalating = payeeRecent && prevToBen.length >= 1 && prevToBen.every((a, i) => i === 0 || a >= prevToBen[i - 1]) && t.amount > prevToBen[prevToBen.length - 1] * 1.3;

    return {
      txId: t.id, ts: T, customerId: t.customerId, accountId: t.accountId, amount: t.amount,
      typicalAmount: Math.round(typical * 100) / 100,
      amountRatio: Math.round((t.amount / typical) * 100) / 100,
      maxPriorAmount: Math.max(0, ...hist90.map((h) => h.amount)),
      priorPayments90d: hist90.length,
      paymentsToBeneficiaryBefore: toBen.length,
      firstToBeneficiaryDaysAgo: toBen.length ? (T - toBen[0].ts) / DAY : 0,
      payeeAgeMin: payee ? Math.max(0, (T - payee.addedAt) / MIN) : 0,
      payeeAmendedHoursAgo: payee?.amendedAt && payee.amendedAt < T ? (T - payee.amendedAt) / HOUR : null,
      structuringCount24h: [...last24, t].filter((x) => inBand(x.amount)).length,
      velocity60m: hist.filter((h) => h.ts >= T - 60 * MIN).length,
      balanceBefore: balance,
      drainRatio: balance > 0 ? Math.min(1, t.amount / balance) : 1,
      savingsSweep2h: sweep,
      payeeName: payee?.name ?? t.counterparty,
      payeeKind: payee?.kind ?? 'unknown',
      cop: payee?.cop ?? 'unknown',
      beneficiaryKey: t.beneficiaryKey ?? '',
      beneficiaryAgeDays: payee ? (T - payee.beneficiaryOpenedAt) / DAY : 9999,
      watchlisted: !!t.beneficiaryKey && watchlist.has(t.beneficiaryKey),
      beneficiaryFanIn7d: fanIn.size,
      deviceId: device?.id ?? 'unknown',
      deviceAgeHours: device ? (T - device.firstSeen) / HOUR : 0,
      remoteAccess: !!session?.remoteAccess,
      onCall: !!session?.onCall,
      confirmDwellSec: session?.confirmDwellSec ?? 0,
      sessionCity: session?.city ?? cust.city,
      homeCity: cust.city,
      newLocation24h: ev24.some((e) => e.kind === 'login_new_location') || (!!session && session.city !== cust.city),
      passwordReset24h: ev24.some((e) => e.kind === 'password_reset'),
      simSwap48h: ev48.some((e) => e.kind === 'sim_swap'),
      limitIncrease24h: ev24.some((e) => e.kind === 'limit_increase'),
      hourOfDay: hour,
      unusualHour: hist.length >= 8 && !hourSeen,
      daysSinceLastPayment: hist.length ? (T - hist[hist.length - 1].ts) / DAY : (T - acct.openedAt) / DAY,
      tenureMonths: Math.floor((T - cust.joinedAt) / (30 * DAY)),
      contactSafeAccount7d: safe?.summary ?? null,
      contactInvestment30d: invest?.summary ?? null,
      accountAgeDays: (T - acct.openedAt) / DAY,
      inbound60m: inbound60,
      passThroughRatio: inbound60 > 0 ? t.amount / inbound60 : 0,
      distinctSenders7d: senders7.size,
      escalatingSeries: escalating,
      cumulativeToPayee30d: toBen.filter((x) => x.ts >= T - 30 * DAY).reduce((a, x) => a + x.amount, t.amount),
      payeeAddedDaysAgo: payee ? (T - payee.addedAt) / DAY : 9999,
    };
  }
}

/** Number of computed signals per payment (excluding identifiers). */
export const FEATURE_COUNT = 45;
