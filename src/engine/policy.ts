/**
 * Policy check: reads a business customer's AML policy and checks it against the
 * Money Laundering Regulations 2017, obligation by obligation.
 *
 * Rule above all others: no quote, no pass. A result can only be Met or Partial if it
 * points to a sentence that really appears in the uploaded text. The matcher here is
 * deterministic (pattern based) so the same document always gives the same answer;
 * a language model can replace `matchObligation` later without changing the rest.
 *
 * Pure functions. No React, no DOM.
 */

export type Severity = 'high' | 'medium' | 'low';
export type PolicyStatus = 'met' | 'partial' | 'missing';
export type Area = 'risk' | 'cdd' | 'monitoring' | 'reporting' | 'governance' | 'records';

export const AREA_LABEL: Record<Area, string> = {
  risk: 'Risk assessment',
  cdd: 'Customer due diligence',
  monitoring: 'Ongoing monitoring',
  reporting: 'Suspicion reporting',
  governance: 'Governance and training',
  records: 'Record keeping',
};

export interface Element { label: string; patterns: RegExp[] }
export interface Obligation {
  id: string;
  area: Area;
  title: string;
  severity: Severity;
  /** The first element is the core: without it the obligation is Missing. */
  elements: Element[];
  fix: string;
  source: string;
  url: string;
}

const MLR = 'https://www.legislation.gov.uk/uksi/2017/692/regulation/';
const POCA = 'https://www.legislation.gov.uk/ukpga/2002/29/section/330';
const el = (label: string, ...patterns: RegExp[]): Element => ({ label, patterns });

