/**
 * KovaRisk platform state.
 *
 * Owns the engine, alerts, cases, decisions, the watchlist and the audit chain.
 * Every change goes through dispatch(action): actions are logged, so a refresh
 * replays the same session exactly ("stays in your tab"). Role checks happen
 * here, not in the UI, so a hidden button cannot be bypassed.
 */
import { generateBank, FIRST, LAST, BANKS, FAR_CITIES, type GeneratedBank, type WorldBuilder } from '../engine/generator';
import { createEngine, type KovaEngine } from '../engine';
import { defaultConfig, score as scoreFn, bandOf, type Band, type Contribution, type EngineConfig } from '../engine/scoring';
import { RULE_BY_ID } from '../engine/rules';
import type { Features } from '../engine/features';
import type { ScoredRecord } from '../engine/metrics';
import { Rng, MIN, HOUR, DAY } from '../engine/rng';
import { sha256 } from '../engine/sha256';
import { callScript, caseSummary, sarNarrative, type CopilotInput } from '../engine/copilot';
import { checkPolicy, OBLIGATIONS, STATUS_LABEL as POLICY_STATUS_LABEL, type CheckOutput, type PolicyStatus } from '../engine/policy';
import { TYPOLOGY_LABEL, type Customer, type ID, type Payee, type Transaction, type TruthLabel, type Typology } from '../engine/types';

export type Role = 'L1' | 'L2' | 'LEAD';
export interface User { id: string; name: string; role: Role; initials: string; demo?: boolean }

export const ROLE_LABEL: Record<Role, string> = { L1: 'Fraud Investigator', L2: 'Senior Analyst', LEAD: 'Financial Crime Lead' };

export const TEAM: User[] = [
  { id: 'u1', name: 'Amara Osei', role: 'L1', initials: 'AO' },
  { id: 'u2', name: 'Ben Hartley', role: 'L1', initials: 'BH' },
  { id: 'u3', name: 'Chloe Fraser', role: 'L1', initials: 'CF' },
  { id: 'u4', name: 'Dev Raman', role: 'L2', initials: 'DR' },
  { id: 'u5', name: 'Eleanor Price', role: 'LEAD', initials: 'EP' },
];
/** The three accounts a visitor can sign in as. Each is a real member of the team, so work handed over reaches them. */
export const ACCOUNTS: Record<Role, User> = { L1: TEAM[0], L2: TEAM[3], LEAD: TEAM[4] };
export const DEMO_USERS = ACCOUNTS;
const SYSTEM: User = { id: 'sys', name: 'KovaRisk engine', role: 'LEAD', initials: 'KR' };
export const ALL_USERS = [...TEAM, SYSTEM];
const INVESTIGATORS = TEAM.filter((u) => u.role === 'L1').map((u) => u.id);
const SENIORS = TEAM.filter((u) => u.role === 'L2').map((u) => u.id);
const LEADS = TEAM.filter((u) => u.role === 'LEAD').map((u) => u.id);

export type NotifKind = 'escalation' | 'approval' | 'decision' | 'assignment' | 'alert' | 'sar' | 'config' | 'returned';
export interface Notification { id: string; ts: number; to: string; kind: NotifKind; title: string; body: string; caseId?: string; from?: string; read: boolean }
export const userById = (id?: string) => ALL_USERS.find((u) => u.id === id);

export type PaymentStatus = 'held' | 'released' | 'blocked';
export type CaseStatus = 'new' | 'in_review' | 'contacted' | 'escalated' | 'awaiting_approval' | 'closed';
export type Outcome = 'genuine' | 'fraud_confirmed' | 'mule_restricted';
export const OUTCOME_LABEL: Record<Outcome, string> = { genuine: 'Genuine', fraud_confirmed: 'Fraud confirmed', mule_restricted: 'Mule restricted' };
export const STATUS_LABEL: Record<CaseStatus, string> = { new: 'New', in_review: 'In review', contacted: 'Customer contacted', escalated: 'Escalated', awaiting_approval: 'Awaiting approval', closed: 'Closed' };

export interface Alert {
  id: string; txId: ID; caseId: string; customerId: ID; ts: number; amount: number; payeeName: string; beneficiaryKey: string;
  score: number; band: Band; typology: Typology; fired: Contribution[]; trust: Contribution[]; features: Features;
  status: PaymentStatus; source: 'engine' | 'live' | 'simulator' | 'lab'; configVersion: number; customerAnswer?: 'yes' | 'no';
}

export interface Note { id: string; ts: number; by: string; text: string; kind: 'note' | 'decision' | 'system' | 'contact' }
export interface Pending { action: CloseAction; by: string; at: number; reasonCode: string; note: string }
export interface Sar { status: 'draft' | 'approved'; text: string; draftedAt: number; draftedBy: string; approvedBy?: string; approvedAt?: number }

export interface Case {
  id: string; customerId: ID; alertIds: string[]; createdAt: number; updatedAt: number; status: CaseStatus;
  score: number; band: Band; typology: Typology; assignee?: string; slaDueAt: number; firstActionAt?: number;
  closedAt?: number; outcome?: Outcome; reasonCode?: string; closedBy?: string; pending?: Pending; notes: Note[]; sar?: Sar;
}

export interface AuditEntry { seq: number; ts: number; actor: string; role: string; action: string; entity: string; detail: string; prevHash: string; hash: string }
export interface FeedItem { id: string; ts: number; kind: 'alert' | 'payment' | 'event' | 'decision' | 'config'; text: string; band?: Band; ref?: string }

export type CloseAction = 'clear' | 'confirm_fraud' | 'restrict_mule';
export const REASON_CODES: Record<CloseAction | 'hold' | 'escalate', string[]> = {
  clear: ['Customer verified by call back', 'Payment purpose evidenced', 'Known payee confirmed by customer', 'False positive: engine signal explained'],
  confirm_fraud: ['Customer confirmed they were deceived', 'Customer did not make the payment', 'Supplier confirmed details were not changed', 'Third party fraud report received'],
  restrict_mule: ['Pass through pattern confirmed', 'Multiple victim reports', 'Account holder unable to explain funds'],
  hold: ['Scam indicators present', 'Customer unreachable', 'Awaiting customer call back'],
  escalate: ['Value above approval limit', 'Complex network or multiple victims', 'Unsure, need a second opinion'],
};

/** Reason codes that make sense for a case's typology. 'Supplier confirmed...' only fits invoice redirection, for example. */
const FRAUD_REASON_BY_TYPOLOGY: Partial<Record<string, string[]>> = {
  impersonation: ['Customer confirmed they were deceived', 'Third party fraud report received'],
  romance_investment: ['Customer confirmed they were deceived', 'Third party fraud report received'],
  account_takeover: ['Customer did not make the payment', 'Third party fraud report received'],
  invoice_redirection: ['Supplier confirmed details were not changed', 'Customer confirmed they were deceived'],
  mule: ['Third party fraud report received'],
};
export function reasonCodesFor(action: CloseAction | 'hold' | 'escalate', typology?: string): string[] {
  if (action === 'confirm_fraud' && typology && FRAUD_REASON_BY_TYPOLOGY[typology]) return FRAUD_REASON_BY_TYPOLOGY[typology]!;
  if (action === 'clear' && typology === 'invoice_redirection') return ['Supplier confirmed details on a known number', ...REASON_CODES.clear];
  return REASON_CODES[action];
}

export interface SimSpec {
  customerId: ID; payeeMode: 'known' | 'new'; knownPayeeId?: ID; newPayeeName?: string; amount: number; reference: string;
  onCall: boolean; remoteAccess: boolean; newDevice: boolean; simSwap: boolean; cop: 'match' | 'close' | 'no_match'; newAccount: boolean;
}
export interface SimResult { id: string; spec: SimSpec; txId: ID; score: number; band: Band; fired: Contribution[]; trust: Contribution[]; alertId?: string; caseId?: string; stage: 'done' | 'question' | 'held' | 'released'; answer?: 'yes' | 'no'; at: number }

export type LabKind = 'safe_account' | 'account_takeover' | 'mule' | 'romance_investment' | 'invoice_redirection' | 'genuine_unusual';
export interface LabStepLog { step: number; text: string; at: number; fired?: string[]; score?: number; band?: Band; alertId?: string }
export interface LabRun { id: string; kind: LabKind; customerId: ID; steps: LabStepLog[]; ctx: Record<string, string | number> }

export type Action =
  | { type: 'login'; at: number; role: Role }
  | { type: 'logout'; at: number }
  | { type: 'notif_read'; at: number; ids: string[] }
  | { type: 'switch_role'; at: number; role: Role }
  | { type: 'tick'; at: number; n: number }
  | { type: 'assign'; at: number; caseId: string; userId: string }
  | { type: 'hold'; at: number; caseId: string; reasonCode: string; note: string }
  | { type: 'customer_response'; at: number; caseId: string; response: 'genuine' | 'scam' }
  | { type: 'escalate'; at: number; caseId: string; reasonCode: string; note: string }
  | { type: 'close'; at: number; caseId: string; action: CloseAction; reasonCode: string; note: string }
  | { type: 'approve'; at: number; caseId: string }
  | { type: 'reject'; at: number; caseId: string; note: string }
  | { type: 'note'; at: number; caseId: string; text: string }
  | { type: 'reveal'; at: number; customerId: ID; field: string; reason: string }
  | { type: 'sar_draft'; at: number; caseId: string }
  | { type: 'sar_approve'; at: number; caseId: string }
  | { type: 'publish_config'; at: number; config: EngineConfig; summary: string; reason?: string }
  | { type: 'rollback_config'; at: number; toVersion: number; reason: string }
  | { type: 'sim_pay'; at: number; spec: SimSpec }
  | { type: 'sim_answer'; at: number; simId: string; answer: 'yes' | 'no' }
  | { type: 'lab_step'; at: number; runId: string; kind: LabKind; step: number }
  | { type: 'policy_check'; at: number; customer: string; docName: string; text: string; drift?: string }
  | { type: 'policy_sar_draft'; at: number; checkId: string; text: string }
  | { type: 'policy_sar_approve'; at: number; checkId: string }
  | { type: 'policy_review'; at: number; checkId: string; obligationId: string; decision: 'approved' | 'overridden'; status: PolicyStatus; note: string };

