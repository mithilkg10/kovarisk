// Demo business customer for the Policy check page. Fictional firm, synthetic figures.
import type { DeclaredProfile } from '../engine/policy';

export const DEMO_CUSTOMER = 'Ashby Bullion Ltd';
export const DEMO_DOC_NAME = 'ashby_bullion_aml_policy.txt';

export const DEMO_POLICY = `Ashby Bullion Ltd: Anti Money Laundering Policy

1. About us
Ashby Bullion Ltd buys and sells scrap gold, bullion and second hand jewellery from its premises in Leeds.
Ashby Bullion's expected annual turnover is £3.5 million and we do not accept cash.

2. Risk assessment
Our business wide risk assessment covers our customers, the products we buy and sell, payment methods and the countries we deal with, and is written for Ashby Bullion.

3. Customer due diligence
We verify the identity of every customer using photo ID before any purchase or sale.
For company customers we record the names of the owners.
At onboarding we record each trade customer's expected annual turnover and payment methods on the customer file.
High risk customers are reviewed by the compliance manager.

4. Ongoing monitoring
Customer files are updated when needed.
We use automated software to monitor transactions.
All new customers and their owners are screened against the UK sanctions list at onboarding and again whenever the list is updated.

5. Reporting suspicion
Our nominated officer is Priya Shah, the MLRO, and all staff must report any suspicion to her using the internal report form.
The nominated officer decides whether to make a suspicious activity report to the National Crime Agency and records the decision.

6. Training and records
All staff complete AML training when they join and every year, and we keep a training record for each person.
We keep copies of identity documents and transaction records for five years after the relationship ends.

7. Approval
This policy was approved by the board of directors.
`;

/** What Larkfield Bank actually saw on the account: 12 weeks of deposits, in pounds. Synthetic. */
export const OBSERVED_WEEKS: { week: number; cash: number; other: number }[] = [
  [0, 66], [0, 71], [0, 68], [12, 70], [35, 74], [80, 69], [140, 72], [220, 75], [310, 70], [420, 73], [560, 71], [690, 74],
].map(([cash, other], i) => ({ week: i + 1, cash: cash * 1000, other: other * 1000 }));

export interface Drift { declaredTwelveWeeks: number; observedTwelveWeeks: number; ratio: number; cash: number; cashDeclaredNone: boolean; flagged: boolean; text: string }

/** Compares the profile the customer declared with what the account shows. */
export function profileDrift(declared: DeclaredProfile): Drift | null {
  if (declared.annualTurnover === undefined && declared.cashExpected === undefined) return null;
  const cash = OBSERVED_WEEKS.reduce((s, w) => s + w.cash, 0);
  const observed = OBSERVED_WEEKS.reduce((s, w) => s + w.cash + w.other, 0);
  const declaredTwelveWeeks = declared.annualTurnover !== undefined ? (declared.annualTurnover * 12) / 52 : 0;
  const ratio = declaredTwelveWeeks ? observed / declaredTwelveWeeks : 0;
  const cashDeclaredNone = declared.cashExpected === false;
  const flagged = ratio > 1.5 || (cashDeclaredNone && cash > 0);
  const k = (n: number) => '£' + (n / 1e6).toFixed(2) + 'm';
  const parts: string[] = [];
  if (declaredTwelveWeeks) parts.push(`deposits ${k(observed)} in 12 weeks against ${k(declaredTwelveWeeks)} expected (${ratio.toFixed(1)} times)`);
  if (cashDeclaredNone && cash > 0) parts.push(`${k(cash)} in cash although the customer declared no cash`);
  const text = flagged ? `Activity outside declared profile: ${parts.join('; ')}. Review required under MLR 2017 regulation 28(11).` : 'Activity is within the declared profile.';
  return { declaredTwelveWeeks, observedTwelveWeeks: observed, ratio, cash, cashDeclaredNone, flagged, text };
}

/**
 * AML incident review: when the account shows a money laundering pattern, these are the
 * obligations that should have stopped it, in the order they would have acted.
 */
export const INCIDENT_RULES: { id: string; should: string }[] = [
  { id: 'PC04', should: 'Record at onboarding that the customer expects about £3.5m a year and no cash.' },
  { id: 'PC09', should: 'Monitoring rules tuned to this customer: any cash at all is unusual for it.' },
  { id: 'PC07', should: 'Week 4: first cash deposit departs from the declared profile, so the file is reviewed and escalated.' },
  { id: 'PC05', should: 'Large cash from new sources triggers enhanced due diligence and senior sign off.' },
  { id: 'PC08', should: 'The customer file and expected activity are refreshed after the review.' },
  { id: 'PC12', should: 'The nominated officer decides on a suspicious activity report within a set time and records why.' },
];

/** First week in which cumulative deposits ran ahead of the declared run rate. */
export function firstBreachWeek(declaredAnnual: number | undefined): number | null {
  let cum = 0;
  const weekly = (declaredAnnual ?? 0) / 52;
  for (const w of OBSERVED_WEEKS) {
    cum += w.cash + w.other;
    if (w.cash > 0 && (declaredAnnual === undefined || cum > weekly * w.week)) return w.week;
  }
  return null;
}

/** SAR narrative for an AML incident found by the policy check. Draft only: the nominated officer decides. */
export function amlSarNarrative(input: { customer: string; checkId: string; docName: string; declaredAnnual?: number; cashDeclaredNone: boolean; observed: number; cash: number; ratio: number; breachWeek: number | null; missed: { id: string; title: string; source: string }[] }): string {
  const m = (n: number) => '£' + (n / 1e6).toFixed(2) + 'm';
  const lines = [
    'SUSPICIOUS ACTIVITY REPORT (DRAFT FOR NOMINATED OFFICER REVIEW)',
    '',
    `Subject: ${input.customer} (business customer, gold and jewellery dealer)`,
    `Reference: ${input.checkId}. Source document: ${input.docName}.`,
    'Reason for suspicion: activity materially inconsistent with the declared business profile, involving large and rising cash deposits.',
    '',
    'What the customer declared',
    `${input.declaredAnnual !== undefined ? `Expected annual turnover of ${m(input.declaredAnnual)}` : 'No expected turnover stated'}${input.cashDeclaredNone ? ', and a statement that the business does not accept cash' : ''}.`,
    '',
    'What the account shows (last 12 weeks)',
    `Deposits of ${m(input.observed)}, ${input.ratio.toFixed(1)} times the declared level for the period. Cash deposits of ${m(input.cash)}, first seen in week ${input.breachWeek ?? 'n/a'} and rising every week since.`,
    '',
    'Weaknesses in the customer\'s own AML controls',
    ...input.missed.map((x) => `${x.id} ${x.title} (${x.source}): missing or incomplete in the customer's policy.`),
    '',
    'Action taken',
    'Customer file referred for review and enhanced due diligence. No information about this report has been shared with the customer.',
    '',
    'Glossary codes and consent requests to be added by the nominated officer before submission to the National Crime Agency.',
  ];
  return lines.join('\n');
}