export const OBLIGATIONS: Obligation[] = [
  { id: 'PC01', area: 'risk', severity: 'high', title: 'Written business wide risk assessment, specific to this firm',
    elements: [el('a written risk assessment', /risk assessment/i), el('the firm\'s own risk factors (customers, products, payment methods or locations)', /(customers?|products?|services?|payment methods?|cash|countries|geograph|delivery channels?)/i)],
    fix: 'Write a business wide risk assessment that names your own customers, products, payment methods and locations, and rates each one.',
    source: 'MLR 2017, regulation 18', url: MLR + '18' },
  { id: 'PC02', area: 'cdd', severity: 'high', title: 'Customer identity verified before the relationship starts',
    elements: [el('identity verification', /(verif\w+|check\w*) (the )?(identity|id\b)|identity (is|are) verified|photo id|passport/i), el('timing before the relationship or transaction', /before|prior to|at onboarding|at the start/i)],
    fix: 'State what identity evidence you collect and that it is verified before any business takes place.',
    source: 'MLR 2017, regulations 27 and 28', url: MLR + '28' },
  { id: 'PC03', area: 'cdd', severity: 'medium', title: 'Beneficial owners identified and verified',
    elements: [el('beneficial owners', /beneficial own|ultimate own|persons? with significant control|owners?\b/i), el('verification of those owners', /verif|confirm\w* (their|the) identity|companies house|register/i)],
    fix: 'For company customers, identify everyone owning or controlling more than 25% and verify their identity, not just record their names.',
    source: 'MLR 2017, regulation 28', url: MLR + '28' },
  { id: 'PC04', area: 'cdd', severity: 'high', title: 'Expected activity recorded for each customer',
    elements: [el('the expected activity or purpose of the relationship', /expected (monthly |annual )?(turnover|activity|volume|transactions?)|purpose and (intended )?nature|nature of the (business|relationship)/i), el('recorded on the customer file', /record|document|file|note/i)],
    fix: 'Record each customer\'s expected turnover, payment methods (including cash) and purpose at onboarding, so later activity can be compared with it.',
    source: 'MLR 2017, regulation 28', url: MLR + '28' },
  { id: 'PC05', area: 'cdd', severity: 'high', title: 'Enhanced due diligence with defined triggers',
    elements: [el('enhanced checks for higher risk', /enhanced due diligence|\bedd\b|high(er)? risk (customers?|transactions?|clients?)/i), el('the triggers that require it', /trigger|where|when|if (the )?(customer|transaction)|cash (purchases?|payments?)|high risk (third )?countr/i), el('senior sign off', /senior (management )?(approval|sign|manager)|approved by (a )?(director|senior)/i)],
    fix: 'List the triggers for enhanced due diligence (for example cash above a threshold, high risk countries, complex ownership), the extra checks, and who must approve.',
    source: 'MLR 2017, regulation 33', url: MLR + '33' },
  { id: 'PC06', area: 'cdd', severity: 'medium', title: 'Politically exposed persons identified',
    elements: [el('screening for politically exposed persons', /politically exposed|\bpeps?\b/i), el('extra checks or approval for them', /approv|source of (wealth|funds)|enhanced/i)],
    fix: 'Screen customers and beneficial owners for politically exposed persons and apply senior approval and source of wealth checks when one is found.',
    source: 'MLR 2017, regulation 35', url: MLR + '35' },
  { id: 'PC07', area: 'monitoring', severity: 'high', title: 'Review triggered when activity departs from the expected profile',
    elements: [el('a comparison of actual activity with the expected profile', /(differ|depart|exceed|outside|above|inconsistent|unusual).{0,60}(expected|profile|turnover|pattern)|(expected|profile).{0,60}(differ|depart|exceed|inconsistent)/i), el('a review or escalation when that happens', /review|escalat|investigat|refer/i)],
    fix: 'Say that when a customer\'s activity is materially above or different from the expected profile (for example new cash deposits), the file is reviewed and escalated within a set time.',
    source: 'MLR 2017, regulation 28(11)', url: MLR + '28' },
  { id: 'PC08', area: 'monitoring', severity: 'medium', title: 'Customer information kept up to date on a set cycle',
    elements: [el('updating customer information', /(update|refresh|review)\w* (customer|client) (files?|information|records|due diligence)|(customer|client) (files?|information|records) (are|is) (updated|reviewed|refreshed)/i), el('a set review period by risk', /(every|each|at least) (\d+|one|two|three|twelve|six) (months?|years?)|annual(ly)?|periodic/i)],
    fix: 'Set a review cycle for customer files by risk level (for example high risk yearly, others every three years) and name who owns it.',
    source: 'MLR 2017, regulation 28(11)', url: MLR + '28' },
  { id: 'PC09', area: 'monitoring', severity: 'medium', title: 'Transaction monitoring with stated rules and thresholds',
    elements: [el('transaction monitoring', /monitor\w* (of )?(transactions?|payments?|activity)|transaction monitoring/i), el('specific rules or thresholds set for this business', /threshold|£\s?\d|rules? (set|calibrated|defined)|over \d|above \d/i)],
    fix: 'Describe the monitoring rules and the thresholds you set for your business, not just the software you use.',
    source: 'MLR 2017, regulations 19 and 28(11)', url: MLR + '19' },
  { id: 'PC10', area: 'monitoring', severity: 'medium', title: 'Sanctions screening at onboarding and when lists change',
    elements: [el('sanctions screening', /sanction/i), el('timing: onboarding and on list updates', /(onboard|new customers?|at the start).{0,80}(updat|chang)|(updat|chang).{0,80}(list|designation)/i)],
    fix: 'Screen every customer and owner against the UK sanctions list at onboarding and again whenever the list changes.',
    source: 'OFSI financial sanctions guidance', url: 'https://www.gov.uk/government/publications/financial-sanctions-general-guidance' },
  { id: 'PC11', area: 'reporting', severity: 'high', title: 'Staff report suspicion internally to a nominated officer',
    elements: [el('a nominated officer or MLRO', /nominated officer|\bmlro\b|money laundering reporting officer/i), el('staff reporting suspicion to them', /(staff|employees?|colleagues?).{0,80}(report|tell|notify|raise)|internal (suspicious activity )?report/i)],
    fix: 'Name the nominated officer and say that any member of staff must report a suspicion to them straight away, using an internal report form.',
    source: 'MLR 2017, regulation 21; POCA 2002, section 330', url: POCA },
  { id: 'PC12', area: 'reporting', severity: 'high', title: 'Nominated officer decides on a SAR within a set time',
    elements: [el('a decision on an external report to the NCA', /suspicious activity report|\bsars?\b|national crime agency|\bnca\b/i), el('a set time for that decision', /within (\d+|one|two|three|five|seven|ten) (working )?(hours?|days?)|same day|without delay/i), el('a record of the decision', /record|log|document/i)],
    fix: 'Set a deadline for the nominated officer to decide on every internal report (for example within two working days), and record the decision and reasons.',
    source: 'POCA 2002, sections 330 and 331', url: POCA },
  { id: 'PC13', area: 'governance', severity: 'medium', title: 'Policy approved by senior management and reviewed yearly',
    elements: [el('approval by senior management', /approved by|signed off by|\bboard\b|\bdirectors?\b|senior management/i), el('a yearly review', /review\w* (at least )?(annually|yearly|every (12|twelve) months|each year)|annual review/i)],
    fix: 'Have a director approve the policy and review it at least once a year, recording the date of the last review.',
    source: 'MLR 2017, regulation 19', url: MLR + '19' },
  { id: 'PC14', area: 'governance', severity: 'low', title: 'Staff trained, with training recorded',
    elements: [el('AML training for staff', /train/i), el('records of the training', /record|log|register|certificate/i)],
    fix: 'Train relevant staff when they join and every year, and keep a record of who completed what and when.',
    source: 'MLR 2017, regulation 24', url: MLR + '24' },
  { id: 'PC15', area: 'records', severity: 'low', title: 'Due diligence records kept for at least five years',
    elements: [el('keeping due diligence records', /records?|copies/i), el('for five years after the relationship ends', /(five|5) years/i)],
    fix: 'Keep due diligence records and transaction records for five years from the end of the relationship.',
    source: 'MLR 2017, regulation 40', url: MLR + '40' },
];

