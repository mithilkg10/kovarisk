/**
 * Investigator copilot. Drafts text from stored evidence only. It never changes
 * a score or a case state; every draft is labelled as a draft for a human to edit.
 * Deterministic templates keep the demo working without any model or API key.
 */
import type { Features } from './features';
import type { Contribution } from './scoring';
import { TYPOLOGY_LABEL, type Customer, type Typology } from './types';

export interface CopilotInput {
  caseId: string;
  customer: Customer;
  typology: Typology;
  score: number;
  alerts: { amount: number; ts: number; payeeName: string; status: string; fired: Contribution[]; features: Features }[];
}

const gbp = (n: number) => '£' + n.toLocaleString('en-GB', { maximumFractionDigits: 0 });
const when = (ts: number) => new Date(ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const first = (name: string) => name.split(' ')[0];

/** Masks a personal customer's name inside draft text, e.g. 'Chloe Turner' becomes 'Chloe T•••'. Business names are not personal data and stay as they are. */
export function maskNameInText(text: string, name: string, segment: string): string {
  if (segment === 'business') return text;
  const parts = name.split(' ');
  const masked = parts.map((p, i) => (i === 0 ? p : p[0] + '•••')).join(' ');
  return text.split(name).join(masked);
}

export function caseSummary(c: CopilotInput): string {
  const total = c.alerts.reduce((a, x) => a + x.amount, 0);
  const top = c.alerts.flatMap((a) => a.fired).sort((a, b) => b.weight - a.weight);
  const seen = new Set<string>();
  const reasons = top.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true))).slice(0, 4).map((r) => r.reason);
  const payees = [...new Set(c.alerts.map((a) => a.payeeName))].join(', ');
  return [
    `${c.alerts.length} payment${c.alerts.length > 1 ? 's' : ''} totalling ${gbp(total)} from ${c.customer.name} to ${payees}, first at ${when(c.alerts[0].ts)}. Highest score ${c.score}.`,
    `Likely pattern: ${TYPOLOGY_LABEL[c.typology].toLowerCase()}.`,
    `Main evidence: ${reasons.join(' ')}`,
    `Suggested next step: ${nextStep(c.typology)}`,
  ].join('\n\n');
}

function nextStep(t: Typology): string {
  switch (t) {
    case 'impersonation': return 'keep the payment held and call the customer on the number held on file, not any number they give you. Ask open questions about who asked them to move money.';
    case 'account_takeover': return 'block the session, reset credentials and call the customer on a verified number. The customer may not know the payment exists.';
    case 'mule': return 'restrict outbound payments on the account, request return of funds from the cash out account and prepare a SAR.';
    case 'romance_investment': return 'hold the payment and arrange a conversation with a specialist; victims often defend the payee, so avoid closed questions.';
    case 'invoice_redirection': return 'call the supplier on a number from an old invoice to confirm whether their bank details really changed.';
    default: return 'review the payment purpose with the customer before release.';
  }
}

export function callScript(c: CopilotInput): string {
  const business = c.customer.segment === 'business';
  const a = c.alerts[c.alerts.length - 1];
  const paused = a.status === 'held' || a.status === 'blocked';
  const greeting = business
    ? `Hello, may I speak to the person who looks after payments for ${c.customer.name}? This is Larkfield Bank’s fraud team. We will never ask for your PIN or full password.`
    : `Hello, may I speak to ${c.customer.name}? This is Larkfield Bank’s fraud team. We will never ask for your PIN or full password.`;
  const who = business ? 'Thank you' : first(c.customer.name);
  const lines = [
    greeting,
    paused
      ? `${who}, we have paused a payment of ${gbp(a.amount)} to ${a.payeeName}. Before we release it, I need to ask a few questions.`
      : `${who}, we are checking a payment of ${gbp(a.amount)} to ${a.payeeName} that looked unusual for this account. It has not been stopped, but I would like to ask a few questions.`,
  ];
  if (c.typology === 'impersonation') lines.push('Has anyone contacted you in the last few days saying they are from the bank, the police or another organisation?', 'Has anyone asked you to move money to keep it safe, or told you what to say to us?');
  else if (c.typology === 'account_takeover') lines.push('Did you make this payment yourself, on your usual phone?', 'Have you had any problems with your mobile signal or received unexpected codes by text?');
  else if (c.typology === 'romance_investment') lines.push(`How did you first hear about ${a.payeeName}?`, 'Have you been able to withdraw any money from this investment, or met this person face to face?');
  else if (c.typology === 'invoice_redirection') lines.push('How were you told about the new bank details for this supplier?', 'Have you confirmed the change by calling the supplier on a number you already had?');
  else lines.push('Can you tell me what this payment is for?', 'How did you receive the account details for this payment?');
  lines.push('Thank you. Based on what you have told me, here is what happens next.');
  return lines.map((l, i) => `${i + 1}. ${l}`).join('\n');
}

export function sarNarrative(c: CopilotInput, outcome: string): string {
  const total = c.alerts.reduce((a, x) => a + x.amount, 0);
  const evidence = [...new Set(c.alerts.flatMap((a) => a.fired.map((f) => f.reason)))].slice(0, 6);
  return [
    `Subject: ${c.customer.name}, Larkfield Bank customer since ${new Date(c.customer.joinedAt).getFullYear()}, ${c.customer.city}.`,
    `Activity: ${c.alerts.length} faster payment${c.alerts.length > 1 ? 's' : ''} between ${when(c.alerts[0].ts)} and ${when(c.alerts[c.alerts.length - 1].ts)}, total ${gbp(total)}, to ${[...new Set(c.alerts.map((a) => a.payeeName))].join(', ')}.`,
    `Grounds for suspicion: ${evidence.join(' ')}`,
    `Action taken: case ${c.caseId} closed as ${outcome}. Receiving accounts added to the internal watchlist.`,
    'Prepared as a draft by KovaRisk copilot from case evidence. Requires review and approval by the nominated officer before submission.',
  ].join('\n\n');
}
