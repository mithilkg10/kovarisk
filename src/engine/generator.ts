/**
 * Seeded synthetic bank for Larkfield Bank (fictional).
 *
 * Builds 90 days of ordinary customer behaviour, then plants labelled fraud and
 * genuine but unusual scenarios in the last 30 days. Ground truth goes into a
 * separate Truth map that the engine never reads.
 */
import { Rng, MIN, HOUR, DAY } from './rng';
import {
  AGE_BANDS, REGIONS,
  type Account, type AccountEvent, type AgeBand, type BankSnapshot, type ContactNote, type Customer,
  type Device, type ID, type Millis, type Payee, type Region, type Session, type Transaction, type Truth,
  type TruthLabel,
} from './types';

const FIRST = ['Olivia','Amelia','Isla','Ava','Mia','Grace','Freya','Lily','Emily','Sophie','Ella','Chloe','Hannah','Priya','Aisha','Fatima','Zara','Niamh','Megan','Ruth','Margaret','Patricia','Susan','Linda','Jean','Eileen','Brenda','Carol','Jack','Oliver','Harry','George','Noah','Charlie','Jacob','Thomas','Oscar','William','James','Mohammed','Arjun','Ravi','Tariq','Kwame','Daniel','David','Peter','Michael','Robert','Graham','Keith','Barry','Stuart','Callum','Ewan','Rhys','Owen','Liam','Connor','Kofi','Wei','Hiro','Mateo','Luca','Ibrahim','Yusuf','Samir','Anil','Deepa','Kiran'];
const LAST = ['Smith','Jones','Taylor','Brown','Williams','Wilson','Johnson','Davies','Patel','Robinson','Wright','Thompson','Evans','Walker','White','Roberts','Green','Hall','Wood','Jackson','Clarke','Khan','Ahmed','Singh','Hughes','Edwards','Lewis','Hill','Moore','Clark','Harrison','Scott','Young','Morris','Hussain','Begum','Murphy','Kelly','Campbell','Stewart','Okafor','Mensah','Chen','Nowak','Kowalski','Rossi','Fraser','Reid','Bell','Price'];
const BUSINESS = ['Brightwater Joinery','Kestrel Print Works','Halden Logistics','Oakfield Dental','Marlow Coffee Roasters','Peakline Engineering','Saffron Lane Catering','Fernhill Garden Centre','Redbrook Plumbing','Cobalt Studio','Tamsin Florals','Northvale Autos','Pinecrest Pharmacy','Arden Tiles','Linnet Bakery','Thornbury Electrical','Quayside Fitness','Elmstead Builders','Wrenfield Accountants','Bramble IT Services'];
const SUPPLIERS = ['Ashby Wholesale','Delta Packaging','Greystone Timber','Morland Foods','Vantage Office Supply','Crossway Fuels','Lumen Lighting','Harbourside Freight','Calder Steel','Riverside Paper','Summit Hardware','Orchard Produce'];
const MERCHANTS = ['Tesco Express','Sainsbury’s','Pret','Costa','Boots','Amazon','Trainline','Uber','Deliveroo','Shell','Greggs','Waitrose','Argos','Netflix','Spotify','TfL'];
const BILLS: [string, number][] = [['British Gas', 85], ['Thames Water', 38], ['Council Tax', 165], ['EE Mobile', 32], ['Sky Broadband', 45], ['Aviva Insurance', 42], ['TV Licence', 14]];
const BANKS = ['Harbour Bank', 'Pennine Savings', 'Meridian Bank', 'Atlas Mutual', 'Corvid Digital', 'Swiftly EMI'];
const CITY: Record<Region, string[]> = {
  London: ['London'], 'South East': ['Brighton', 'Reading', 'Oxford'], 'South West': ['Bristol', 'Exeter', 'Plymouth'],
  'West Midlands': ['Birmingham', 'Coventry', 'Wolverhampton'], 'East Midlands': ['Nottingham', 'Leicester', 'Derby'],
  'North West': ['Manchester', 'Liverpool', 'Preston'], 'North East': ['Newcastle', 'Sunderland', 'Durham'],
  Yorkshire: ['Leeds', 'Sheffield', 'York'], 'East of England': ['Cambridge', 'Norwich', 'Ipswich'],
  Scotland: ['Glasgow', 'Edinburgh', 'Aberdeen'], Wales: ['Cardiff', 'Swansea', 'Newport'], 'Northern Ireland': ['Belfast', 'Derry'],
};
const FAR_CITIES = ['Lagos', 'Bucharest', 'Dubai', 'Kuala Lumpur', 'Riga', 'Sofia'];

export interface ScenarioRecord {
  id: string;
  kind: TruthLabel['scenario'];
  title: string;
  customerIds: ID[];
  txIds: ID[];
  startTs: Millis;
}

export interface GeneratedBank {
  builder: WorldBuilder;
  snapshot: BankSnapshot;
  truth: Truth;
  scenarios: ScenarioRecord[];
  now: Millis;
  windowStart: Millis;
}

interface Profile {
  salary: number;
  payday: number;
  rent: number;
  bills: [string, number][];
  cardPerDay: number;
  fpsPerDay: number;
  hourCentre: number;
  known: Payee[];
  device: Device;
  payroll?: Payee;
}