export interface PolicyReview { obligationId: string; decision: 'approved' | 'overridden'; status: PolicyStatus; note: string; by: string; at: number }
export interface PolicyCheck { id: string; at: number; by: string; customer: string; docName: string; text: string; output: CheckOutput; reviews: Map<string, PolicyReview>; drift?: string; sar?: { status: 'draft' | 'approved'; text: string; draftedAt: number; draftedBy: string; approvedBy?: string; approvedAt?: number } }

export class PermissionError extends Error {}

/** Live traffic cadence, shared by the warm up and the browser timer. */
export const LIVE_MS = 4000;
export interface StreamPoint { ts: number; score: number; band: Band; amount: number; payee: string; customerId: ID }

const SLA_MIN: Record<Band, number> = { high: 120, medium: 480, low: 1440 };
const can = (role: Role, perm: 'work' | 'approve' | 'configure' | 'sar_approve') =>
  perm === 'work' ? true : perm === 'approve' ? role === 'L2' || role === 'LEAD' : role === 'LEAD';

export class Platform {
  readonly gen: GeneratedBank;
  readonly b: WorldBuilder;
  readonly engine: KovaEngine;
  readonly evalStart: number;
  config: EngineConfig;
  configHistory: { config: EngineConfig; summary: string; reason?: string }[] = [];
  records: ScoredRecord[] = [];
  recordAlert = new Map<ID, string>();
  alerts = new Map<string, Alert>();
  cases = new Map<string, Case>();
  watchlist = new Set<string>();
  watchReasons = new Map<string, string>();
  restricted = new Map<ID, string>();
  audit: AuditEntry[] = [];
  feed: FeedItem[] = [];
  stream: StreamPoint[] = [];
  notifications: Notification[] = [];
  sims = new Map<string, SimResult>();
  labRuns = new Map<string, LabRun>();
  policyChecks: PolicyCheck[] = [];
  revealed: { customerId: ID; field: string; reason: string; at: number; by: string }[] = [];
  user: User = DEMO_USERS.L2;
  loggedIn = false;
  log: Action[] = [];
  version = 0;
  private listeners = new Set<() => void>();
  private clock: number;
  private seq: Record<string, number> = {};
  private scenarioCustomers = new Set<ID>();
  private boot = true;

  constructor(readonly seed: number, readonly sessionStart: number) {
    this.clock = sessionStart;
    this.gen = generateBank(seed, sessionStart);
    this.b = this.gen.builder;
    this.config = defaultConfig();
    this.config.publishedAt = sessionStart - 40 * DAY;
    this.configHistory.push({ config: this.config, summary: 'Initial production rule set' });
    this.engine = createEngine(this.gen.snapshot, this.config);
    this.evalStart = sessionStart - 30 * DAY;
    for (const s of this.gen.scenarios) s.customerIds.forEach((c) => this.scenarioCustomers.add(c));
    this.runHistory();
    this.boot = false;
    this.sealAudit();
    this.warmup();
  }

  /** Fifteen minutes of ordinary live traffic before the visitor arrives, scored like any other payment. */
  private warmup() {
    const count = Math.floor((15 * 60_000) / LIVE_MS);
    for (let k = count; k >= 1; k--) {
      this.clock = this.sessionStart - k * LIVE_MS;
      this.liveTick(-k);
    }
    this.clock = this.sessionStart;
  }

