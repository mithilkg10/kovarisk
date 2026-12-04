/**
 * Detection rules. Each rule is a pure test over Features with a weight and a
 * plain English reason built from the evidence. Weights and switches live in
 * EngineConfig so a Financial Crime Lead can tune them without code changes.
 */
import type { Features } from './features';

export type RuleCategory = 'Payment' | 'Payee' | 'Session' | 'Behaviour' | 'Contact' | 'Network' | 'Trust';

export interface RuleDef {
  id: string;
  name: string;
  category: RuleCategory;
  weight: number;
  description: string;
  test: (f: Features) => boolean;
  reason: (f: Features) => string;
}

const gbp = (n: number) => '£' + Math.round(n).toLocaleString('en-GB');
const ago = (min: number) => (min < 60 ? `${Math.round(min)} min` : min < 2880 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} days`);

export const RULES: RuleDef[] = [
  // Payment
  { id: 'P01', name: 'First payment to this account', category: 'Payment', weight: 10, description: 'The customer has never paid this receiving account before.',
    test: (f) => f.paymentsToBeneficiaryBefore === 0, reason: (f) => `First ever payment to ${f.payeeName}.` },
  { id: 'P02', name: 'Amount far above normal', category: 'Payment', weight: 18, description: 'Payment is more than 3 times the customer’s usual large payment (90 day P90).',
    test: (f) => f.amountRatio > 3, reason: (f) => `${gbp(f.amount)} is ${f.amountRatio.toFixed(1)} times the customer’s usual large payment of ${gbp(f.typicalAmount)}.` },
  { id: 'P03', name: 'Largest payment on record', category: 'Payment', weight: 6, description: 'Above every payment in the last 90 days and over £1,000.',
    test: (f) => f.priorPayments90d >= 3 && f.amount > f.maxPriorAmount && f.amount > 1000, reason: (f) => `Largest payment in 90 days (previous high ${gbp(f.maxPriorAmount)}).` },
  { id: 'P04', name: 'Possible structuring', category: 'Payment', weight: 12, description: 'Two or more payments just under £1k, £5k or £10k within 24 hours.',
    test: (f) => f.structuringCount24h >= 2, reason: (f) => `${f.structuringCount24h} payments just under a round limit in 24 hours.` },
  { id: 'P05', name: 'Rapid payment burst', category: 'Payment', weight: 10, description: 'Third or later payment within 60 minutes.',
    test: (f) => f.velocity60m >= 2, reason: (f) => `${f.velocity60m + 1} payments in the last 60 minutes.` },
  { id: 'P06', name: 'Balance drain', category: 'Payment', weight: 12, description: 'Payment takes 70% or more of the available balance and is over £500.',
    test: (f) => f.drainRatio >= 0.7 && f.amount > 500, reason: (f) => (f.balanceBefore > 0 ? `Takes ${Math.round(f.drainRatio * 100)}% of the ${gbp(f.balanceBefore)} balance.` : 'The account has no available balance for this payment.') },
  { id: 'P07', name: 'Savings swept then sent', category: 'Payment', weight: 12, description: 'Money moved in from savings within 2 hours covers at least half the payment.',
    test: (f) => f.savingsSweep2h >= f.amount * 0.5, reason: (f) => `${gbp(f.savingsSweep2h)} moved from savings within the last 2 hours.` },
  { id: 'P08', name: 'Payee created minutes ago', category: 'Payment', weight: 8, description: 'Payee was added less than 30 minutes before the payment.',
    test: (f) => f.paymentsToBeneficiaryBefore === 0 && f.payeeAgeMin < 30, reason: (f) => `Payee added ${ago(f.payeeAgeMin)} before paying.` },
  // Payee
  { id: 'Y01', name: 'Confirmation of Payee: no match', category: 'Payee', weight: 14, description: 'Name entered does not match the receiving account.',
    test: (f) => f.cop === 'no_match', reason: () => 'Confirmation of Payee returned no match; the customer continued anyway.' },
  { id: 'Y02', name: 'Confirmation of Payee: close match', category: 'Payee', weight: 6, description: 'Name is similar but not exact.',
    test: (f) => f.cop === 'close', reason: () => 'Confirmation of Payee returned a close match only.' },
  { id: 'Y03', name: 'Receiving account newly opened', category: 'Payee', weight: 12, description: 'Receiving account opened less than 30 days ago.',
    test: (f) => f.beneficiaryAgeDays < 30, reason: (f) => `Receiving account opened ${Math.max(1, Math.round(f.beneficiaryAgeDays))} days ago.` },
  { id: 'Y04', name: 'Account linked to confirmed fraud', category: 'Payee', weight: 22, description: 'Receiving account is on the watchlist from a confirmed case.',
    test: (f) => f.watchlisted, reason: () => 'Receiving account is on the watchlist from a confirmed fraud case.' },
  { id: 'Y05', name: 'Many customers paying one account', category: 'Payee', weight: 15, description: 'Two or more other customers paid this account in 7 days.',
    test: (f) => f.beneficiaryFanIn7d >= 2, reason: (f) => `${f.beneficiaryFanIn7d} other Larkfield customers paid this account in the last 7 days.` },
  { id: 'Y06', name: 'Payee bank details changed', category: 'Payee', weight: 16, description: 'Sort code or account number changed in the last 72 hours.',
    test: (f) => f.payeeAmendedHoursAgo !== null && f.payeeAmendedHoursAgo < 72, reason: (f) => `Bank details for ${f.payeeName} were changed ${Math.round(f.payeeAmendedHoursAgo ?? 0)} h before this payment.` },
  // Session
  { id: 'S01', name: 'New device', category: 'Session', weight: 12, description: 'Device first seen less than 24 hours ago.',
    test: (f) => f.deviceAgeHours < 24, reason: (f) => `Device first seen ${ago(f.deviceAgeHours * 60)} ago.` },
  { id: 'S02', name: 'Recent password reset', category: 'Session', weight: 10, description: 'Password reset in the last 24 hours.',
    test: (f) => f.passwordReset24h, reason: () => 'Password was reset in the last 24 hours.' },
  { id: 'S03', name: 'Recent SIM swap', category: 'Session', weight: 20, description: 'Mobile number moved to a new SIM in the last 48 hours.',
    test: (f) => f.simSwap48h, reason: () => 'Carrier reports a SIM swap on the customer’s number in the last 48 hours.' },
  { id: 'S04', name: 'Remote access tool active', category: 'Session', weight: 24, description: 'Screen sharing or remote control software detected in the session.',
    test: (f) => f.remoteAccess, reason: () => 'Remote access software was running during the payment session.' },
  { id: 'S05', name: 'Customer on a call', category: 'Session', weight: 12, description: 'Active voice call while making the payment.',
    test: (f) => f.onCall, reason: () => 'Customer was on a phone call while making the payment.' },
  { id: 'S06', name: 'Long hesitation on confirm', category: 'Session', weight: 6, description: 'More than 90 seconds on the confirmation screen.',
    test: (f) => f.confirmDwellSec > 90, reason: (f) => `${f.confirmDwellSec} seconds on the confirmation screen, consistent with being coached.` },
  { id: 'S07', name: 'New location', category: 'Session', weight: 6, description: 'Session from a city that is not the customer’s home city.',
    test: (f) => f.newLocation24h, reason: (f) => `Session from ${f.sessionCity}; customer lives in ${f.homeCity}.` },
  { id: 'S08', name: 'Payment limit raised', category: 'Session', weight: 8, description: 'Daily limit increased in the last 24 hours.',
    test: (f) => f.limitIncrease24h, reason: () => 'Daily payment limit was raised in the last 24 hours.' },
  // Behaviour
  { id: 'B01', name: 'Unusual time of day', category: 'Behaviour', weight: 6, description: 'Customer has never paid within an hour of this time.',
    test: (f) => f.unusualHour, reason: (f) => `Payment at ${String(f.hourOfDay).padStart(2, '0')}:00, a time this customer has not used before.` },
  { id: 'B02', name: 'Dormant account reactivated', category: 'Behaviour', weight: 6, description: 'No outgoing payment for 45 days or more.',
    test: (f) => f.daysSinceLastPayment >= 45, reason: (f) => `First outgoing payment in ${Math.round(f.daysSinceLastPayment)} days.` },
  { id: 'B03', name: 'Escalating payments to a new payee', category: 'Behaviour', weight: 14, description: 'Payee added in the last 30 days, and each payment is larger than the one before.',
    test: (f) => f.escalatingSeries, reason: (f) => `Payment ${f.paymentsToBeneficiaryBefore + 1} to ${f.payeeName}, each larger than the one before.` },
  { id: 'B04', name: 'Large total to a new payee', category: 'Behaviour', weight: 12, description: 'More than \u00a32,000 sent in 30 days to a payee added in the last 30 days.',
    test: (f) => f.payeeAddedDaysAgo < 30 && f.paymentsToBeneficiaryBefore >= 1 && f.cumulativeToPayee30d > 2000, reason: (f) => `${gbp(f.cumulativeToPayee30d)} sent to ${f.payeeName} within 30 days of adding them.` },
  // Contact centre
  { id: 'C01', name: 'Scam language in recent contact', category: 'Contact', weight: 15, description: 'Contact note in the last 7 days mentions a safe account, police or bank security team.',
    test: (f) => !!f.contactSafeAccount7d, reason: (f) => `Recent contact note: “${f.contactSafeAccount7d}”.` },
  { id: 'C02', name: 'Investment or romance language', category: 'Contact', weight: 15, description: 'Contact note in the last 30 days mentions investments, crypto or an online partner.',
    test: (f) => !!f.contactInvestment30d, reason: (f) => `Contact note: “${f.contactInvestment30d}”.` },
  // Network (receiving side, for accounts at Larkfield)
  { id: 'N01', name: 'Pass through of incoming funds', category: 'Network', weight: 25, description: 'Sends on 80% or more of money received in the last 60 minutes.',
    test: (f) => f.inbound60m > 200 && f.passThroughRatio >= 0.8, reason: (f) => `Forwards ${Math.round(Math.min(1, f.passThroughRatio) * 100)}% of ${gbp(f.inbound60m)} received in the last hour.` },
  { id: 'N02', name: 'Fan in from many senders', category: 'Network', weight: 20, description: 'Four or more unrelated senders in 7 days into an account under 90 days old.',
    test: (f) => f.distinctSenders7d >= 4 && f.accountAgeDays < 90, reason: (f) => `${f.distinctSenders7d} different senders in 7 days into an account opened ${Math.round(f.accountAgeDays)} days ago.` },
  { id: 'N03', name: 'Young account moving large sums', category: 'Network', weight: 8, description: 'Account under 90 days old sending more than £1,000.',
    test: (f) => f.accountAgeDays < 90 && f.amount > 1000, reason: (f) => `Account is ${Math.round(f.accountAgeDays)} days old and is sending ${gbp(f.amount)}.` },
  // Trust credits
  { id: 'T01', name: 'Established payee', category: 'Trust', weight: -20, description: 'Paid this account 3 or more times over at least 30 days.',
    test: (f) => f.paymentsToBeneficiaryBefore >= 3 && f.firstToBeneficiaryDaysAgo >= 30, reason: (f) => `Paid ${f.payeeName} ${f.paymentsToBeneficiaryBefore} times before.` },
  { id: 'T02', name: 'Trusted device', category: 'Trust', weight: -8, description: 'Device known for 90 days or more, no security events in 48 hours.',
    test: (f) => f.deviceAgeHours >= 90 * 24 && !f.simSwap48h && !f.passwordReset24h, reason: (f) => `Device known for ${Math.round(f.deviceAgeHours / 24)} days with no recent security changes.` },
  { id: 'T03', name: 'Verified business payee', category: 'Trust', weight: -18, description: 'Business account, exact name match, open for over a year.',
    test: (f) => f.payeeKind === 'business' && f.cop === 'match' && f.beneficiaryAgeDays > 365 && f.payeeAmendedHoursAgo === null, reason: (f) => `${f.payeeName} is a verified business account open ${Math.round(f.beneficiaryAgeDays / 365)} years.` },
  { id: 'T04', name: 'Long standing customer', category: 'Trust', weight: -4, description: 'Customer for more than 5 years.',
    test: (f) => f.tenureMonths > 60, reason: (f) => `Customer for ${Math.floor(f.tenureMonths / 12)} years.` },
];

export const RULE_BY_ID = new Map(RULES.map((r) => [r.id, r]));
export const DETECTION_RULES = RULES.filter((r) => r.category !== 'Trust');
export const TRUST_RULES = RULES.filter((r) => r.category === 'Trust');