/** Mutable world used by the generator and by live scenario injection. */
export class WorldBuilder {
  snap: BankSnapshot = { customers: [], accounts: [], payees: [], transactions: [], sessions: [], events: [], contacts: [], devices: [] };
  truth: Truth = new Map();
  scenarios: ScenarioRecord[] = [];
  private seq: Record<string, number> = {};
  accountsByCustomer = new Map<ID, Account[]>();
  devicesByCustomer = new Map<ID, Device[]>();
  profiles = new Map<ID, Profile>();
  constructor(public rng: Rng, public now: Millis, public windowStart: Millis) {}

  id(prefix: string, start = 1000): string {
    const n = (this.seq[prefix] ?? start) + 1;
    this.seq[prefix] = n;
    return `${prefix}${n}`;
  }
  /** Reset the id counters after loading data from elsewhere. */
  setSeq(prefix: string, n: number) {
    this.seq[prefix] = Math.max(this.seq[prefix] ?? 0, n);
  }
  sortCode(): string {
    const r = this.rng;
    return `${r.int(10, 99)} ${r.int(10, 99)} ${r.int(10, 99)}`;
  }
  acctNo(): string {
    return String(this.rng.int(10000000, 99999999));
  }
  key(): string {
    return `${this.sortCode()}/${this.acctNo()}`;
  }
  personName(): string {
    return `${this.rng.pick(FIRST)} ${this.rng.pick(LAST)}`;
  }
  current(c: ID): Account {
    const list = this.accountsByCustomer.get(c)!;
    return list.find((a) => a.kind !== 'savings')!;
  }
  savings(c: ID): Account | undefined {
    return this.accountsByCustomer.get(c)!.find((a) => a.kind === 'savings');
  }
  accountKey(a: Account) {
    return `${a.sortCode}/${a.number}`;
  }
  addTx(t: Omit<Transaction, 'id'>, label?: TruthLabel): Transaction {
    const tx: Transaction = { id: this.id('T', 100000), ...t, amount: Math.round(t.amount * 100) / 100 };
    this.snap.transactions.push(tx);
    if (label) this.truth.set(tx.id, label);
    return tx;
  }
  addSession(s: Omit<Session, 'id'>): Session {
    const ss: Session = { id: this.id('S', 300000), ...s };
    this.snap.sessions.push(ss);
    return ss;
  }
  addEvent(e: Omit<AccountEvent, 'id'>): AccountEvent {
    const ev: AccountEvent = { id: this.id('E', 500000), ...e };
    this.snap.events.push(ev);
    return ev;
  }
  addContact(n: Omit<ContactNote, 'id'>): ContactNote {
    const cn: ContactNote = { id: this.id('N', 700000), ...n };
    this.snap.contacts.push(cn);
    return cn;
  }
  addPayee(p: Omit<Payee, 'id'>): Payee {
    const py: Payee = { id: this.id('P', 200000), ...p };
    this.snap.payees.push(py);
    return py;
  }
  addDevice(customerId: ID, firstSeen: Millis, label: string): Device {
    const d: Device = { id: this.id('D', 900000), customerId, firstSeen, label };
    this.snap.devices.push(d);
    const list = this.devicesByCustomer.get(customerId) ?? [];
    list.push(d);
    this.devicesByCustomer.set(customerId, list);
    return d;
  }
  /** Balance of an account at a point in time, from its opening balance and transactions. */
  balanceAt(accountId: ID, ts: Millis): number {
    const a = this.snap.accounts.find((x) => x.id === accountId)!;
    let b = a.openingBalance;
    for (const t of this.snap.transactions) {
      if (t.accountId !== accountId || t.ts >= ts) continue;
      b += t.dir === 'in' ? t.amount : -t.amount;
    }
    return Math.round(b * 100) / 100;
  }
  homeCity(c: ID) {
    return this.snap.customers.find((x) => x.id === c)!.city;
  }
  /** A push payment with its app session. */
  pay(opts: {
    customerId: ID; account: Account; payee: Payee; amount: number; ts: Millis; reference: string;
    device?: string; city?: string; onCall?: boolean; remote?: boolean; dwell?: number; duration?: number;
    label?: TruthLabel; internalTo?: Account;
  }): Transaction {
    const r = this.rng;
    const dev = opts.device ?? this.devicesByCustomer.get(opts.customerId)![0].id;
    const s = this.addSession({
      customerId: opts.customerId, ts: opts.ts - (opts.duration ?? r.int(40, 180)) * 1000, deviceId: dev,
      channel: r.chance(0.85) ? 'app' : 'web', city: opts.city ?? this.homeCity(opts.customerId),
      durationSec: opts.duration ?? r.int(40, 180), confirmDwellSec: opts.dwell ?? r.int(3, 22),
      remoteAccess: !!opts.remote, onCall: !!opts.onCall,
    });
    const tx = this.addTx({
      ts: opts.ts, accountId: opts.account.id, customerId: opts.customerId, dir: 'out', rail: 'FPS', amount: opts.amount,
      counterparty: opts.payee.name, reference: opts.reference, payeeId: opts.payee.id, beneficiaryKey: opts.payee.beneficiaryKey,
      sessionId: s.id,
    }, opts.label ?? { fraud: false, scenario: 'background' });
    if (opts.internalTo) {
      const inbound = this.addTx({
        ts: opts.ts, accountId: opts.internalTo.id, customerId: opts.internalTo.customerId, dir: 'in', rail: 'FPS',
        amount: opts.amount, counterparty: this.snap.customers.find((c) => c.id === opts.customerId)!.name,
        reference: opts.reference, senderKey: this.accountKey(opts.account), linkedTxId: tx.id,
      });
      tx.linkedTxId = inbound.id;
    }
    return tx;
  }
  sortAll() {
    const by = (a: { ts: number }, b: { ts: number }) => a.ts - b.ts;
    this.snap.transactions.sort(by);
    this.snap.sessions.sort(by);
    this.snap.events.sort(by);
    this.snap.contacts.sort(by);
  }
}