export const SEVERITY_WEIGHT: Record<Severity, number> = { high: 3, medium: 2, low: 1 };
export const STATUS_VALUE: Record<PolicyStatus, number> = { met: 1, partial: 0.5, missing: 0 };
export const STATUS_LABEL: Record<PolicyStatus, string> = { met: 'Met', partial: 'Partial', missing: 'Missing' };

export interface ObligationResult {
  id: string;
  status: PolicyStatus;
  /** Exact sentence from the uploaded text, or empty when nothing was found. */
  quote: string;
  found: string[];
  missing: string[];
  reason: string;
}

/** Split into sentences, keeping list items and headings as their own lines. */
export function sentences(text: string): string[] {
  return text
    .replace(/\r/g, '')
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[A-Z(£0-9])/))
    .map((s) => s.trim())
    .filter((s) => s.length > 3);
}

/** Headings and list labels are not evidence: a sentence needs at least five words to count. */
const isEvidence = (s: string) => s.split(/\s+/).length >= 5;

const hit = (s: string, e: Element) => e.patterns.some((r) => r.test(s));

/** Best single sentence for one obligation. The core element must be in it. */
export function matchObligation(o: Obligation, sents: string[]): ObligationResult {
  let best = { idx: -1, count: 0 };
  sents.forEach((s, i) => {
    if (!isEvidence(s) || !hit(s, o.elements[0])) return;
    const count = o.elements.filter((e) => hit(s, e)).length;
    if (count > best.count) best = { idx: i, count };
  });
  if (best.idx < 0) {
    return { id: o.id, status: 'missing', quote: '', found: [], missing: o.elements.map((e) => e.label), reason: `No sentence in the policy covers ${o.elements[0].label}.` };
  }
  const quote = sents[best.idx];
  const found = o.elements.filter((e) => hit(quote, e)).map((e) => e.label);
  const missing = o.elements.filter((e) => !hit(quote, e)).map((e) => e.label);
  const status: PolicyStatus = missing.length === 0 ? 'met' : 'partial';
  const reason = status === 'met' ? `Covers ${found.join(' and ')}.` : `Mentions ${found.join(' and ')}, but not ${missing.join(' or ')}.`;
  return { id: o.id, status, quote, found, missing, reason };
}

