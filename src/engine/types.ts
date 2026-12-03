/**
 * KovaRisk domain model.
 *
 * These are the only shapes the engine reads. A real deployment maps its own
 * database rows into these types through a DataSource adapter (see datasource.ts).
 * Nothing in the engine reads ground truth labels: those live in `Truth` and are
 * used only by the metrics module to measure the engine.
 */

export type ID = string;
export type Millis = number;

export const AGE_BANDS = ['18 to 24', '25 to 34', '35 to 49', '50 to 64', '65 to 74', '75 plus'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

export const REGIONS = [
  'London', 'South East', 'South West', 'West Midlands', 'East Midlands', 'North West',
  'North East', 'Yorkshire', 'East of England', 'Scotland', 'Wales', 'Northern Ireland',
] as const;
export type Region = (typeof REGIONS)[number];

export interface Customer {
  id: ID;
  name: string;
  ageBand: AgeBand;
  region: Region;
  city: string;
  segment: 'personal' | 'business';
  joinedAt: Millis;
  email: string;
  phone: string;
  postcode: string;
}

export interface Account {
  id: ID;
  customerId: ID;
  kind: 'current' | 'savings' | 'business';
  sortCode: string;
  number: string;
  openedAt: Millis;
  /** Balance at the start of the data window. Running balances are derived from transactions. */
  openingBalance: number;
}

export interface Payee {
  id: ID;
  /** Customer who saved this payee. */
  customerId: ID;
  name: string;
  kind: 'person' | 'business';
  /** Stable key of the receiving account (sort code + number). Shared across customers. */
  beneficiaryKey: string;
  bank: string;
  addedAt: Millis;
  /** Confirmation of Payee result when the payee was added or last amended. */
  cop: 'match' | 'close' | 'no_match';
  /** Opening date of the receiving account, as returned by the receiving bank. */
  beneficiaryOpenedAt: Millis;
  /** When bank details were last amended (invoice redirection signal). */
  amendedAt?: Millis;
}

export type Rail = 'FPS' | 'CARD' | 'DD' | 'SO' | 'INTERNAL';

export interface Transaction {
  id: ID;
  ts: Millis;
  accountId: ID;
  customerId: ID;
  dir: 'in' | 'out';
  rail: Rail;
  amount: number;
  counterparty: string;
  reference: string;
  /** Outbound push payments. */
  payeeId?: ID;
  beneficiaryKey?: ID;
  /** Inbound payments: key of the sending account. */
  senderKey?: string;
  /** App or web session the payment was made in. */
  sessionId?: ID;
  /** Internal transfer pair. */
  linkedTxId?: ID;
}

export interface Session {
  id: ID;
  customerId: ID;
  ts: Millis;
  deviceId: string;
  channel: 'app' | 'web';
  city: string;
  durationSec: number;
  /** Seconds spent on the payment confirmation screen. */
  confirmDwellSec: number;
  remoteAccess: boolean;
  /** Active voice call on the handset while the session was open. */
  onCall: boolean;
}

export type AccountEventKind =
  | 'new_device' | 'password_reset' | 'sim_swap' | 'payee_added' | 'payee_amended'
  | 'login_new_location' | 'limit_increase';

export interface AccountEvent {
  id: ID;
  ts: Millis;
  customerId: ID;
  kind: AccountEventKind;
  detail: string;
  deviceId?: string;
  payeeId?: ID;
  city?: string;
}

export interface ContactNote {
  id: ID;
  ts: Millis;
  customerId: ID;
  channel: 'phone' | 'chat' | 'branch';
  summary: string;
}

export interface Device {
  id: string;
  customerId: ID;
  label: string;
  firstSeen: Millis;
}

/** Everything a DataSource must provide. */
export interface BankSnapshot {
  customers: Customer[];
  accounts: Account[];
  payees: Payee[];
  transactions: Transaction[];
  sessions: Session[];
  events: AccountEvent[];
  contacts: ContactNote[];
  devices: Device[];
}

export type Typology =
  | 'impersonation'
  | 'account_takeover'
  | 'mule'
  | 'romance_investment'
  | 'invoice_redirection'
  | 'unusual_payment';

export const TYPOLOGY_LABEL: Record<Typology, string> = {
  impersonation: 'Impersonation scam',
  account_takeover: 'Account takeover',
  mule: 'Money mule activity',
  romance_investment: 'Romance or investment scam',
  invoice_redirection: 'Invoice redirection',
  unusual_payment: 'Unusual payment',
};

/** Ground truth, held apart from the engine. */
export interface TruthLabel {
  fraud: boolean;
  scenario:
    | 'safe_account' | 'romance_investment' | 'mule' | 'account_takeover'
    | 'invoice_redirection' | 'genuine_unusual' | 'background';
  scenarioId?: string;
}
export type Truth = Map<ID, TruthLabel>;
