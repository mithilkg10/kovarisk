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

export interface Element { label: string; patterns: RegExp[]; /** How many different patterns must appear, default 1. */ min?: number }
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
const elMin = (label: string, min: number, ...patterns: RegExp[]): Element => ({ label, patterns, min });

export const OBLIGATIONS: Obligation[] = [
  { id: 'PC01', area: 'risk', severity: 'high', title: 'Written business wide risk assessment, specific to this firm',
    elements: [el('a written risk assessment', /risk assessment/i), elMin('at least two of the firm\'s own risk factors (customers, products, payment methods, delivery channels, countries)', 2, /\bcustomers?\b/i, /\b(products?|services?)\b/i, /payment methods?|\bcash\b/i, /delivery channels?|online|face to face/i, /countr|geograph|jurisdiction/i)],
    fix: 'Write a business wide risk assessment that names your own customers, products, payment methods, delivery channels and countries, and rates each one.',
    source: 'MLR 2017, regulation 18', url: MLR + '18' },
  { id: 'PC02', area: 'cdd', severity: 'high', title: 'Customer identity verified before the relationship starts',
    elements: [el('identity verification', /(verif\w+|check\w*) (the )?(identity|id\b)|identity (is|are|will be) verified|photo id|passport|driving licen[cs]e/i), el('timing: before the relationship or transaction', /\bbefore\b|prior to|at onboarding|at the start/i)],
    fix: 'State what identity evidence you collect and that it is verified before any business takes place.',
    source: 'MLR 2017, regulations 27 and 28', url: MLR + '28' },
  { id: 'PC03', area: 'cdd', severity: 'medium', title: 'Beneficial owners identified and verified',
    elements: [el('beneficial owners', /beneficial own|ultimate (beneficial )?own|persons? with significant control|\bowners?\b/i), el('verification of those owners, not only their names', /verif|confirm\w* (their|the) identity|companies house|psc register/i)],
    fix: 'For company customers, identify everyone owning or controlling more than 25% and verify their identity, not just record their names.',
    source: 'MLR 2017, regulation 28', url: MLR + '28' },
  { id: 'PC04', area: 'cdd', severity: 'high', title: 'Expected activity recorded for each customer',
    elements: [el('the expected activity or purpose of the relationship', /expected (monthly |annual |yearly )?(turnover|activity|volumes?|transactions?)|purpose and (intended )?nature|nature of the (business|relationship)/i), el('recorded on the customer file', /\b(record|document|log)\w*|customer file/i)],
    fix: 'Record each customer\'s expected turnover, payment methods (including cash) and purpose at onboarding, so later activity can be compared with it.',
    source: 'MLR 2017, regulation 28', url: MLR + '28' },
  { id: 'PC05', area: 'cdd', severity: 'high', title: 'Enhanced due diligence with defined triggers',
    elements: [el('enhanced checks for higher risk', /enhanced due diligence|\bedd\b|high(er)? risk (customers?|transactions?|clients?|relationships?)/i), el('the specific triggers that require it', /trigger|appl(y|ies) (when|where|if)|in the following (cases|circumstances)|cash (payments?|purchases?|deposits?) (above|over|of more than)|high risk (third )?countr|complex (ownership|structures?)/i), el('senior sign off', /senior (management )?(approval|sign|manager)|approved by (a )?(director|senior|the mlro)|director approval/i)],
    fix: 'List the triggers for enhanced due diligence (for example cash above a threshold, high risk countries, complex ownership), the extra checks, and who must approve.',
    source: 'MLR 2017, regulation 33', url: MLR + '33' },
  { id: 'PC06', area: 'cdd', severity: 'medium', title: 'Politically exposed persons identified',
    elements: [el('screening for politically exposed persons', /politically exposed|\bpeps?\b/i), el('extra checks or senior approval for them', /senior (management )?approv|source of (wealth|funds)|enhanced/i)],
    fix: 'Screen customers and beneficial owners for politically exposed persons and apply senior approval and source of wealth checks when one is found.',
    source: 'MLR 2017, regulation 35', url: MLR + '35' },
  { id: 'PC07', area: 'monitoring', severity: 'high', title: 'Review triggered when activity departs from the expected profile',
    elements: [el('a comparison of actual activity with the expected profile', /(differ|depart|exceed|outside|above|inconsistent|unusual|out of line).{0,60}(expected|profile|turnover|pattern)|(expected|profile).{0,60}(differ|depart|exceed|inconsistent)/i), el('a review or escalation when that happens', /review|escalat|investigat|refer/i)],
    fix: 'Say that when a customer\'s activity is materially above or different from the expected profile (for example new cash deposits), the file is reviewed and escalated within a set time.',
    source: 'MLR 2017, regulation 28(11)', url: MLR + '28' },
  { id: 'PC08', area: 'monitoring', severity: 'medium', title: 'Customer information kept up to date on a set cycle',
    elements: [el('updating customer information', /(update|refresh|review)\w* (customer|client) (files?|information|records|due diligence)|(customer|client) (files?|information|records|risk ratings?|due diligence) (are|is) (updated|reviewed|refreshed)|(risk ratings?|due diligence) (are|is) (updated|reviewed|refreshed)/i), el('a set review period', /every (\d+|one|two|three|six|twelve) (months?|years?)|at least (once )?(every|a|per) (year|\d+ (months?|years?))|\bannual(ly)?\b|\byearly\b/i)],
    fix: 'Set a review cycle for customer files by risk level (for example high risk yearly, others every three years) and name who owns it. "When needed" or "periodically" is not a cycle.',
    source: 'MLR 2017, regulation 28(11)', url: MLR + '28' },
  { id: 'PC09', area: 'monitoring', severity: 'medium', title: 'Transaction monitoring with stated rules and thresholds',
    elements: [el('transaction monitoring', /monitor\w* (of )?(all )?(transactions?|payments?|activity)|transaction monitoring/i), el('specific rules or thresholds set for this business', /threshold|£\s?\d[\d,]*|(rules?|scenarios?) (are |have been )?(set|calibrated|tuned|defined)/i)],
    fix: 'Describe the monitoring rules and the thresholds you set for your business, not just the software you use.',
    source: 'MLR 2017, regulations 19 and 28(11)', url: MLR + '19' },
  { id: 'PC10', area: 'monitoring', severity: 'medium', title: 'Sanctions screening at onboarding and when lists change',
    elements: [el('sanctions screening', /sanction/i), el('timing: at onboarding and again when the list changes', /(onboard|new customers?|at the start).{0,80}(updat|chang)|(updat|chang).{0,80}(list|designation)|in real time|real.time|\b(daily|continuously|ongoing)\b/i)],
    fix: 'Screen every customer and owner against the UK sanctions list at onboarding and again whenever the list changes.',
    source: 'OFSI financial sanctions guidance', url: 'https://www.gov.uk/government/publications/financial-sanctions-general-guidance' },
  { id: 'PC11', area: 'reporting', severity: 'high', title: 'Staff report suspicion internally to a nominated officer',
    elements: [el('a nominated officer or MLRO', /nominated officer|\bmlro\b|money laundering reporting officer/i), el('staff reporting suspicion to them', /(staff|employees?|colleagues?).{0,80}(report|tell|notify|raise)|internal (suspicious activity )?report/i)],
    fix: 'Name the nominated officer and say that any member of staff must report a suspicion to them straight away, using an internal report form.',
    source: 'MLR 2017, regulation 21; POCA 2002, section 330', url: POCA },
  { id: 'PC12', area: 'reporting', severity: 'high', title: 'Nominated officer decides on a SAR within a set time',
    elements: [el('a decision on an external report to the NCA', /suspicious activity report|\bsars?\b|national crime agency|\bnca\b/i), el('a set time for that decision', /within (\d+|one|two|three|five|seven|ten) (working |business )?(hours?|days?)|same (working )?day/i), el('a record of the decision and reasons', /\b(record|log|document)\w*/i)],
    fix: 'Set a deadline for the nominated officer to decide on every internal report (for example within two working days), and record the decision and reasons.',
    source: 'POCA 2002, sections 330 and 331', url: POCA },
  { id: 'PC13', area: 'governance', severity: 'medium', title: 'Policy approved by senior management and reviewed yearly',
    elements: [el('board or senior management oversight of the policy', /\bboard\b|\bdirectors?\b|senior management/i), el('formal approval of the policy', /(approved|signed off|adopted|ratified) by|board approv/i), el('a review at least once a year', /review\w* (at least )?(once )?(annually|yearly|every (12|twelve) months|each year|a year)|every year|each year|annual(ly)? review|reviewed annually/i)],
    fix: 'Have a director or the board formally approve the policy, review it at least once a year, and record the date of the last approval.',
    source: 'MLR 2017, regulation 19', url: MLR + '19' },
  { id: 'PC14', area: 'governance', severity: 'low', title: 'Staff trained, with training recorded',
    elements: [el('AML training for staff', /\btrain(ed|ing)?\b/i), el('records of who completed the training', /(training )?(record|log|register)s? (of|for|is kept|are kept)|keep (a )?(training )?(record|log|register)|records? of (the )?training|completion (is |of training is )?(tracked|recorded|logged|monitored)|(tracked|recorded|logged) (by|in|on) (hr|the (learning|training) (system|platform))/i)],
    fix: 'Train relevant staff when they join and every year, and keep a record of who completed what and when.',
    source: 'MLR 2017, regulation 24', url: MLR + '24' },
  { id: 'PC15', area: 'records', severity: 'low', title: 'Due diligence records kept for at least five years after the relationship ends',
    elements: [el('keeping due diligence and transaction records', /\brecords?\b|\bcopies\b/i), el('a retention period of at least five years', /\b(five|5|six|6|seven|7) years\b/i), el('counted from the end of the relationship', /after (the )?(end of (the )?(business )?relationship|(business )?relationship (ends|has ended|is ended)|account (is |has been )?closed)|from the (end|date) of the (business )?relationship/i)],
    fix: 'Keep due diligence and transaction records for five years from the end of the relationship, and say so.',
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

/** A term counts only if it is not negated just before it ("we do not carry out enhanced due diligence"). */
function affirmed(s: string, r: RegExp): boolean {
  const g = new RegExp(r.source, r.flags.includes('g') ? r.flags : r.flags + 'g');
  for (const m of s.matchAll(g)) {
    const before = s.slice(Math.max(0, (m.index ?? 0) - 60), m.index).toLowerCase().split(/[,;:]|\bbut\b/).pop() ?? '';
    if (!/\b(not|no|never|without|nor)\b[^.]*$/.test(before)) return true;
  }
  return false;
}
const hit = (s: string, e: Element) => e.patterns.filter((r) => affirmed(s, r)).length >= (e.min ?? 1);

/**
 * Best evidence for one obligation: a single sentence, or two sentences next to each other
 * (policies often split one control across two sentences). The core element must be present.
 */
export function matchObligation(o: Obligation, sents: string[]): ObligationResult {
  let best = { quote: '', count: 0 };
  const consider = (q: string) => {
    if (!hit(q, o.elements[0])) return;
    const count = o.elements.filter((e) => hit(q, e)).length;
    if (count > best.count || (count === best.count && best.quote && q.length < best.quote.length)) best = { quote: q, count };
  };
  sents.forEach((s, i) => {
    if (!isEvidence(s)) return;
    consider(s);
    const next = sents[i + 1];
    if (next && isEvidence(next) && hit(s, o.elements[0])) consider(`${s} ${next}`);
  });
  if (!best.quote) {
    return { id: o.id, status: 'missing', quote: '', found: [], missing: o.elements.map((e) => e.label), reason: `No sentence in the policy covers ${o.elements[0].label}.` };
  }
  const quote = best.quote;
  const found = o.elements.filter((e) => hit(quote, e)).map((e) => e.label);
  const missing = o.elements.filter((e) => !hit(quote, e)).map((e) => e.label);
  const status: PolicyStatus = missing.length === 0 ? 'met' : 'partial';
  const reason = status === 'met' ? `Covers ${found.join('; ')}.` : `Mentions ${found.join('; ')}, but not ${missing.join('; ')}.`;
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