/** No quote, no pass: a Met or Partial whose quote is not in the text becomes Missing. */
export function verifyQuote(r: ObligationResult, text: string): ObligationResult {
  if (r.status === 'missing') return r;
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  if (norm(text).includes(norm(r.quote))) return r;
  return { ...r, status: 'missing', quote: '', reason: 'Quote could not be found in the uploaded text, so the result was set to Missing.' };
}

export interface PolicyScore { score: number; rag: 'green' | 'amber' | 'red'; byArea: { area: Area; score: number; rag: 'green' | 'amber' | 'red'; count: number }[] }
export const ragFor = (s: number): 'green' | 'amber' | 'red' => (s >= 80 ? 'green' : s >= 50 ? 'amber' : 'red');

/** Score = sum(weight × value) / sum(weight) × 100. Green from 80, amber 50 to 79, red below 50. */
export function scorePolicy(results: { id: string; status: PolicyStatus }[]): PolicyScore {
  const byId = new Map(OBLIGATIONS.map((o) => [o.id, o]));
  const calc = (rs: typeof results) => {
    const w = rs.reduce((s, r) => s + SEVERITY_WEIGHT[byId.get(r.id)!.severity], 0);
    const v = rs.reduce((s, r) => s + SEVERITY_WEIGHT[byId.get(r.id)!.severity] * STATUS_VALUE[r.status], 0);
    return w ? Math.round((v / w) * 100) : 0;
  };
  const areas = [...new Set(OBLIGATIONS.map((o) => o.area))];
  const byArea = areas.map((area) => {
    const rs = results.filter((r) => byId.get(r.id)!.area === area);
    const s = calc(rs);
    return { area, score: s, rag: ragFor(s), count: rs.length };
  });
  const score = calc(results);
  return { score, rag: ragFor(score), byArea };
}

export interface DeclaredProfile { annualTurnover?: number; cashExpected?: boolean; quote: string[] }

/** Reads the declared activity profile, if the document states one. */
export function declaredProfile(text: string): DeclaredProfile {
  const out: DeclaredProfile = { quote: [] };
  for (const s of sentences(text)) {
    const m = s.match(/expected annual turnover (?:of|is) (?:about |around )?£\s?([\d.,]+)\s*(million|m\b|k\b|thousand)?/i);
    if (m && out.annualTurnover === undefined) {
      const n = parseFloat(m[1].replace(/,/g, ''));
      const mult = /million|m/i.test(m[2] ?? '') ? 1e6 : /k|thousand/i.test(m[2] ?? '') ? 1e3 : 1;
      out.annualTurnover = n * mult;
      if (!out.quote.includes(s)) out.quote.push(s);
    }
    if (out.cashExpected === undefined) {
      if (/(do not|does not|don't|will not|no) (accept|take|handle|expect)\w* (any )?cash|no cash (is )?expected|cash (is )?not (accepted|expected)/i.test(s)) { out.cashExpected = false; if (!out.quote.includes(s)) out.quote.push(s); }
      else if (/(accept|take|handle|expect)\w* cash/i.test(s)) { out.cashExpected = true; if (!out.quote.includes(s)) out.quote.push(s); }
    }
  }
  return out;
}

export interface CheckOutput { results: ObligationResult[]; score: PolicyScore; profile: DeclaredProfile; sentenceCount: number }

export function checkPolicy(text: string): CheckOutput {
  const sents = sentences(text);
  const results = OBLIGATIONS.map((o) => verifyQuote(matchObligation(o, sents), text));
  return { results, score: scorePolicy(results), profile: declaredProfile(text), sentenceCount: sents.length };
}

/** Top gaps: Missing before Partial, then by severity. */
export function topGaps(results: ObligationResult[], n = 5) {
  const byId = new Map(OBLIGATIONS.map((o) => [o.id, o]));
  return results
    .filter((r) => r.status !== 'met')
    .sort((a, b) => STATUS_VALUE[a.status] - STATUS_VALUE[b.status] || SEVERITY_WEIGHT[byId.get(b.id)!.severity] - SEVERITY_WEIGHT[byId.get(a.id)!.severity])
    .slice(0, n);
}