function ageWeighted(r: Rng, weights: number[]): AgeBand {
  return r.weighted(AGE_BANDS.map((b, i) => [b, weights[i]] as [AgeBand, number]));
}

function recentTs(r: Rng, now: Millis): Millis {
  // A fifth of planted activity lands in the last 6 hours so the live queue is busy.
  const x = r.next();
  if (x < 0.15) return now - r.int(10 * MIN, 8 * HOUR);
  if (x < 0.25) return now - r.int(8 * HOUR, 46 * HOUR);
  return now - r.int(2 * DAY, 29 * DAY);
}

/** Move a timestamp to daytime (09:00 to 19:59) on the same day, never into the future. */
function daytime(r: Rng, ts: Millis, now: Millis): Millis {
  const d = ts - (ts % DAY);
  let out = d + r.int(9, 19) * HOUR + r.int(0, 59) * MIN;
  if (out > now) out = Math.min(now - r.int(5, 40) * MIN, out - DAY);
  return out;
}

function dayHour(r: Rng, centre: number) {
  const h = Math.min(22, Math.max(7, Math.round(centre + r.float(-4, 4))));
  return h * HOUR + r.int(0, 59) * MIN;
}

export { FIRST, LAST, BANKS, FAR_CITIES };

export function generateBank(seed = 2026, now: Millis = Date.now()): GeneratedBank {
  const rng = new Rng(seed);
  const windowStart = now - 90 * DAY;
  const w = new WorldBuilder(rng, now, windowStart);
  const midnight = (ts: Millis) => ts - (ts % DAY);

  // 1. Customers, accounts, devices, saved payees
  const makeCustomer = (segment: 'personal' | 'business', opts: { mule?: boolean } = {}): Customer => {
    const region = rng.pick(REGIONS);
    const ageBand = opts.mule ? rng.pick(['18 to 24', '25 to 34'] as const) : ageWeighted(rng, [10, 19, 26, 21, 13, 11]);
    const tenureMonths = opts.mule ? rng.int(1, 2) : rng.weighted([[rng.int(3, 24), 30], [rng.int(25, 120), 45], [rng.int(121, 360), 25]]);
    const name = segment === 'business' ? rng.pick(BUSINESS) + (rng.chance(0.5) ? ' Ltd' : '') : w.personName();
    const c: Customer = {
      id: w.id('C', 10000), name, ageBand, region, city: rng.pick(CITY[region]), segment,
      joinedAt: now - tenureMonths * 30 * DAY - rng.int(0, 20) * DAY,
      email: `${name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/\.+$/, '')}@mail.example`,
      phone: `07${rng.int(100, 999)} ${rng.int(100000, 999999)}`,
      postcode: `${rng.pick(['B', 'CV', 'M', 'LS', 'BS', 'E', 'N', 'G', 'EH', 'CF', 'NE', 'NG'])}${rng.int(1, 28)} ${rng.int(1, 9)}${rng.pick(['AB', 'DF', 'HJ', 'LN', 'PQ', 'RT', 'WX'])}`,
    };
    w.snap.customers.push(c);
    const accts: Account[] = [];
    const sc = `40 ${rng.int(10, 99)} ${rng.int(10, 99)}`;
    const opened = c.joinedAt + rng.int(0, 5) * DAY;
    if (segment === 'business') {
      accts.push({ id: w.id('A', 20000), customerId: c.id, kind: 'business', sortCode: sc, number: w.acctNo(), openedAt: opened, openingBalance: Math.round(rng.float(8000, 60000)) });
    } else {
      accts.push({ id: w.id('A', 20000), customerId: c.id, kind: 'current', sortCode: sc, number: w.acctNo(), openedAt: opened, openingBalance: opts.mule ? Math.round(rng.float(5, 80)) : Math.round(rng.float(900, 6500)) });
      if (!opts.mule && rng.chance(0.62)) {
        const older = ['50 to 64', '65 to 74', '75 plus'].includes(ageBand);
        accts.push({ id: w.id('A', 20000), customerId: c.id, kind: 'savings', sortCode: sc, number: w.acctNo(), openedAt: opened, openingBalance: Math.round(rng.amount(older ? 26000 : 7000, 0.7)) });
      }
    }
    w.snap.accounts.push(...accts);
    w.accountsByCustomer.set(c.id, accts);
    const firstSeen = Math.max(c.joinedAt, now - rng.int(150, 900) * DAY);
    w.addDevice(c.id, firstSeen, rng.pick(['iPhone 14', 'iPhone 15', 'Pixel 8', 'Galaxy S23', 'Galaxy A54', 'iPhone 13']));
    if (rng.chance(0.3) && !opts.mule) w.addDevice(c.id, firstSeen + rng.int(10, 100) * DAY, rng.pick(['MacBook Air', 'Windows laptop', 'iPad']));
    return c;
  };

  const personal: Customer[] = [];
  for (let i = 0; i < 540; i++) personal.push(makeCustomer('personal'));
  const business: Customer[] = [];
  for (let i = 0; i < 60; i++) business.push(makeCustomer('business'));
  const mules: Customer[] = [];
  for (let i = 0; i < 12; i++) mules.push(makeCustomer('personal', { mule: true }));

  const savedPayee = (c: Customer, kind: 'person' | 'business', name: string, addedAt: Millis): Payee =>
    w.addPayee({
      customerId: c.id, name, kind, beneficiaryKey: w.key(), bank: rng.pick(BANKS), addedAt,
      cop: rng.chance(0.93) ? 'match' : 'close', beneficiaryOpenedAt: addedAt - rng.int(400, 4000) * DAY,
    });

  for (const c of [...personal, ...business]) {
    const known: Payee[] = [];
    const nKnown = c.segment === 'business' ? rng.int(4, 8) : rng.int(2, 5);
    for (let k = 0; k < nKnown; k++) {
      const added = Math.min(now - 120 * DAY, c.joinedAt + rng.int(5, 400) * DAY);
      known.push(c.segment === 'business'
        ? savedPayee(c, 'business', SUPPLIERS[(k + rng.int(0, 11)) % SUPPLIERS.length], added)
        : savedPayee(c, 'person', k === 0 && rng.chance(0.5) ? `${rng.pick(LAST)} Lettings` : w.personName(), added));
    }
    const salary = c.segment === 'business' ? 0 : Math.round(rng.amount(2400, 0.35));
    w.profiles.set(c.id, {
      salary, payday: rng.int(24, 28), rent: Math.round(salary * rng.float(0.28, 0.42)),
      bills: rng.shuffle([...BILLS]).slice(0, rng.int(3, 6)),
      cardPerDay: rng.float(0.3, 0.9), fpsPerDay: c.segment === 'business' ? rng.float(0.2, 0.4) : rng.float(0.08, 0.22),
      hourCentre: rng.float(10, 19), known, device: w.devicesByCustomer.get(c.id)![0],
      payroll: c.segment === 'business' ? savedPayee(c, 'business', 'Payroll bureau', now - rng.int(400, 1500) * DAY) : undefined,
    });
  }

  // 2. Ninety days of ordinary behaviour
  const label: TruthLabel = { fraud: false, scenario: 'background' };
  for (const c of [...personal, ...business]) {
    const p = w.profiles.get(c.id)!;
    const cur = w.current(c.id);
    const sav = w.savings(c.id);
    for (let d = 0; d < 90; d++) {
      const day = midnight(windowStart) + d * DAY;
      const dom = new Date(day).getUTCDate();
      if (day > now) break;
      if (c.segment === 'personal') {
        if (dom === p.payday) w.addTx({ ts: day + 6 * HOUR, accountId: cur.id, customerId: c.id, dir: 'in', rail: 'FPS', amount: p.salary, counterparty: 'Employer payroll', reference: 'SALARY', senderKey: 'EMPLOYER' });
        if (dom === 1) w.addTx({ ts: day + 7 * HOUR, accountId: cur.id, customerId: c.id, dir: 'out', rail: 'SO', amount: p.rent, counterparty: p.known[0].name, reference: 'RENT' });
        p.bills.forEach(([n, a], i) => {
          if (dom === 3 + i * 3) w.addTx({ ts: day + 8 * HOUR, accountId: cur.id, customerId: c.id, dir: 'out', rail: 'DD', amount: rng.amount(a, 0.12), counterparty: n, reference: 'DIRECT DEBIT' });
        });
        if (sav && dom === p.payday + 1 && rng.chance(0.7)) {
          const amt = Math.round(p.salary * rng.float(0.05, 0.15));
          const o = w.addTx({ ts: day + 9 * HOUR, accountId: cur.id, customerId: c.id, dir: 'out', rail: 'INTERNAL', amount: amt, counterparty: 'Own savings', reference: 'SAVE' });
          const i2 = w.addTx({ ts: day + 9 * HOUR, accountId: sav.id, customerId: c.id, dir: 'in', rail: 'INTERNAL', amount: amt, counterparty: 'Own current', reference: 'SAVE', linkedTxId: o.id });
          o.linkedTxId = i2.id;
        }
      } else {
        if (rng.chance(0.18)) w.addTx({ ts: day + dayHour(rng, 11), accountId: cur.id, customerId: c.id, dir: 'in', rail: 'FPS', amount: rng.amount(2600, 0.6), counterparty: `${rng.pick(LAST)} ${rng.pick(['Ltd', 'Group', 'Holdings'])}`, reference: `INV ${rng.int(1000, 9999)}`, senderKey: w.key() });
        if (dom === 28 && day + 8 * HOUR < now) w.pay({ customerId: c.id, account: cur, payee: p.payroll!, amount: rng.amount(6500, 0.25), ts: day + 8 * HOUR, reference: 'PAYROLL', label });
      }
      const cards = Math.floor(p.cardPerDay + rng.next());
      for (let k = 0; k < cards; k++) w.addTx({ ts: day + dayHour(rng, p.hourCentre), accountId: cur.id, customerId: c.id, dir: 'out', rail: 'CARD', amount: rng.amount(c.segment === 'business' ? 60 : 18, 0.8), counterparty: rng.pick(MERCHANTS), reference: 'CARD' });
      if (rng.chance(p.fpsPerDay)) {
        const payee = rng.pick(p.known);
        const ts = day + dayHour(rng, p.hourCentre);
        if (ts < now) {
          const base = c.segment === 'business' ? 1400 : payee.name.endsWith('Lettings') ? 300 : 75;
          w.pay({ customerId: c.id, account: cur, payee, amount: rng.amount(base, 0.6), ts, reference: rng.pick(c.segment === 'business' ? ['INVOICE', 'STOCK', 'ORDER'] : ['DINNER', 'THANKS', 'GIFT', 'BILLS', 'TICKETS', 'LOAN BACK']), onCall: rng.chance(0.02), label });
        }
      }
    }
    // Genuine new payees with ordinary amounts
    if (rng.chance(0.3)) {
      const ts = now - rng.int(2 * HOUR, 85 * DAY);
      const np = w.addPayee({ customerId: c.id, name: w.personName(), kind: 'person', beneficiaryKey: w.key(), bank: rng.pick(BANKS), addedAt: ts - rng.int(1, 6) * MIN, cop: rng.chance(0.88) ? 'match' : 'close', beneficiaryOpenedAt: ts - rng.int(300, 3000) * DAY });
      w.addEvent({ ts: np.addedAt, customerId: c.id, kind: 'payee_added', detail: `New payee ${np.name} added (CoP ${np.cop})`, payeeId: np.id });
      w.pay({ customerId: c.id, account: cur, payee: np, amount: rng.amount(90, 0.7), ts, reference: rng.pick(['FESTIVAL', 'SHARE', 'RENT SHARE', 'DEPOSIT']), label });
    }
    // Noise in account events
    if (rng.chance(0.05)) {
      const ts = now - rng.int(HOUR, 80 * DAY);
      const d = w.addDevice(c.id, ts, rng.pick(['iPhone 16', 'Pixel 9', 'Galaxy S24']));
      w.addEvent({ ts, customerId: c.id, kind: 'new_device', detail: `New device registered: ${d.label}`, deviceId: d.id });
      p.device = d;
    }
    if (rng.chance(0.03)) w.addEvent({ ts: now - rng.int(HOUR, 80 * DAY), customerId: c.id, kind: 'password_reset', detail: 'Password reset by customer' });
    if (rng.chance(0.05)) w.addEvent({ ts: now - rng.int(HOUR, 80 * DAY), customerId: c.id, kind: 'login_new_location', detail: 'Login from a new location', city: rng.pick(['Paris', 'Barcelona', 'Dublin', 'Lisbon', 'Edinburgh']) });
    if (rng.chance(0.14)) w.addContact({ ts: now - rng.int(HOUR, 85 * DAY), customerId: c.id, channel: rng.pick(['phone', 'chat', 'branch'] as const), summary: rng.pick(['Asked about overdraft limit', 'Requested replacement card', 'Queried a card payment at a supermarket', 'Updated home address', 'Asked how to set up a standing order', 'Asked about savings interest rates']) });
  }

  // 3. Planted scenarios in the last 30 days
  const used = new Set<ID>();
  const pickVictim = (pool: Customer[], weights?: number[]): Customer => {
    for (let tries = 0; tries < 500; tries++) {
      const c = rng.pick(pool);
      if (used.has(c.id)) continue;
      if (weights) {
        const idx = AGE_BANDS.indexOf(c.ageBand);
        if (rng.next() > weights[idx]) continue;
      }
      used.add(c.id);
      return c;
    }
    throw new Error('victim pool exhausted');
  };
  const scenario = (kind: ScenarioRecord['kind'], title: string, customerIds: ID[], startTs: Millis): ScenarioRecord => {
    const s: ScenarioRecord = { id: w.id('SC', 100), kind, title, customerIds, txIds: [], startTs };
    w.scenarios.push(s);
    return s;
  };
  const muleAccounts = mules.map((m) => w.current(m.id));
  const muleInbound = new Map<ID, Transaction[]>();

  // 3a. Impersonation: "safe account" scams
  for (let i = 0; i < 40; i++) {
    const v = pickVictim(personal, [0.25, 0.3, 0.45, 0.7, 1, 1]);
    const t0 = daytime(rng, recentTs(rng, now), now);
    const sc = scenario('safe_account', 'Safe account impersonation', [v.id], t0);
    const lab: TruthLabel = { fraud: true, scenario: 'safe_account', scenarioId: sc.id };
    const cur = w.current(v.id);
    const sav = w.savings(v.id);
    if (rng.chance(0.4)) {
      w.addContact({ ts: t0 - rng.int(1, 20) * HOUR, customerId: v.id, channel: rng.pick(['phone', 'chat'] as const), summary: rng.pick([
        'Customer asked whether the bank security team can move money to a safe account after a call about fraud on her card',
        'Customer said a caller from the fraud department told him his account was compromised and to move funds to a new safe account',
        'Customer asked how to transfer savings quickly; mentioned the police are investigating staff at the bank',
        'Chat: customer asked if it is normal for the bank to ask to move money to protect it',
      ]) });
    }
    const toMule = rng.chance(0.45);
    const mule = toMule ? rng.pick(muleAccounts) : undefined;
    const cop = rng.weighted([['no_match', 50], ['close', 30], ['match', 20]] as const);
    const py = w.addPayee({
      customerId: v.id, name: mule ? w.snap.customers.find((c) => c.id === mule.customerId)!.name : w.personName(), kind: 'person',
      beneficiaryKey: mule ? w.accountKey(mule) : w.key(), bank: mule ? 'Larkfield Bank' : rng.pick(BANKS),
      addedAt: t0 - rng.int(2, 15) * MIN, cop, beneficiaryOpenedAt: mule ? mule.openedAt : t0 - (rng.chance(0.7) ? rng.int(3, 28) : rng.int(40, 200)) * DAY,
    });
    w.addEvent({ ts: py.addedAt, customerId: v.id, kind: 'payee_added', detail: `New payee ${py.name} added (CoP ${cop.replace('_', ' ')})`, payeeId: py.id });
    let available = w.balanceAt(cur.id, t0);
    if (sav && rng.chance(0.7)) {
      const sb = w.balanceAt(sav.id, t0);
      const amt = Math.round(sb * rng.float(0.6, 0.98));
      if (amt > 50) {
        const ts = py.addedAt - rng.int(1, 10) * MIN;
        const o = w.addTx({ ts, accountId: sav.id, customerId: v.id, dir: 'out', rail: 'INTERNAL', amount: amt, counterparty: 'Own current', reference: 'TRANSFER' });
        const i2 = w.addTx({ ts, accountId: cur.id, customerId: v.id, dir: 'in', rail: 'INTERNAL', amount: amt, counterparty: 'Own savings', reference: 'TRANSFER', linkedTxId: o.id });
        o.linkedTxId = i2.id;
        available += amt;
      }
    }
    const n = rng.weighted([[1, 55], [2, 30], [3, 15]] as const);
    let remaining = Math.max(400, available * rng.float(0.6, 0.95));
    for (let k = 0; k < n; k++) {
      const amt = k === n - 1 ? remaining : remaining * rng.float(0.4, 0.6);
      remaining -= amt;
      const tx = w.pay({
        customerId: v.id, account: cur, payee: py, amount: Math.round(amt), ts: t0 + k * rng.int(5, 25) * MIN,
        reference: rng.pick(['SAFE ACCOUNT', 'SECURITY', 'TRANSFER', 'PROTECT', 'MOVE FUNDS']),
        onCall: rng.chance(0.8), remote: rng.chance(0.3), dwell: rng.int(40, 240), duration: rng.int(300, 1500),
        label: lab, internalTo: mule,
      });
      sc.txIds.push(tx.id);
      if (mule) muleInbound.set(mule.id, [...(muleInbound.get(mule.id) ?? []), w.snap.transactions.find((t) => t.id === tx.linkedTxId)!]);
    }
  }

  // 3b. Account takeover after SIM swap
  for (let i = 0; i < 20; i++) {
    const v = pickVictim(personal, [0.6, 1, 1, 0.8, 0.5, 0.4]);
    const t0 = recentTs(rng, now) - (rng.chance(0.5) ? rng.int(0, 5) * HOUR : 0);
    const sc = scenario('account_takeover', 'Account takeover after SIM swap', [v.id], t0);
    const lab: TruthLabel = { fraud: true, scenario: 'account_takeover', scenarioId: sc.id };
    const cur = w.current(v.id);
    const city = rng.chance(0.6) ? rng.pick(FAR_CITIES) : w.homeCity(v.id);
    w.addEvent({ ts: t0 - rng.int(2, 30) * HOUR, customerId: v.id, kind: 'sim_swap', detail: 'Mobile number moved to a new SIM (carrier signal)' });
    w.addEvent({ ts: t0 - rng.int(10, 60) * MIN, customerId: v.id, kind: 'password_reset', detail: 'Password reset using SMS one time code' });
    const dev = w.addDevice(v.id, t0 - rng.int(5, 50) * MIN, rng.pick(['Android (unknown model)', 'iPhone (new)', 'Chrome on Windows']));
    w.addEvent({ ts: dev.firstSeen, customerId: v.id, kind: 'new_device', detail: `New device registered: ${dev.label}`, deviceId: dev.id });
    if (city !== w.homeCity(v.id)) w.addEvent({ ts: dev.firstSeen + MIN, customerId: v.id, kind: 'login_new_location', detail: `Login from ${city}`, city });
    if (rng.chance(0.4)) w.addEvent({ ts: t0 - rng.int(2, 5) * MIN, customerId: v.id, kind: 'limit_increase', detail: 'Daily payment limit raised to £25,000' });
    const py = w.addPayee({ customerId: v.id, name: w.personName(), kind: 'person', beneficiaryKey: w.key(), bank: rng.pick(BANKS), addedAt: t0 - rng.int(1, 10) * MIN, cop: rng.chance(0.6) ? 'no_match' : 'close', beneficiaryOpenedAt: t0 - (rng.chance(0.8) ? rng.int(2, 25) : rng.int(60, 300)) * DAY });
    w.addEvent({ ts: py.addedAt, customerId: v.id, kind: 'payee_added', detail: `New payee ${py.name} added (CoP ${py.cop.replace('_', ' ')})`, payeeId: py.id });
    const bal = w.balanceAt(cur.id, t0);
    const n = rng.weighted([[1, 40], [2, 35], [3, 25]] as const);
    let remaining = Math.max(300, bal * rng.float(0.8, 0.99));
    for (let k = 0; k < n; k++) {
      const amt = k === n - 1 ? remaining : remaining * rng.float(0.3, 0.6);
      remaining -= amt;
      const tx = w.pay({ customerId: v.id, account: cur, payee: py, amount: Math.round(amt), ts: t0 + k * rng.int(2, 8) * MIN, reference: rng.pick(['PAYMENT', 'INVOICE', 'REFUND', 'X']), device: dev.id, city, dwell: rng.int(2, 8), duration: rng.int(60, 200), label: lab });
      sc.txIds.push(tx.id);
    }
  }

  // 3c. Romance and investment scams: growing payments over weeks
  for (let i = 0; i < 15; i++) {
    const v = pickVictim(personal, [0.2, 0.5, 0.9, 1, 1, 0.7]);
    const start = now - rng.int(8, 28) * DAY;
    const sc = scenario('romance_investment', rng.chance(0.5) ? 'Investment scam' : 'Romance scam', [v.id], start);
    const lab: TruthLabel = { fraud: true, scenario: 'romance_investment', scenarioId: sc.id };
    const cur = w.current(v.id);
    const crypto = sc.title === 'Investment scam';
    const py = w.addPayee({ customerId: v.id, name: crypto ? rng.pick(['Coinvault Exchange', 'Apexa Trade Ltd', 'Bitmerit Markets']) : w.personName(), kind: crypto ? 'business' : 'person', beneficiaryKey: w.key(), bank: crypto ? 'Swiftly EMI' : rng.pick(BANKS), addedAt: start - rng.int(5, 60) * MIN, cop: crypto ? 'match' : rng.chance(0.5) ? 'match' : 'close', beneficiaryOpenedAt: start - rng.int(20, 200) * DAY });
    w.addEvent({ ts: py.addedAt, customerId: v.id, kind: 'payee_added', detail: `New payee ${py.name} added (CoP ${py.cop.replace('_', ' ')})`, payeeId: py.id });
    if (rng.chance(0.4)) w.addContact({ ts: start + rng.int(1, 6) * DAY, customerId: v.id, channel: 'phone', summary: crypto ? 'Customer asked to raise daily limit to add funds to a crypto investment platform promising 12% monthly returns' : 'Customer asked to send money abroad for a partner she met online who needs help with medical bills' });
    const n = rng.int(3, 6);
    let amt = rng.amount(250, 0.3);
    let ts = start;
    for (let k = 0; k < n && ts < now; k++) {
      const tx = w.pay({ customerId: v.id, account: cur, payee: py, amount: Math.round(amt), ts, reference: crypto ? rng.pick(['DEPOSIT', 'TOP UP', 'INVEST']) : rng.pick(['HELP', 'FLIGHT', 'HOSPITAL', 'LOVE']), dwell: rng.int(15, 70), label: lab });
      sc.txIds.push(tx.id);
      amt *= rng.float(1.6, 2.4);
      ts += rng.int(2, 6) * DAY + rng.int(0, 10) * HOUR;
    }
  }

  // 3d. Invoice redirection against business customers
  for (let i = 0; i < 10; i++) {
    const v = pickVictim(business);
    const t0 = daytime(rng, recentTs(rng, now), now);
    const sc = scenario('invoice_redirection', 'Supplier invoice redirection', [v.id], t0);
    const lab: TruthLabel = { fraud: true, scenario: 'invoice_redirection', scenarioId: sc.id };
    const prof = w.profiles.get(v.id)!;
    const old = prof.known[0];
    const amendedAt = t0 - rng.int(1, 48) * HOUR;
    const { id: _oldId, ...oldRest } = old;
    const py = w.addPayee({ ...oldRest, beneficiaryKey: w.key(), bank: rng.pick(BANKS), cop: rng.chance(0.6) ? 'no_match' : 'close', beneficiaryOpenedAt: t0 - rng.int(4, 40) * DAY, amendedAt });
    w.addEvent({ ts: amendedAt, customerId: v.id, kind: 'payee_amended', detail: `Bank details for ${old.name} changed (CoP ${py.cop.replace('_', ' ')})`, payeeId: py.id });
    const tx = w.pay({ customerId: v.id, account: w.current(v.id), payee: py, amount: Math.round(rng.amount(1400, 0.3) * rng.float(1.5, 4)), ts: t0, reference: `INV ${rng.int(10000, 99999)}`, label: lab });
    sc.txIds.push(tx.id);
  }

  // 3e. Mule rings: fan in from victims and outsiders, fast fan out
  for (const m of muleAccounts) {
    const owner = w.snap.customers.find((c) => c.id === m.customerId)!;
    const sc = scenario('mule', 'Money mule pass through', [owner.id], now);
    const lab: TruthLabel = { fraud: true, scenario: 'mule', scenarioId: sc.id };
    const inbound = [...(muleInbound.get(m.id) ?? [])];
    const want = rng.int(5, 8);
    while (inbound.length < want) {
      const ts = now - rng.int(30 * MIN, 12 * DAY);
      inbound.push(w.addTx({ ts, accountId: m.id, customerId: owner.id, dir: 'in', rail: 'FPS', amount: Math.round(rng.amount(1800, 0.6)), counterparty: w.personName(), reference: rng.pick(['SAFE', 'PAYMENT', 'GOODS', 'TRANSFER']), senderKey: w.key() }));
    }
    const cashOut = w.addPayee({ customerId: owner.id, name: rng.pick(['Coinvault Exchange', 'Kraal OTC Desk', 'Bitmerit Markets']), kind: 'business', beneficiaryKey: w.key(), bank: 'Swiftly EMI', addedAt: Math.min(...inbound.map((t) => t.ts)) - rng.int(1, 3) * HOUR, cop: 'match', beneficiaryOpenedAt: now - rng.int(200, 900) * DAY });
    w.addEvent({ ts: cashOut.addedAt, customerId: owner.id, kind: 'payee_added', detail: `New payee ${cashOut.name} added (CoP match)`, payeeId: cashOut.id });
    for (const inTx of inbound.sort((a, b) => a.ts - b.ts)) {
      const ts = inTx.ts + rng.int(8, 50) * MIN;
      if (ts > now) continue;
      const tx = w.pay({ customerId: owner.id, account: m, payee: cashOut, amount: Math.round(inTx.amount * rng.float(0.85, 0.98)), ts, reference: 'TOP UP', dwell: rng.int(3, 12), label: lab });
      sc.txIds.push(tx.id);
    }
    sc.startTs = Math.min(...inbound.map((t) => t.ts));
  }

  // 3f. Genuine but unusual payments that should not be blocked
  const genuine: [string, string, number][] = [
    ['House deposit', 'Conveyancing', 22000], ['Car purchase', 'Motors', 9500], ['Tuition fees', 'University', 4800],
    ['Wedding venue', 'Weddings', 6200], ['Home extension', 'Builders', 7400], ['Holiday', 'Travel', 3100],
  ];
  for (let i = 0; i < 60; i++) {
    const v = pickVictim(personal);
    const t0 = daytime(rng, recentTs(rng, now), now);
    const [title, suffix, median] = rng.pick(genuine);
    const sc = scenario('genuine_unusual', title, [v.id], t0);
    const lab: TruthLabel = { fraud: false, scenario: 'genuine_unusual', scenarioId: sc.id };
    const cur = w.current(v.id);
    const sav = w.savings(v.id);
    const amount = Math.round(rng.amount(median, 0.35));
    const py = w.addPayee({ customerId: v.id, name: `${rng.pick(LAST)} ${suffix}${rng.chance(0.6) ? ' Ltd' : ''}`, kind: 'business', beneficiaryKey: w.key(), bank: rng.pick(BANKS), addedAt: t0 - rng.int(3, 4000) * MIN, cop: rng.chance(0.9) ? 'match' : 'close', beneficiaryOpenedAt: t0 - rng.int(700, 6000) * DAY });
    w.addEvent({ ts: py.addedAt, customerId: v.id, kind: 'payee_added', detail: `New payee ${py.name} added (CoP ${py.cop})`, payeeId: py.id });
    const bal = w.balanceAt(cur.id, t0);
    if (sav && bal < amount * 1.1) {
      const amt = Math.round(amount * 1.1 - bal);
      const ts = t0 - rng.int(10, 600) * MIN;
      const o = w.addTx({ ts, accountId: sav.id, customerId: v.id, dir: 'out', rail: 'INTERNAL', amount: amt, counterparty: 'Own current', reference: 'TRANSFER' });
      const i2 = w.addTx({ ts, accountId: cur.id, customerId: v.id, dir: 'in', rail: 'INTERNAL', amount: amt, counterparty: 'Own savings', reference: 'TRANSFER', linkedTxId: o.id });
      o.linkedTxId = i2.id;
    }
    const tx = w.pay({ customerId: v.id, account: cur, payee: py, amount, ts: t0, reference: title.toUpperCase(), onCall: rng.chance(0.15), dwell: rng.int(8, 60), label: lab });
    sc.txIds.push(tx.id);
  }

  w.sortAll();
  return { builder: w, snapshot: w.snap, truth: w.truth, scenarios: w.scenarios, now, windowStart };
}