  // ---------- infrastructure ----------
  now() { return this.clock; }
  subscribe(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit() { this.version++; this.listeners.forEach((f) => f()); }
  private nextId(prefix: string, start: number) { const n = (this.seq[prefix] ?? start) + 1; this.seq[prefix] = n; return `${prefix}${n}`; }
  customer(id: ID) { return this.engine.store.customers.get(id)!; }
  truthOf(txId: ID): TruthLabel | undefined { return this.gen.truth.get(txId); }

  private pendingAudit: Omit<AuditEntry, 'seq' | 'prevHash' | 'hash'>[] = [];
  private auditLog(actor: User, action: string, entity: string, detail: string, ts = this.clock) {
    const e = { ts, actor: actor.name, role: actor.id === 'sys' ? 'System' : ROLE_LABEL[actor.role], action, entity, detail };
    if (this.boot) { this.pendingAudit.push(e); return; }
    this.appendAudit(e);
  }
  private appendAudit(e: Omit<AuditEntry, 'seq' | 'prevHash' | 'hash'>) {
    const prev = this.audit[this.audit.length - 1];
    const seq = (prev?.seq ?? 0) + 1;
    const prevHash = prev?.hash ?? '0'.repeat(64);
    const hash = sha256(auditPayload({ ...e, seq, prevHash }));
    this.audit.push({ ...e, seq, prevHash, hash });
  }
  private sealAudit() {
    this.pendingAudit.sort((a, b) => a.ts - b.ts);
    for (const e of this.pendingAudit) this.appendAudit(e);
    this.pendingAudit = [];
  }
  verifyAudit(entries = this.audit): { ok: boolean; brokenAt?: number; checked: number } {
    let prevHash = '0'.repeat(64);
    for (const e of entries) {
      const expect = sha256(auditPayload({ ...e, prevHash }));
      if (e.prevHash !== prevHash || e.hash !== expect) return { ok: false, brokenAt: e.seq, checked: e.seq };
      prevHash = e.hash;
    }
    return { ok: true, checked: entries.length };
  }
  private pushFeed(item: Omit<FeedItem, 'id'>) {
    this.feed.push({ ...item, id: this.nextId('F', 0) });
    if (this.feed.length > 400) this.feed.splice(0, this.feed.length - 400);
  }

  /** Once a request is dealt with, its approval notifications are done for everyone who received them. */
  private resolveApprovalNotifs(caseId: string) {
    for (const n of this.notifications) if (n.kind === 'approval' && n.caseId === caseId) n.read = true;
  }

  private notify(to: string[], n: Omit<Notification, 'id' | 'to' | 'read' | 'ts'>, ts = this.clock) {
    for (const id of new Set(to)) {
      if (id === this.user.id && !this.boot && n.from === id) continue; // no notifications about your own actions
      this.notifications.push({ ...n, id: this.nextId('NF', 0), to: id, ts, read: false });
    }
    if (this.notifications.length > 600) this.notifications.splice(0, this.notifications.length - 600);
  }
  inbox(userId = this.user.id) { return this.notifications.filter((n) => n.to === userId).sort((a, b) => b.ts - a.ts); }
  unread(userId = this.user.id) { return this.notifications.filter((n) => n.to === userId && !n.read).length; }

  /** Everything that has happened to one case, read back from the tamper evident audit chain. */
  caseFile(c: Case) {
    const ids = new Set([c.id, ...c.alertIds]);
    const entries = this.audit.filter((a) => ids.has(a.entity));
    const custody: { holder: string; from: number; to?: number; how: string }[] = [{ holder: 'KovaRisk engine', from: c.createdAt, how: 'Registered from alert' }];
    for (const e of entries) {
      const m = e.action === 'CASE_CLAIMED' ? { holder: e.actor, how: 'Claimed' } : e.action === 'CASE_ASSIGNED' ? { holder: e.detail.replace('Assigned to ', ''), how: e.detail.endsWith(e.actor) ? 'Picked up from the queue' : `Assigned by ${e.actor}` } : e.action === 'ESCALATED' ? { holder: userById(SENIORS[0])!.name, how: `Escalated by ${e.actor}` } : null;
      if (!m || custody[custody.length - 1].holder === m.holder) continue;
      custody[custody.length - 1].to = e.ts;
      custody.push({ holder: m.holder, from: e.ts, how: m.how });
    }
    if (c.closedAt) custody[custody.length - 1].to = c.closedAt;
    return { entries, custody, verified: this.verifyAudit().ok, firstSeq: entries[0]?.seq, lastSeq: entries[entries.length - 1]?.seq };
  }

  // ---------- history replay at boot ----------
  private runHistory() {
    const rng = new Rng(this.seed ^ 0x5eed);
    const txs = this.gen.snapshot.transactions.filter((t) => t.dir === 'out' && t.rail === 'FPS' && t.ts >= this.evalStart);
    type Closure = { at: number; caseId: string };
    const closures: Closure[] = [];
    const scheduled = new Set<string>();
    const backlog = new Set<string>();
    const flush = (until: number) => {
      closures.sort((a, b) => a.at - b.at);
      while (closures.length && closures[0].at <= until) {
        const c = closures.shift()!;
        this.simulateClosure(c.caseId, c.at, rng);
      }
    };
    for (const tx of txs) {
      flush(tx.ts);
      this.clock = tx.ts;
      const alert = this.processPayment(tx, 'engine');
      if (alert) {
        const c = this.cases.get(alert.caseId)!;
        // Every case is worked by the simulated team, except a small backlog of recent complex ones.
        if (!scheduled.has(c.id) && !backlog.has(c.id)) {
          if (c.createdAt > this.sessionStart - 30 * HOUR && rng.chance(0.22)) { backlog.add(c.id); continue; }
          scheduled.add(c.id);
          const ttd = c.band === 'high' ? rng.int(30, 200) * MIN : rng.int(180, 960) * MIN;
          closures.push({ at: c.createdAt + ttd, caseId: c.id });
        }
      }
    }
    flush(this.sessionStart);
    // Work in progress on open cases
    const open = [...this.cases.values()].filter((c) => c.status !== 'closed').sort((a, b) => a.createdAt - b.createdAt);
    for (const c of open) {
      const roll = rng.next();
      if (c.createdAt > this.sessionStart - 40 * MIN) continue;
      if (roll < 0.35) {
        const u = rng.pick(TEAM.filter((x) => x.role === 'L1'));
        const at = c.createdAt + rng.int(5, 40) * MIN;
        if (at >= this.sessionStart) continue;
        c.assignee = u.id; c.status = 'in_review'; c.firstActionAt = at; c.updatedAt = at;
        this.auditLog(u, 'CASE_CLAIMED', c.id, `Claimed by ${u.name}`, at);
        if (roll < 0.15 && c.band === 'high') {
          const at2 = Math.min(this.sessionStart - MIN, at + rng.int(5, 30) * MIN);
          c.status = 'contacted';
          c.notes.push({ id: this.nextId('NT', 0), ts: at2, by: u.id, kind: 'contact', text: 'Payment held. Left voicemail asking the customer to call the fraud line on the number on their card.' });
          this.auditLog(u, 'HOLD_AND_CONTACT', c.id, 'Scam indicators present', at2);
        }
      }
    }
    // Seed each inbox with what happened in the last few hours.
    for (const c of open) {
      if (c.createdAt < this.sessionStart - 8 * HOUR) continue;
      const who = c.assignee ? [c.assignee] : c.band === 'high' ? INVESTIGATORS : [];
      this.notify(who, { kind: c.assignee ? 'assignment' : 'alert', title: c.assignee ? `${c.id} is in your queue` : `New high risk case ${c.id}`, body: `${TYPOLOGY_LABEL[c.typology]}, score ${c.score}`, caseId: c.id }, c.firstActionAt ?? c.createdAt);
    }
    for (const c of [...this.cases.values()].filter((x) => x.sar?.status === 'draft')) this.notify(LEADS, { kind: 'sar', title: `SAR draft for ${c.id}`, body: 'Waiting for nominated officer approval', caseId: c.id }, c.sar!.draftedAt);
    this.clock = this.sessionStart;
  }

  private simulateClosure(caseId: string, at: number, rng: Rng) {
    const c = this.cases.get(caseId);
    if (!c || c.status === 'closed') return;
    const alerts = c.alertIds.map((id) => this.alerts.get(id)!);
    const fraud = alerts.some((a) => this.truthOf(a.txId)?.fraud);
    const mule = alerts.some((a) => this.truthOf(a.txId)?.scenario === 'mule');
    const l1 = rng.pick(TEAM.filter((x) => x.role === 'L1'));
    const l2 = TEAM.find((x) => x.role === 'L2')!;
    const claimAt = c.createdAt + Math.round((at - c.createdAt) * rng.float(0.1, 0.35));
    c.assignee = l1.id; c.firstActionAt = claimAt;
    this.auditLog(l1, 'CASE_CLAIMED', c.id, `Claimed by ${l1.name}`, claimAt);
    if (c.band === 'high') {
      const holdAt = claimAt + rng.int(2, 10) * MIN;
      this.auditLog(l1, 'HOLD_AND_CONTACT', c.id, 'Scam indicators present', Math.min(holdAt, at - MIN));
      c.notes.push({ id: this.nextId('NT', 0), ts: Math.min(holdAt, at - MIN), by: l1.id, kind: 'contact', text: fraud ? 'Called customer on number held on file.' : 'Called customer on number held on file; customer explained the payment.' });
    }
    const action: CloseAction = mule ? 'restrict_mule' : fraud ? 'confirm_fraud' : 'clear';
    const reasonCode = rng.pick(reasonCodesFor(action, c.typology));
    const value = alerts.reduce((a, x) => a + x.amount, 0);
    if (value >= this.config.fourEyesAmount) {
      this.auditLog(l1, 'APPROVAL_REQUESTED', c.id, `${actionLabel(action)}: ${reasonCode}`, at - rng.int(3, 15) * MIN);
      this.applyClose(c, action, reasonCode, fraud ? 'Evidence reviewed and confirmed on call.' : 'Customer confirmed payment purpose.', l2, at);
      this.auditLog(l2, 'APPROVED', c.id, `Four eyes approval of ${actionLabel(action).toLowerCase()}`, at);
    } else {
      this.applyClose(c, action, reasonCode, fraud ? 'Evidence reviewed and confirmed on call.' : 'Customer confirmed payment purpose.', l1, at);
    }
    c.closedBy = value >= this.config.fourEyesAmount ? l2.id : l1.id;
    if (fraud && rng.chance(0.7)) {
      c.sar = { status: 'approved', text: sarNarrative(this.copilotInput(c), OUTCOME_LABEL[c.outcome!]), draftedAt: at + 30 * MIN, draftedBy: l1.id, approvedBy: 'u5', approvedAt: at + 4 * HOUR };
    }
  }

  // ---------- core pipeline ----------
  /** Score an outbound payment, record it, and raise an alert when it reaches the medium band. */
  private processPayment(tx: Transaction, source: Alert['source']): Alert | undefined {
    const { features, result } = this.engine.evaluate(tx, this.watchlist);
    this.records.push({ txId: tx.id, ts: tx.ts, features, truth: this.truthOf(tx.id) });
    const restrictedBy = this.restricted.get(tx.customerId);
    if (restrictedBy) {
      // Account already restricted: the payment is stopped and filed against the original case.
      const c = this.cases.get(restrictedBy)!;
      const blocked: Alert = {
        id: this.nextId('AL', 40000), txId: tx.id, caseId: c.id, customerId: tx.customerId, ts: tx.ts, amount: tx.amount,
        payeeName: features.payeeName, beneficiaryKey: features.beneficiaryKey, score: result.score, band: result.band,
        typology: result.typology, fired: result.fired, trust: result.trust, features, status: 'blocked', source, configVersion: this.config.version,
      };
      this.alerts.set(blocked.id, blocked);
      this.recordAlert.set(tx.id, blocked.id);
      c.alertIds.push(blocked.id);
      this.auditLog(SYSTEM, 'PAYMENT_BLOCKED', blocked.id, `${gbpS(tx.amount)} to ${features.payeeName} stopped: account restricted under ${c.id}`, tx.ts);
      if (!this.boot) this.pushFeed({ ts: tx.ts, kind: 'decision', band: 'high', text: `Blocked ${gbpS(tx.amount)} from restricted account (${c.id})`, ref: c.id });
      return undefined;
    }
    if (!this.boot) {
      this.pushFeed({ ts: tx.ts, kind: 'payment', band: result.band, text: `${gbpS(tx.amount)} to ${features.payeeName} scored ${result.score}`, ref: tx.id });
      this.stream.push({ ts: Math.max(tx.ts, this.clock - 1), score: result.score, band: result.band, amount: tx.amount, payee: features.payeeName, customerId: tx.customerId });
      if (this.stream.length > 2000) this.stream.splice(0, this.stream.length - 2000);
    }
    if (result.score < this.config.mediumAt) return undefined;
    const alert: Alert = {
      id: this.nextId('AL', 40000), txId: tx.id, caseId: '', customerId: tx.customerId, ts: tx.ts, amount: tx.amount,
      payeeName: features.payeeName, beneficiaryKey: features.beneficiaryKey, score: result.score, band: result.band,
      typology: result.typology, fired: result.fired, trust: result.trust, features,
      status: result.band === 'high' ? 'held' : 'released', source, configVersion: this.config.version,
      customerAnswer: result.band === 'medium' ? 'no' : undefined,
    };
    this.alerts.set(alert.id, alert);
    this.recordAlert.set(tx.id, alert.id);
    let c = [...this.cases.values()].find((x) => x.customerId === tx.customerId && x.status !== 'closed');
    if (!c) {
      c = {
        id: this.nextId('VT', 20000), customerId: tx.customerId, alertIds: [], createdAt: tx.ts, updatedAt: tx.ts, status: 'new',
        score: 0, band: 'low', typology: alert.typology, slaDueAt: tx.ts + SLA_MIN[alert.band] * MIN, notes: [],
      };
      this.cases.set(c.id, c);
    }
    c.alertIds.push(alert.id);
    alert.caseId = c.id;
    if (alert.score > c.score) {
      c.score = alert.score; c.band = alert.band; c.typology = alert.typology;
      c.slaDueAt = Math.min(c.slaDueAt, tx.ts + SLA_MIN[alert.band] * MIN);
    }
    c.updatedAt = tx.ts;
    this.auditLog(SYSTEM, 'ALERT_RAISED', alert.id, `Score ${alert.score} (${alert.band}) on ${gbpS(alert.amount)} to ${alert.payeeName}; ${alert.band === 'high' ? 'payment held' : 'customer shown scam check'}; case ${c.id}`, this.boot ? tx.ts : this.clock);
    this.pushFeed({ ts: this.boot ? tx.ts : this.clock, kind: 'alert', band: alert.band, text: `${TYPOLOGY_LABEL[alert.typology]}: ${gbpS(alert.amount)} to ${alert.payeeName}, score ${alert.score}`, ref: c.id });
    return alert;
  }

  private applyClose(c: Case, action: CloseAction, reasonCode: string, note: string, by: User, at: number) {
    const outcome: Outcome = action === 'clear' ? 'genuine' : action === 'restrict_mule' ? 'mule_restricted' : 'fraud_confirmed';
    c.status = 'closed'; c.outcome = outcome; c.reasonCode = reasonCode; c.closedAt = at; c.updatedAt = at; c.closedBy = by.id; c.pending = undefined;
    c.notes.push({ id: this.nextId('NT', 0), ts: at, by: by.id, kind: 'decision', text: `${OUTCOME_LABEL[outcome]}: ${reasonCode}. ${note}`.trim() });
    const alerts = c.alertIds.map((id) => this.alerts.get(id)!);
    for (const a of alerts) {
      if (outcome === 'genuine' && a.status === 'held') a.status = 'released';
      if (outcome !== 'genuine' && a.status === 'held') a.status = 'blocked';
    }
    this.auditLog(by, 'CASE_CLOSED', c.id, `${OUTCOME_LABEL[outcome]}: ${reasonCode}`, at);
    if (!this.boot) {
      const involved = new Set(c.notes.map((n) => n.by).filter((id) => TEAM.some((t) => t.id === id)));
      involved.delete(by.id);
      this.notify([...involved], { kind: 'decision', title: `${c.id} closed as ${OUTCOME_LABEL[outcome].toLowerCase()}`, body: `${by.name}: ${reasonCode}`, caseId: c.id, from: by.id }, at);
    }
    this.pushFeed({ ts: at, kind: 'decision', text: `${c.id} closed as ${OUTCOME_LABEL[outcome].toLowerCase()} by ${by.name}`, ref: c.id });
    if (outcome !== 'genuine') {
      const keys = new Set(alerts.map((a) => a.beneficiaryKey).filter(Boolean));
      if (outcome === 'mule_restricted') {
        this.restricted.set(c.customerId, c.id);
        for (const acc of this.engine.store.accountsByCustomer.get(c.customerId) ?? []) keys.add(`${acc.sortCode}/${acc.number}`);
      }
      for (const k of keys) {
        if (this.watchlist.has(k)) continue;
        this.watchlist.add(k);
        this.watchReasons.set(k, c.id);
        this.auditLog(by, 'WATCHLIST_ADDED', k.replace(/^(.{2}).*(.{4})$/, '$1•• ••••$2'), `Linked to ${c.id}`, at);
      }
      this.rescoreForWatchlist(at);
    }
  }

  /** Score again any open alert whose receiving account has just been watchlisted. */
  private rescoreForWatchlist(at: number) {
    for (const a of this.alerts.values()) {
      const c = this.cases.get(a.caseId)!;
      if (c.status === 'closed' || a.features.watchlisted || !this.watchlist.has(a.beneficiaryKey)) continue;
      a.features = { ...a.features, watchlisted: true };
      const before = a.score;
      this.applyScore(a, scoreFn(a.features, this.config));
      this.auditLog(SYSTEM, 'ALERT_RESCORED', a.id, `Receiving account watchlisted; score ${before} to ${a.score}`, at);
      this.refreshCase(c);
    }
  }

  private applyScore(a: Alert, r: ReturnType<typeof scoreFn>) {
    a.score = r.score; a.band = r.band; a.typology = r.typology; a.fired = r.fired; a.trust = r.trust; a.configVersion = this.config.version;
  }
  private refreshCase(c: Case) {
    const alerts = c.alertIds.map((id) => this.alerts.get(id)!);
    const top = alerts.reduce((m, a) => (a.score > m.score ? a : m), alerts[0]);
    c.score = top.score; c.band = top.band; c.typology = top.typology;
  }

  // ---------- dispatch ----------
  dispatch(action: Action) {
    this.clock = action.at;
    this.apply(action);
    this.log.push(action);
    this.emit();
  }
  replay(actions: Action[]) {
    for (const a of actions) {
      this.clock = a.at;
      try { this.apply(a); this.log.push(a); } catch { /* skip actions no longer valid */ }
    }
    this.emit();
  }

  private requireCase(id: string) {
    const c = this.cases.get(id);
    if (!c) throw new Error(`Case ${id} not found`);
    return c;
  }
  /** A case that can still be worked: not closed and not parked with an approver. */
  private requireWorkable(id: string) {
    const c = this.requireCase(id);
    if (c.status === 'closed') throw new Error(`${c.id} is closed`);
    if (c.status === 'awaiting_approval') throw new Error(`${c.id} is waiting for four eyes approval`);
    if (c.status === 'escalated' && this.user.role === 'L1') throw new PermissionError(`${c.id} has been escalated; a Senior Analyst now decides it.`);
    return c;
  }
  private claimIfFree(c: Case) {
    if (!c.assignee) { c.assignee = this.user.id; this.auditLog(this.user, 'CASE_CLAIMED', c.id, `Claimed by ${this.user.name}`); }
    if (!c.firstActionAt) c.firstActionAt = this.clock;
  }

  private apply(a: Action): unknown {
    const u = this.user;
    switch (a.type) {
      case 'login':
        this.user = ACCOUNTS[a.role]; this.loggedIn = true;
        this.auditLog(this.user, 'SIGNED_IN', this.user.id, `${this.user.name} signed in as ${ROLE_LABEL[a.role]}`);
        return;
      case 'logout':
        this.auditLog(this.user, 'SIGNED_OUT', this.user.id, `${this.user.name} signed out`);
        this.loggedIn = false;
        return;
      case 'switch_role':
        this.auditLog(this.user, 'SIGNED_OUT', this.user.id, `${this.user.name} signed out`);
        this.user = ACCOUNTS[a.role];
        this.auditLog(this.user, 'SIGNED_IN', this.user.id, `${this.user.name} signed in as ${ROLE_LABEL[a.role]}`);
        return;
      case 'notif_read':
        for (const n of this.notifications) if (n.to === u.id && (a.ids.length === 0 || a.ids.includes(n.id))) n.read = true;
        return;
      case 'tick': return this.liveTick(a.n);
      case 'assign': {
        const c = this.requireCase(a.caseId);
        if (c.status === 'closed') throw new Error(`${c.id} is closed`);
        if (!TEAM.some((x) => x.id === a.userId)) throw new Error('Unknown team member');
        if (a.userId !== u.id && !can(u.role, 'approve')) throw new PermissionError('Only a Senior Analyst or Crime Lead can assign cases to others.');
        c.assignee = a.userId; c.updatedAt = a.at;
        if (c.status === 'new') c.status = 'in_review';
        if (!c.firstActionAt) c.firstActionAt = a.at;
        this.auditLog(u, 'CASE_ASSIGNED', c.id, `Assigned to ${userById(a.userId)?.name}`);
        if (a.userId !== u.id) this.notify([a.userId], { kind: 'assignment', title: `${c.id} assigned to you`, body: `By ${u.name}. ${TYPOLOGY_LABEL[c.typology]}, score ${c.score}`, caseId: c.id, from: u.id });
        return;
      }
      case 'hold': {
        const c = this.requireWorkable(a.caseId);
        if (!a.reasonCode) throw new Error('A reason code is required');
        this.claimIfFree(c);
        c.status = 'contacted'; c.updatedAt = a.at;
        for (const id of c.alertIds) { const al = this.alerts.get(id)!; if (al.status === 'released' && a.at - al.ts < 30 * MIN) al.status = 'held'; }
        c.notes.push({ id: this.nextId('NT', 0), ts: a.at, by: u.id, kind: 'contact', text: `Held and contacting customer. ${a.reasonCode}. ${a.note}`.trim() });
        this.auditLog(u, 'HOLD_AND_CONTACT', c.id, a.reasonCode);
        return;
      }
      case 'customer_response': {
        const c = this.requireCase(a.caseId);
        if (c.status !== 'contacted') throw new Error('Customer has not been contacted yet');
        c.notes.push({ id: this.nextId('NT', 0), ts: a.at, by: u.id, kind: 'contact', text: a.response === 'genuine' ? 'Customer called back on verified number and confirmed they made the payment knowingly.' : 'Customer called back and said they were told to move the money by someone claiming to be from the bank.' });
        this.auditLog(u, 'CUSTOMER_RESPONSE', c.id, a.response === 'genuine' ? 'Customer confirmed payment' : 'Customer disclosed scam');
        c.status = 'in_review'; c.updatedAt = a.at;
        return;
      }
      case 'escalate': {
        if (u.role !== 'L1') throw new PermissionError('Only an investigator escalates; seniors decide the case.');
        const c = this.requireWorkable(a.caseId);
        if (c.status === 'escalated') throw new Error(`${c.id} is already with a Senior Analyst`);
        if (!a.reasonCode) throw new Error('A reason code is required');
        this.claimIfFree(c);
        c.status = 'escalated'; c.assignee = TEAM.find((x) => x.role === 'L2')!.id; c.updatedAt = a.at;
        c.notes.push({ id: this.nextId('NT', 0), ts: a.at, by: u.id, kind: 'decision', text: `Escalated to Senior Analyst. ${a.reasonCode}. ${a.note}`.trim() });
        this.auditLog(u, 'ESCALATED', c.id, a.reasonCode);
        this.notify(SENIORS, { kind: 'escalation', title: `${c.id} escalated to you`, body: `${u.name}: ${a.reasonCode}${a.note ? `. ${a.note}` : ''}`, caseId: c.id, from: u.id });
        return;
      }
      case 'close': {
        const c = this.requireCase(a.caseId);
        if (c.status === 'closed') throw new Error('Case already closed');
        if (!a.reasonCode) throw new Error('A reason code is required');
        if (c.status === 'escalated' && u.role === 'L1') throw new PermissionError(`${c.id} has been escalated; a Senior Analyst now decides it.`);
        if (c.status === 'awaiting_approval' && !can(u.role, 'approve')) throw new Error(`${c.id} is already waiting for approval`);
        this.claimIfFree(c);
        const value = this.caseValue(c);
        if (value >= this.config.fourEyesAmount && !can(u.role, 'approve')) {
          c.status = 'awaiting_approval'; c.updatedAt = a.at;
          c.pending = { action: a.action, by: u.id, at: a.at, reasonCode: a.reasonCode, note: a.note };
          c.notes.push({ id: this.nextId('NT', 0), ts: a.at, by: u.id, kind: 'decision', text: `Requested approval: ${actionLabel(a.action)}. ${a.reasonCode}. ${a.note}`.trim() });
          this.auditLog(u, 'APPROVAL_REQUESTED', c.id, `${actionLabel(a.action)}: ${a.reasonCode} (${gbpS(value)} needs four eyes)`);
          this.notify([...SENIORS, ...LEADS], { kind: 'approval', title: `Approval needed on ${c.id}`, body: `${u.name} wants to ${actionLabel(a.action).toLowerCase()} (${gbpS(value)})`, caseId: c.id, from: u.id });
          return;
        }
        this.applyClose(c, a.action, a.reasonCode, a.note, u, a.at);
        return;
      }
      case 'approve': {
        const c = this.requireCase(a.caseId);
        if (!c.pending) throw new Error('Nothing to approve');
        if (!can(u.role, 'approve')) throw new PermissionError('Only a Senior Analyst or Crime Lead can approve.');
        if (c.pending.by === u.id) throw new PermissionError('Four eyes rule: you cannot approve your own request.');
        const p = c.pending;
        this.resolveApprovalNotifs(c.id);
        this.auditLog(u, 'APPROVED', c.id, `Four eyes approval of ${actionLabel(p.action).toLowerCase()} requested by ${userById(p.by)?.name}`);
        this.notify([p.by], { kind: 'decision', title: `Approved: ${c.id}`, body: `${u.name} approved your request to ${actionLabel(p.action).toLowerCase()}`, caseId: c.id, from: u.id });
        this.applyClose(c, p.action, p.reasonCode, p.note, u, a.at);
        return;
      }
      case 'reject': {
        const c = this.requireCase(a.caseId);
        if (!c.pending) throw new Error('Nothing to reject');
        if (!can(u.role, 'approve')) throw new PermissionError('Only a Senior Analyst or Crime Lead can reject.');
        c.notes.push({ id: this.nextId('NT', 0), ts: a.at, by: u.id, kind: 'decision', text: `Approval rejected: ${a.note}` });
        this.resolveApprovalNotifs(c.id);
        this.auditLog(u, 'REJECTED', c.id, a.note || 'Rejected');
        this.notify([c.pending.by], { kind: 'returned', title: `${c.id} returned to you`, body: `${u.name}: ${a.note || 'Needs more evidence'}`, caseId: c.id, from: u.id });
        c.assignee = c.pending.by;
        c.pending = undefined; c.status = 'in_review'; c.updatedAt = a.at;
        return;
      }
      case 'note': {
        const c = this.requireCase(a.caseId);
        if (!a.text.trim()) throw new Error('A note cannot be empty');
        c.notes.push({ id: this.nextId('NT', 0), ts: a.at, by: u.id, kind: 'note', text: a.text });
        this.auditLog(u, 'NOTE_ADDED', c.id, a.text.slice(0, 80));
        return;
      }
      case 'reveal':
        this.revealed.push({ customerId: a.customerId, field: a.field, reason: a.reason, at: a.at, by: u.id });
        this.auditLog(u, 'PII_REVEALED', a.customerId, `${a.field}: ${a.reason}`);
        return;
      case 'sar_draft': {
        const c = this.requireCase(a.caseId);
        if (c.outcome === 'genuine' || !c.outcome) throw new Error('SAR drafts need a confirmed fraud or mule case');
        if (c.sar?.status === 'approved') throw new Error('This SAR is approved and final');
        c.sar = { status: 'draft', text: sarNarrative(this.copilotInput(c), OUTCOME_LABEL[c.outcome]), draftedAt: a.at, draftedBy: u.id };
        this.auditLog(u, 'SAR_DRAFTED', c.id, 'Draft created from case evidence');
        this.notify(LEADS, { kind: 'sar', title: `SAR draft for ${c.id}`, body: `Drafted by ${u.name}; needs nominated officer approval`, caseId: c.id, from: u.id });
        return;
      }
      case 'sar_approve': {
        const c = this.requireCase(a.caseId);
        if (!c.sar) throw new Error('No SAR draft');
        if (c.sar.status === 'approved') throw new Error('This SAR is already approved');
        if (!can(u.role, 'sar_approve')) throw new PermissionError('Only the Financial Crime Lead can approve a SAR.');
        c.sar = { ...c.sar, status: 'approved', approvedBy: u.id, approvedAt: a.at };
        this.auditLog(u, 'SAR_APPROVED', c.id, 'Approved for submission by nominated officer');
        this.notify([c.sar.draftedBy], { kind: 'sar', title: `SAR approved for ${c.id}`, body: `${u.name} approved it for submission`, caseId: c.id, from: u.id });
        return;
      }
      case 'publish_config': {
        if (!can(u.role, 'configure')) throw new PermissionError('Only the Financial Crime Lead can publish rule changes.');
        if (!a.reason || a.reason.trim().length < 10) throw new Error('Give a reason for the change (at least 10 characters). It is written to the audit log.');
        const k = a.config;
        if (!(k.mediumAt >= 1 && k.highAt <= 100 && k.mediumAt < k.highAt)) throw new Error('Thresholds must satisfy 1 ≤ medium < high ≤ 100');
        if (!(k.fourEyesAmount > 0) || !(k.curve > 0)) throw new Error('Approval limit and curve must be positive');
        if (Object.values(k.weights).some((w) => !Number.isFinite(w))) throw new Error('Every weight must be a number');
        const cfg: EngineConfig = { ...a.config, version: this.config.version + 1, publishedAt: a.at, publishedBy: u.name };
        this.config = cfg;
        this.engine.config = cfg;
        this.configHistory.push({ config: cfg, summary: a.summary, reason: a.reason.trim() });
        let changed = 0;
        for (const al of this.alerts.values()) {
          const c = this.cases.get(al.caseId)!;
          if (c.status === 'closed') continue;
          const before = al.band;
          this.applyScore(al, scoreFn(al.features, cfg));
          if (before !== al.band) changed++;
          this.refreshCase(c);
        }
        this.auditLog(u, 'CONFIG_PUBLISHED', `v${cfg.version}`, `${a.summary}. Reason: ${a.reason.trim()}; ${changed} open alerts changed band`);
        this.pushFeed({ ts: a.at, kind: 'config', text: `Rule set v${cfg.version} published by ${u.name}` });
        this.notify([...INVESTIGATORS, ...SENIORS], { kind: 'config', title: `Rule set v${cfg.version} is live`, body: `${a.summary}. ${changed} open alerts changed band.`, from: u.id });
        return;
      }
      case 'rollback_config': {
        if (!can(u.role, 'configure')) throw new PermissionError('Only the Financial Crime Lead can roll back rule changes.');
        const target = this.configHistory.find((h) => h.config.version === a.toVersion);
        if (!target) throw new Error(`Rule set v${a.toVersion} not found`);
        if (a.toVersion === this.config.version) throw new Error(`v${a.toVersion} is already live`);
        // A rollback is a new published version with the old settings, so history is never rewritten.
        return this.apply({ type: 'publish_config', at: a.at, config: structuredClone(target.config), summary: `Rollback to v${a.toVersion}`, reason: a.reason });
      }
      case 'sim_pay': return this.simPay(a.spec);
      case 'sim_answer': return this.simAnswer(a.simId, a.answer);
      case 'lab_step': return this.labStep(a.runId, a.kind, a.step);
      case 'policy_check': {
        const text = a.text.trim();
        if (text.length < 40) throw new Error('The document is too short to check. Upload or paste the full policy.');
        if (text.length > 200_000) throw new Error('The document is too long for this prototype (200,000 characters at most).');
        const output = checkPolicy(text);
        const id = this.nextId('POL', 100);
        this.policyChecks.push({ id, at: a.at, by: u.id, customer: a.customer.trim() || 'Unnamed customer', docName: a.docName, text, output, reviews: new Map(), drift: a.drift });
        const gaps = output.results.filter((r) => r.status === 'missing').length;
        const partial = output.results.filter((r) => r.status === 'partial').length;
        this.auditLog(u, 'POLICY_CHECKED', id, `${a.customer} · ${a.docName} · score ${output.score.score} (${output.score.rag}) · ${gaps} missing, ${partial} partial`);
        if (a.drift) this.auditLog(SYSTEM, 'PROFILE_DRIFT', id, a.drift);
        return;
      }
      case 'policy_sar_draft': {
        const chk = this.policyChecks.find((c) => c.id === a.checkId);
        if (!chk) throw new Error(`Policy check ${a.checkId} not found`);
        if (!chk.drift) throw new Error('A SAR draft needs suspicious activity on the account, not only policy gaps.');
        if (chk.sar?.status === 'approved') throw new Error('This SAR is approved and final');
        if (a.text.trim().length < 50) throw new Error('The SAR narrative is too short.');
        chk.sar = { status: 'draft', text: a.text, draftedAt: a.at, draftedBy: u.id };
        this.auditLog(u, 'SAR_DRAFTED', chk.id, `AML incident for ${chk.customer}; needs nominated officer approval`);
        this.notify(LEADS, { kind: 'sar', title: `SAR draft for ${chk.customer}`, body: `Drafted by ${u.name} from AML check ${chk.id}; needs nominated officer approval`, from: u.id });
        return;
      }
      case 'policy_sar_approve': {
        const chk = this.policyChecks.find((c) => c.id === a.checkId);
        if (!chk?.sar) throw new Error('No SAR draft');
        if (chk.sar.status === 'approved') throw new Error('This SAR is already approved');
        if (!can(u.role, 'sar_approve')) throw new PermissionError('Only the Financial Crime Lead can approve a SAR.');
        chk.sar = { ...chk.sar, status: 'approved', approvedBy: u.id, approvedAt: a.at };
        this.auditLog(u, 'SAR_APPROVED', chk.id, `Approved for submission by nominated officer (${chk.customer})`);
        this.notify([chk.sar.draftedBy], { kind: 'sar', title: `SAR approved for ${chk.customer}`, body: `${u.name} approved it for submission`, from: u.id });
        return;
      }
      case 'policy_review': {
        const chk = this.policyChecks.find((c) => c.id === a.checkId);
        if (!chk) throw new Error(`Policy check ${a.checkId} not found`);
        if (!can(u.role, 'approve')) throw new PermissionError('Only a Senior Analyst or the Financial Crime Lead can sign off policy results.');
        if (!OBLIGATIONS.some((o) => o.id === a.obligationId)) throw new Error('Unknown obligation');
        const engine = chk.output.results.find((r) => r.id === a.obligationId)!;
        if (a.decision === 'overridden') {
          if (a.note.trim().length < 5) throw new Error('An override needs a reason of at least 5 characters.');
          if (a.status !== 'missing' && !engine.quote) throw new Error('No quote, no pass: a result with no policy sentence cannot be raised above Missing.');
        }
        const status = a.decision === 'approved' ? engine.status : a.status;
        chk.reviews.set(a.obligationId, { obligationId: a.obligationId, decision: a.decision, status, note: a.note.trim(), by: u.id, at: a.at });
        this.auditLog(u, a.decision === 'approved' ? 'POLICY_APPROVED' : 'POLICY_OVERRIDDEN', `${chk.id}/${a.obligationId}`,
          a.decision === 'approved' ? `${POLICY_STATUS_LABEL[status]} confirmed` : `${POLICY_STATUS_LABEL[engine.status]} changed to ${POLICY_STATUS_LABEL[status]}: ${a.note.trim()}`);
        return;
      }
    }
  }

  caseValue(c: Case) { return c.alertIds.reduce((s, id) => s + this.alerts.get(id)!.amount, 0); }

  // ---------- live traffic ----------
  private liveTick(n: number) {
    const rng = new Rng((this.seed * 31 + n * 7919) >>> 0);
    this.b.rng = rng;
    // Payments arrive in bursts, like real traffic: anywhere from none to five in a tick.
    const k = rng.weighted([[0, 22], [1, 30], [2, 22], [3, 14], [4, 8], [5, 4]] as const);
    const T = this.clock;
    for (let i = 0; i < k; i++) {
      this.clock = T - rng.int(0, LIVE_MS - 1);
      this.liveEvent(rng);
    }
    this.clock = T;
  }

  private liveEvent(rng: Rng) {
    const b = this.b;
    const pool = [...b.profiles.keys()];
    const custId = rng.pick(pool);
    const prof = b.profiles.get(custId)!;
    const before = this.snapLengths();
    const cust = this.customer(custId);
    const roll = rng.next();
    if (roll < 0.86) {
      const payee = rng.pick(prof.known);
      const base = cust.segment === 'business' ? 1400 : 75;
      const tx = b.pay({ customerId: custId, account: b.current(custId), payee, amount: rng.amount(base, 0.6), ts: this.clock, reference: rng.pick(['DINNER', 'THANKS', 'BILLS', 'ORDER', 'INVOICE']), onCall: rng.chance(0.02), label: { fraud: false, scenario: 'background' } });
      this.ingestNew(before);
      this.processPayment(tx, 'live');
    } else if (roll < 0.93) {
      const np = b.addPayee({ customerId: custId, name: b.personName(), kind: 'person', beneficiaryKey: b.key(), bank: rng.pick(BANKS), addedAt: this.clock - rng.int(1, 5) * MIN, cop: rng.chance(0.85) ? 'match' : 'close', beneficiaryOpenedAt: this.clock - rng.int(300, 3000) * DAY });
      b.addEvent({ ts: np.addedAt, customerId: custId, kind: 'payee_added', detail: `New payee ${np.name} added (CoP ${np.cop})`, payeeId: np.id });
      const tx = b.pay({ customerId: custId, account: b.current(custId), payee: np, amount: rng.amount(rng.chance(0.06) ? 700 : 90, 0.7), ts: this.clock, reference: rng.pick(['SHARE', 'TICKETS', 'DEPOSIT']), label: { fraud: false, scenario: 'background' } });
      this.ingestNew(before);
      this.pushFeed({ ts: np.addedAt, kind: 'event', text: `${cust.name.split(' ')[0]} added payee ${np.name} (CoP ${np.cop})` });
      this.processPayment(tx, 'live');
    } else {
      const kind = rng.pick(['login_new_location', 'password_reset'] as const);
      b.addEvent({ ts: this.clock, customerId: custId, kind, detail: kind === 'password_reset' ? 'Password reset by customer' : 'Login from a new location', city: kind === 'login_new_location' ? rng.pick(['Paris', 'Dublin', 'Lisbon']) : undefined });
      this.ingestNew(before);
      this.pushFeed({ ts: this.clock, kind: 'event', text: kind === 'password_reset' ? `Password reset on acct of ${cust.name.split(' ')[0]}` : `${cust.name.split(' ')[0]} logged in from a new location` });
    }
  }

  private snapLengths() {
    const s = this.gen.snapshot;
    return { t: s.transactions.length, s: s.sessions.length, e: s.events.length, c: s.contacts.length, p: s.payees.length, d: s.devices.length };
  }
  private ingestNew(before: ReturnType<Platform['snapLengths']>) {
    const s = this.gen.snapshot;
    this.engine.ingest({
      transactions: s.transactions.slice(before.t), sessions: s.sessions.slice(before.s), events: s.events.slice(before.e),
      contacts: s.contacts.slice(before.c), payees: s.payees.slice(before.p), devices: s.devices.slice(before.d),
    });
  }

  // ---------- customer simulator ----------
  private simPay(spec: SimSpec) {
    if (!Number.isFinite(spec.amount) || spec.amount <= 0 || spec.amount > 1_000_000) throw new Error('Enter an amount between £0.01 and £1,000,000');
    if (!this.engine.store.customers.has(spec.customerId)) throw new Error('Unknown customer');
    if (spec.payeeMode === 'known' && !this.engine.store.payees.get(spec.knownPayeeId ?? '')) throw new Error('Unknown payee');
    const b = this.b;
    const available = this.engine.store.balanceBefore(b.current(spec.customerId).id, this.clock + 1);
    if (spec.amount > available) throw new Error(`Not enough money in the account: the available balance is £${Math.max(0, available).toLocaleString('en-GB', { maximumFractionDigits: 2 })}.`);
    const rng = new Rng((this.clock % 100000) * 13 + spec.amount);
    b.rng = rng;
    const before = this.snapLengths();
    const T = this.clock;
    const cust = this.customer(spec.customerId);
    let payee: Payee;
    if (spec.payeeMode === 'known' && spec.knownPayeeId) payee = this.engine.store.payees.get(spec.knownPayeeId)!;
    else {
      payee = b.addPayee({ customerId: cust.id, name: spec.newPayeeName || b.personName(), kind: 'person', beneficiaryKey: b.key(), bank: rng.pick(BANKS), addedAt: T - 2 * MIN, cop: spec.cop, beneficiaryOpenedAt: T - (spec.newAccount ? rng.int(3, 20) : rng.int(400, 3000)) * DAY });
      b.addEvent({ ts: payee.addedAt, customerId: cust.id, kind: 'payee_added', detail: `New payee ${payee.name} added (CoP ${spec.cop.replace('_', ' ')})`, payeeId: payee.id });
    }
    if (spec.simSwap) b.addEvent({ ts: T - 6 * HOUR, customerId: cust.id, kind: 'sim_swap', detail: 'Mobile number moved to a new SIM (carrier signal)' });
    let device: string | undefined;
    if (spec.newDevice) {
      const d = b.addDevice(cust.id, T - 15 * MIN, 'Android (unknown model)');
      b.addEvent({ ts: d.firstSeen, customerId: cust.id, kind: 'new_device', detail: `New device registered: ${d.label}`, deviceId: d.id });
      device = d.id;
    }
    const tx = b.pay({ customerId: cust.id, account: b.current(cust.id), payee, amount: spec.amount, ts: T, reference: spec.reference || 'PAYMENT', onCall: spec.onCall, remote: spec.remoteAccess, device, dwell: spec.onCall || spec.remoteAccess ? 120 : 9, duration: spec.onCall ? 600 : 90 });
    this.gen.truth.delete(tx.id); // user created payment: no ground truth
    this.ingestNew(before);
    const alert = this.processPayment(tx, 'simulator');
    const { result } = this.engine.evaluate(tx, this.watchlist);
    const sim: SimResult = {
      id: this.nextId('SIM', 0), spec, txId: tx.id, score: alert?.score ?? result.score, band: alert?.band ?? result.band,
      fired: alert?.fired ?? result.fired, trust: alert?.trust ?? result.trust, alertId: alert?.id, caseId: alert?.caseId,
      stage: !alert ? 'done' : alert.band === 'high' ? 'held' : 'question', at: T,
    };
    if (alert && alert.band === 'medium') { alert.status = 'held'; alert.customerAnswer = undefined; }
    this.sims.set(sim.id, sim);
    this.auditLog(this.user, 'SIM_PAYMENT', tx.id, `Customer app payment ${gbpS(spec.amount)} to ${payee.name}: score ${sim.score}`);
  }

  private simAnswer(simId: string, answer: 'yes' | 'no') {
    const sim = this.sims.get(simId);
    if (!sim || sim.stage !== 'question' || !sim.alertId) throw new Error('No question pending');
    sim.answer = answer;
    const alert = this.alerts.get(sim.alertId)!;
    alert.customerAnswer = answer;
    const c = this.cases.get(alert.caseId)!;
    if (answer === 'yes') {
      const before = this.snapLengths();
      this.b.addContact({ ts: this.clock, customerId: alert.customerId, channel: 'chat', summary: 'In app scam check: customer said someone asked them to move money to a safe account and told them what to say' });
      this.ingestNew(before);
      const f = this.engine.store.compute(this.engine.store.txById.get(alert.txId)!, this.watchlist);
      alert.features = { ...f, contactSafeAccount7d: 'In app scam check: customer said someone asked them to move money to a safe account and told them what to say' };
      this.applyScore(alert, scoreFn(alert.features, this.config));
      alert.status = 'held';
      this.refreshCase(c);
      c.slaDueAt = Math.min(c.slaDueAt, this.clock + SLA_MIN.high * MIN);
      sim.stage = 'held'; sim.score = alert.score; sim.band = alert.band; sim.fired = alert.fired;
      this.auditLog(SYSTEM, 'ALERT_RESCORED', alert.id, `Customer answered yes to scam check; score now ${alert.score}; payment held`);
    } else {
      alert.status = 'released';
      sim.stage = 'released';
      this.auditLog(SYSTEM, 'PAYMENT_RELEASED', alert.id, 'Customer answered no to scam check; released and kept for review');
    }
    c.notes.push({ id: this.nextId('NT', 0), ts: this.clock, by: 'sys', kind: 'system', text: `In app scam check answered ${answer.toUpperCase()}.` });
  }

  // ---------- scenario lab ----------
  static readonly LAB_STEPS: Record<LabKind, string[]> = {
    safe_account: ['Fraudster calls posing as the bank fraud team', 'Customer moves savings into current account', 'Customer adds new payee while on the call', 'First payment to the "safe account"', 'Second payment minutes later'],
    account_takeover: ['SIM swap on the customer’s mobile number', 'Password reset with intercepted SMS code', 'Login from a new device abroad', 'New payee added and payment limit raised', 'Payment drains the account'],
    mule: ['Young account receives money from a victim', 'Second and third victims pay in', 'Fourth and fifth victims pay in', 'Account sends funds to a crypto exchange'],
    romance_investment: ['Customer adds an investment platform as payee', 'Small first deposit', 'Customer mentions 12% monthly returns to staff', 'Larger second deposit', 'Much larger third deposit'],
    invoice_redirection: ['Email from "supplier" announces new bank details', 'Customer amends the supplier’s bank details', 'Customer pays the usual invoice, now larger'],
    genuine_unusual: ['Customer adds conveyancing solicitor as payee', 'Customer moves savings for a house deposit', 'Customer pays the deposit from a trusted phone'],
  };

  private labStep(runId: string, kind: LabKind, step: number) {
    if (!Platform.LAB_STEPS[kind] || step < 0 || step >= Platform.LAB_STEPS[kind].length) throw new Error('Unknown scenario step');
    const b = this.b;
    let run = this.labRuns.get(runId);
    if (!run) {
      const r0 = new Rng(hashStr(runId));
      const pool = [...b.profiles.keys()].filter((id) => !this.scenarioCustomers.has(id) && this.customer(id).segment === (kind === 'invoice_redirection' ? 'business' : 'personal') && (kind === 'invoice_redirection' || !!b.savings(id))
        // The genuine scenario uses an everyday customer: active in the last 45 days and no security events this week.
        && (kind !== 'genuine_unusual' || ((this.engine.store.outFpsByCustomer.get(id)?.length ?? 0) >= 4 && !(this.engine.store.eventsByCustomer.get(id) ?? []).some((e) => (e.kind === 'password_reset' || e.kind === 'sim_swap' || e.kind === 'new_device') && e.ts > this.clock - 7 * DAY))));
      const customerId = kind === 'mule' ? this.newMule(r0, runId) : r0.pick(pool);
      this.scenarioCustomers.add(customerId);
      run = { id: runId, kind, customerId, steps: [], ctx: {} };
      this.labRuns.set(runId, run);
    }
    if (run.steps.some((s) => s.step === step)) return;
    const rng = new Rng(hashStr(runId) + step * 101);
    b.rng = rng;
    // Lab steps are placed on a realistic timeline that ends just before now.
    const offs = LAB_OFFSETS_MIN[kind];
    if (step === 0 || run.ctx.start === undefined) run.ctx.start = this.clock - (offs[offs.length - 1] + 2) * MIN;
    const T = Math.min(this.clock, Number(run.ctx.start) + offs[step] * MIN);
    const cid = run.customerId;
    const cust = this.customer(cid);
    const before = this.snapLengths();
    const label: TruthLabel = { fraud: kind !== 'genuine_unusual', scenario: kind === 'genuine_unusual' ? 'genuine_unusual' : kind === 'safe_account' ? 'safe_account' : kind, scenarioId: runId };
    const log: LabStepLog = { step, text: Platform.LAB_STEPS[kind][step], at: T };
    let tx: Transaction | undefined;
    const cur = b.current(cid);
    const payeeOf = () => this.engine.store.payees.get(String(run!.ctx.payee))!;
    switch (kind) {
      case 'safe_account':
        if (step === 0) b.addContact({ ts: T, customerId: cid, channel: 'phone', summary: 'Customer asked whether the bank security team can move money to a safe account after a call about fraud on her card' });
        if (step === 1) { const sav = b.savings(cid); if (sav) { const amt = Math.round(this.engine.store.balanceBefore(sav.id, T) * 0.9); if (amt > 0) { const o = b.addTx({ ts: T, accountId: sav.id, customerId: cid, dir: 'out', rail: 'INTERNAL', amount: amt, counterparty: 'Own current', reference: 'TRANSFER' }); b.addTx({ ts: T, accountId: cur.id, customerId: cid, dir: 'in', rail: 'INTERNAL', amount: amt, counterparty: 'Own savings', reference: 'TRANSFER', linkedTxId: o.id }); } } }
        if (step === 2) { const p = b.addPayee({ customerId: cid, name: b.personName(), kind: 'person', beneficiaryKey: b.key(), bank: rng.pick(BANKS), addedAt: T, cop: 'no_match', beneficiaryOpenedAt: T - 9 * DAY }); run.ctx.payee = p.id; b.addEvent({ ts: T, customerId: cid, kind: 'payee_added', detail: `New payee ${p.name} added (CoP no match)`, payeeId: p.id }); }
        if (step === 3 || step === 4) { const bal = this.engine.store.balanceBefore(cur.id, T); tx = b.pay({ customerId: cid, account: cur, payee: payeeOf(), amount: Math.round(bal * (step === 3 ? 0.55 : 0.85)), ts: T, reference: 'SAFE ACCOUNT', onCall: true, remote: step === 4, dwell: 150, duration: 900, label }); }
        break;
      case 'account_takeover':
        if (step === 0) b.addEvent({ ts: T, customerId: cid, kind: 'sim_swap', detail: 'Mobile number moved to a new SIM (carrier signal)' });
        if (step === 1) b.addEvent({ ts: T, customerId: cid, kind: 'password_reset', detail: 'Password reset using SMS one time code' });
        if (step === 2) { const d = b.addDevice(cid, T, 'Android (unknown model)'); run.ctx.device = d.id; run.ctx.city = rng.pick(FAR_CITIES); b.addEvent({ ts: T, customerId: cid, kind: 'new_device', detail: `New device registered: ${d.label}`, deviceId: d.id }); b.addEvent({ ts: T, customerId: cid, kind: 'login_new_location', detail: `Login from ${run.ctx.city}`, city: String(run.ctx.city) }); }
        if (step === 3) { const p = b.addPayee({ customerId: cid, name: b.personName(), kind: 'person', beneficiaryKey: b.key(), bank: rng.pick(BANKS), addedAt: T, cop: 'no_match', beneficiaryOpenedAt: T - 6 * DAY }); run.ctx.payee = p.id; b.addEvent({ ts: T, customerId: cid, kind: 'payee_added', detail: `New payee ${p.name} added (CoP no match)`, payeeId: p.id }); b.addEvent({ ts: T, customerId: cid, kind: 'limit_increase', detail: 'Daily payment limit raised to £25,000' }); }
        if (step === 4) { const bal = this.engine.store.balanceBefore(cur.id, T); tx = b.pay({ customerId: cid, account: cur, payee: payeeOf(), amount: Math.round(Math.max(500, bal * 0.95)), ts: T, reference: 'X', device: String(run.ctx.device), city: String(run.ctx.city), dwell: 3, duration: 80, label }); }
        break;
      case 'mule': {
        const mAcct = cur;
        const sends = step === 0 ? 1 : step === 1 || step === 2 ? 2 : 0;
        for (let k = 0; k < sends; k++) b.addTx({ ts: T - (sends - k) * 60_000, accountId: mAcct.id, customerId: cid, dir: 'in', rail: 'FPS', amount: Math.round(rng.amount(1700, 0.4)), counterparty: b.personName(), reference: 'PAYMENT', senderKey: b.key() });
        if (step === 3) {
          const p = b.addPayee({ customerId: cid, name: 'Coinvault Exchange', kind: 'business', beneficiaryKey: b.key(), bank: 'Swiftly EMI', addedAt: T - 3 * DAY, cop: 'match', beneficiaryOpenedAt: T - 700 * DAY });
          this.engine.ingest({ payees: [p] });
          const inbound = (this.engine.store.txByAccount.get(mAcct.id) ?? []).filter((x) => x.dir === 'in' && x.ts > T - 60 * MIN).reduce((s, x) => s + x.amount, 0);
          tx = b.pay({ customerId: cid, account: mAcct, payee: p, amount: Math.round(inbound * 0.94), ts: T, reference: 'TOP UP', dwell: 5, label });
        }
        break;
      }
      case 'romance_investment':
        if (step === 0) { const p = b.addPayee({ customerId: cid, name: 'Apexa Trade Ltd', kind: 'business', beneficiaryKey: b.key(), bank: 'Swiftly EMI', addedAt: T, cop: 'match', beneficiaryOpenedAt: T - 80 * DAY }); run.ctx.payee = p.id; b.addEvent({ ts: T, customerId: cid, kind: 'payee_added', detail: 'New payee Apexa Trade Ltd added (CoP match)', payeeId: p.id }); }
        if (step === 1) tx = b.pay({ customerId: cid, account: cur, payee: payeeOf(), amount: 400, ts: T, reference: 'DEPOSIT', label });
        if (step === 2) b.addContact({ ts: T, customerId: cid, channel: 'phone', summary: 'Customer asked to raise daily limit to add funds to a crypto investment platform promising 12% monthly returns' });
        if (step === 3) tx = b.pay({ customerId: cid, account: cur, payee: payeeOf(), amount: 1200, ts: T, reference: 'INVEST', label });
        if (step === 4) tx = b.pay({ customerId: cid, account: cur, payee: payeeOf(), amount: 3500, ts: T, reference: 'INVEST', label });
        break;
      case 'invoice_redirection': {
        const prof = b.profiles.get(cid)!;
        const old = prof.known[0];
        if (step === 0) b.addContact({ ts: T, customerId: cid, channel: 'chat', summary: `Customer forwarded an email from ${old.name} announcing new bank details` });
        if (step === 1) { const { id: _x, ...rest } = old; const p = b.addPayee({ ...rest, beneficiaryKey: b.key(), bank: rng.pick(BANKS), cop: 'close', beneficiaryOpenedAt: T - 12 * DAY, amendedAt: T }); run.ctx.payee = p.id; b.addEvent({ ts: T, customerId: cid, kind: 'payee_amended', detail: `Bank details for ${old.name} changed (CoP close)`, payeeId: p.id }); }
        if (step === 2) tx = b.pay({ customerId: cid, account: cur, payee: payeeOf(), amount: Math.round(rng.amount(4200, 0.2)), ts: T, reference: `INV ${rng.int(10000, 99999)}`, label });
        break;
      }
      case 'genuine_unusual':
        if (step === 0) { const p = b.addPayee({ customerId: cid, name: `${rng.pick(LAST)} Conveyancing Ltd`, kind: 'business', beneficiaryKey: b.key(), bank: rng.pick(BANKS), addedAt: T, cop: 'match', beneficiaryOpenedAt: T - 3000 * DAY }); run.ctx.payee = p.id; b.addEvent({ ts: T, customerId: cid, kind: 'payee_added', detail: `New payee ${p.name} added (CoP match)`, payeeId: p.id }); }
        if (step === 1) { const sav = b.savings(cid); const amt = 30000; const src = sav ?? cur; const o = b.addTx({ ts: T, accountId: src.id, customerId: cid, dir: 'out', rail: 'INTERNAL', amount: amt, counterparty: 'Own current', reference: 'HOUSE' }); if (sav) b.addTx({ ts: T, accountId: cur.id, customerId: cid, dir: 'in', rail: 'INTERNAL', amount: amt, counterparty: 'Own savings', reference: 'HOUSE', linkedTxId: o.id }); else b.addTx({ ts: T, accountId: cur.id, customerId: cid, dir: 'in', rail: 'FPS', amount: amt, counterparty: 'Mortgage lender', reference: 'HOUSE', senderKey: 'LENDER' }); }
        if (step === 2) tx = b.pay({ customerId: cid, account: cur, payee: payeeOf(), amount: 16500, ts: T, reference: 'HOUSE DEPOSIT', dwell: 20, label });
        break;
    }
    if (tx) this.gen.truth.set(tx.id, label);
    this.ingestNew(before);
    if (tx) {
      const alert = this.processPayment(tx, 'lab');
      const rec = this.records[this.records.length - 1];
      const r = scoreFn(rec.features, this.config);
      log.fired = r.fired.map((f) => f.id);
      log.score = r.score; log.band = r.band; log.alertId = alert?.id;
    } else {
      this.pushFeed({ ts: T, kind: 'event', text: `${cust.name.split(' ')[0]}: ${log.text.toLowerCase()}` });
    }
    run.steps.push(log);
    this.auditLog(this.user, 'LAB_STEP', runId, `${TYPOLOGY_LABEL_LAB[kind]} step ${step + 1}: ${log.text}`);
  }

  private newMule(r: Rng, runId: string): ID {
    const b = this.b;
    const name = `${r.pick(FIRST)} ${r.pick(LAST)}`;
    const id = `C${90000 + (hashStr(runId) % 9000)}`;
    const T = this.clock;
    const c: Customer = { id, name, ageBand: '18 to 24', region: 'West Midlands', city: 'Coventry', segment: 'personal', joinedAt: T - 35 * DAY, email: `${name.toLowerCase().replace(/ /g, '.')}@mail.example`, phone: `07${r.int(100, 999)} ${r.int(100000, 999999)}`, postcode: `CV${r.int(1, 8)} ${r.int(1, 9)}AB` };
    const acct = { id: `A${90000 + (hashStr(runId) % 9000)}`, customerId: id, kind: 'current' as const, sortCode: `40 ${r.int(10, 99)} ${r.int(10, 99)}`, number: String(r.int(10000000, 99999999)), openedAt: T - 34 * DAY, openingBalance: 20 };
    b.snap.customers.push(c);
    b.snap.accounts.push(acct);
    b.accountsByCustomer.set(id, [acct]);
    const d = b.addDevice(id, T - 34 * DAY, 'Galaxy A14');
    this.engine.ingest({ customers: [c], accounts: [acct], devices: [d] });
    return id;
  }

  // ---------- read models ----------
  copilotInput(c: Case): CopilotInput {
    const alerts = c.alertIds.map((id) => this.alerts.get(id)!).sort((a, b) => a.ts - b.ts);
    return { caseId: c.id, customer: this.customer(c.customerId), typology: c.typology, score: c.score, alerts: alerts.map((a) => ({ amount: a.amount, ts: a.ts, payeeName: a.payeeName, status: a.status, fired: a.fired, features: a.features })) };
  }
  copilot(c: Case) { const i = this.copilotInput(c); return { summary: caseSummary(i), script: callScript(i) }; }

  similarCases(c: Case, n = 3) {
    const ids = (x: Case) => new Set(x.alertIds.flatMap((id) => this.alerts.get(id)!.fired.map((f) => f.id)));
    const mine = ids(c);
    return [...this.cases.values()]
      .filter((x) => x.status === 'closed' && x.id !== c.id)
      .map((x) => { const o = ids(x); const inter = [...mine].filter((i) => o.has(i)).length; return { c: x, sim: inter / (mine.size + o.size - inter || 1) }; })
      .sort((a, b) => b.sim - a.sim).slice(0, n);
  }

  /** Records that carry ground truth, for measurement only. */
  labelled() { return this.records.filter((r) => r.truth); }
}

const LAB_OFFSETS_MIN: Record<LabKind, number[]> = {
  safe_account: [0, 40, 52, 55, 68],
  account_takeover: [0, 1200, 1230, 1242, 1248],
  mule: [0, 2880, 7200, 7225],
  romance_investment: [0, 60, 4320, 5760, 12960],
  invoice_redirection: [0, 120, 1200],
  genuine_unusual: [0, 1440, 2880],
};

const TYPOLOGY_LABEL_LAB: Record<LabKind, string> = { safe_account: 'Safe account scam', account_takeover: 'Account takeover', mule: 'Mule account', romance_investment: 'Investment scam', invoice_redirection: 'Invoice redirection', genuine_unusual: 'Genuine house deposit' };

export function actionLabel(a: CloseAction) { return a === 'clear' ? 'Clear as genuine' : a === 'confirm_fraud' ? 'Confirm fraud' : 'Restrict as mule'; }
export function gbpS(n: number) { return '£' + n.toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 0 }); }
export function auditPayload(e: Pick<AuditEntry, 'seq' | 'ts' | 'actor' | 'role' | 'action' | 'entity' | 'detail' | 'prevHash'>) {
  return [e.seq, e.ts, e.actor, e.role, e.action, e.entity, e.detail, e.prevHash].join('|');
}
function hashStr(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export { bandOf, RULE_BY_ID };
