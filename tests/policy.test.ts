import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPolicy, scorePolicy, verifyQuote, OBLIGATIONS, topGaps } from '../src/engine/policy';
import { DEMO_POLICY, profileDrift } from '../src/app/policyDemo';
import { Platform } from '../src/app/platform';

test('demo policy scores 66, amber, with the planted gaps', () => {
  const o = checkPolicy(DEMO_POLICY);
  assert.equal(o.score.score, 66);
  assert.equal(o.score.rag, 'amber');
  const by = Object.fromEntries(o.results.map((r) => [r.id, r.status]));
  assert.equal(by.PC06, 'missing');
  assert.equal(by.PC07, 'missing');
  for (const id of ['PC03', 'PC05', 'PC08', 'PC09', 'PC12', 'PC13']) assert.equal(by[id], 'partial', id);
  for (const id of ['PC01', 'PC02', 'PC04', 'PC10', 'PC11', 'PC14', 'PC15']) assert.equal(by[id], 'met', id);
});

test('no quote, no pass: every Met or Partial quote is in the text', () => {
  const o = checkPolicy(DEMO_POLICY);
  for (const r of o.results) if (r.status !== 'missing') assert.ok(DEMO_POLICY.includes(r.quote), r.id);
});

test('a quote that is not in the text is downgraded to Missing', () => {
  const r = verifyQuote({ id: 'PC01', status: 'met', quote: 'An invented sentence.', found: [], missing: [], reason: '' }, DEMO_POLICY);
  assert.equal(r.status, 'missing');
  assert.equal(r.quote, '');
});

test('headings are not evidence', () => {
  const o = checkPolicy('Training and records\nWe are a small firm in Leeds selling gold.');
  assert.equal(o.results.find((r) => r.id === 'PC14')!.status, 'missing');
});

test('score formula: weights 3, 2, 1 and values 1, 0.5, 0', () => {
  const all = OBLIGATIONS.map((o) => ({ id: o.id, status: 'met' as const }));
  assert.equal(scorePolicy(all).score, 100);
  assert.equal(scorePolicy(all.map((r) => ({ ...r, status: 'partial' as const }))).score, 50);
  assert.equal(scorePolicy(all.map((r) => ({ ...r, status: 'missing' as const }))).rag, 'red');
});

test('declared profile is read from the policy and drift is flagged', () => {
  const o = checkPolicy(DEMO_POLICY);
  assert.equal(o.profile.annualTurnover, 3_500_000);
  assert.equal(o.profile.cashExpected, false);
  const d = profileDrift(o.profile)!;
  assert.ok(d.flagged);
  assert.ok(d.ratio > 4);
});

test('top gaps put Missing first, then by severity', () => {
  const g = topGaps(checkPolicy(DEMO_POLICY).results);
  assert.deepEqual(g.slice(0, 2).map((r) => r.id), ['PC07', 'PC06']);
});

test('platform: checks and sign offs are audited and role checked', () => {
  const p = new Platform(2026, Date.UTC(2026, 11, 3, 9));
  const at = Date.UTC(2026, 11, 3, 10);
  p.dispatch({ type: 'login', at, role: 'L1' });
  p.dispatch({ type: 'policy_check', at: at + 1000, customer: 'Ashby Bullion Ltd', docName: 'a.txt', text: DEMO_POLICY, drift: 'Activity outside declared profile' });
  const chk = p.policyChecks[0];
  assert.equal(chk.output.score.score, 66);
  assert.ok(p.audit.some((a) => a.action === 'POLICY_CHECKED' && a.entity === chk.id));
  assert.ok(p.audit.some((a) => a.action === 'PROFILE_DRIFT'));
  assert.throws(() => p.dispatch({ type: 'policy_review', at: at + 2000, checkId: chk.id, obligationId: 'PC07', decision: 'approved', status: 'missing', note: '' }), /Senior Analyst/);
  p.dispatch({ type: 'switch_role', at: at + 3000, role: 'L2' });
  assert.throws(() => p.dispatch({ type: 'policy_review', at: at + 4000, checkId: chk.id, obligationId: 'PC07', decision: 'overridden', status: 'met', note: 'looks fine to me' }), /No quote, no pass/);
  assert.throws(() => p.dispatch({ type: 'policy_review', at: at + 4000, checkId: chk.id, obligationId: 'PC05', decision: 'overridden', status: 'met', note: '' }), /reason/);
  p.dispatch({ type: 'policy_review', at: at + 5000, checkId: chk.id, obligationId: 'PC07', decision: 'approved', status: 'missing', note: '' });
  p.dispatch({ type: 'policy_review', at: at + 6000, checkId: chk.id, obligationId: 'PC05', decision: 'overridden', status: 'met', note: 'Triggers are in the separate EDD procedure, seen on file' });
  assert.equal(chk.reviews.get('PC05')!.status, 'met');
  assert.ok(p.audit.some((a) => a.action === 'POLICY_OVERRIDDEN'));
  assert.equal(p.verifyAudit().ok, true);
});

test('platform: replay rebuilds the same checks', () => {
  const p = new Platform(2026, Date.UTC(2026, 11, 3, 9));
  const at = Date.UTC(2026, 11, 3, 10);
  p.dispatch({ type: 'login', at, role: 'L2' });
  p.dispatch({ type: 'policy_check', at: at + 1000, customer: 'Ashby Bullion Ltd', docName: 'a.txt', text: DEMO_POLICY });
  p.dispatch({ type: 'policy_review', at: at + 2000, checkId: p.policyChecks[0].id, obligationId: 'PC01', decision: 'approved', status: 'met', note: '' });
  const q = new Platform(2026, Date.UTC(2026, 11, 3, 9));
  q.replay(p.log);
  assert.equal(q.policyChecks.length, 1);
  assert.equal(q.policyChecks[0].reviews.size, 1);
  assert.equal(q.audit.at(-1)!.hash, p.audit.at(-1)!.hash);
});

test('incident review: first breach week and missed rules for the demo', async () => {
  const { firstBreachWeek, INCIDENT_RULES } = await import('../src/app/policyDemo');
  const o = checkPolicy(DEMO_POLICY);
  assert.equal(firstBreachWeek(o.profile.annualTurnover), 4);
  const missed = INCIDENT_RULES.filter((x) => o.results.find((r) => r.id === x.id)!.status !== 'met').map((x) => x.id);
  assert.deepEqual(missed, ['PC09', 'PC07', 'PC05', 'PC08', 'PC12']);
});

test('AML incident SAR: drafted from the incident, only the Lead approves, audited', async () => {
  const { amlSarNarrative, profileDrift: pd, firstBreachWeek: fbw } = await import('../src/app/policyDemo');
  const p = new Platform(2026, Date.UTC(2026, 11, 3, 9));
  const at = Date.UTC(2026, 11, 3, 10);
  p.dispatch({ type: 'login', at, role: 'L2' });
  p.dispatch({ type: 'policy_check', at: at + 1000, customer: 'Ashby Bullion Ltd', docName: 'a.txt', text: DEMO_POLICY, drift: 'outside profile' });
  const chk = p.policyChecks[0];
  const d = pd(chk.output.profile)!;
  const text = amlSarNarrative({ customer: chk.customer, checkId: chk.id, docName: chk.docName, declaredAnnual: chk.output.profile.annualTurnover, cashDeclaredNone: d.cashDeclaredNone, observed: d.observedTwelveWeeks, cash: d.cash, ratio: d.ratio, breachWeek: fbw(chk.output.profile.annualTurnover), missed: [{ id: 'PC07', title: 'Review trigger', source: 'MLR 2017, regulation 28(11)' }] });
  assert.match(text, /week 4/);
  assert.match(text, /£2\.47m/);
  p.dispatch({ type: 'policy_sar_draft', at: at + 2000, checkId: chk.id, text });
  assert.equal(chk.sar!.status, 'draft');
  assert.throws(() => p.dispatch({ type: 'policy_sar_approve', at: at + 3000, checkId: chk.id }), /Financial Crime Lead/);
  p.dispatch({ type: 'switch_role', at: at + 4000, role: 'LEAD' });
  p.dispatch({ type: 'policy_sar_approve', at: at + 5000, checkId: chk.id });
  assert.equal(chk.sar!.status, 'approved');
  assert.ok(p.audit.some((a) => a.action === 'SAR_APPROVED' && a.entity === chk.id));
  assert.equal(p.verifyAudit().ok, true);
});

const pad = 'This policy applies to all staff of Example Payments Ltd and is owned by the compliance team. ';
const statusOf = (text: string, id: string) => checkPolicy(pad + text).results.find((r) => r.id === id)!.status;

test('reviewer cases: vague sentences are not enough', () => {
  assert.notEqual(statusOf('Records are kept for 5 years.', 'PC15'), 'met');
  assert.notEqual(statusOf('This policy is reviewed annually by the board.', 'PC13'), 'met');
  assert.equal(statusOf('We do not carry out enhanced due diligence on high risk customers.', 'PC05'), 'missing');
});

test('different policies get different scores', () => {
  const generic = 'We take financial crime seriously. Staff should be careful and report anything strange to their manager. We follow the law at all times and expect our partners to do the same.';
  const scores = [DEMO_POLICY, generic].map((t) => checkPolicy(t).score.score);
  assert.ok(scores[1] < 20, `generic policy scored ${scores[1]}`);
  assert.notEqual(scores[0], scores[1]);
});

test('every Met result carries a quote that appears in the document', () => {
  const o = checkPolicy(DEMO_POLICY);
  for (const r of o.results) if (r.status !== 'missing') assert.ok(r.quote && DEMO_POLICY.replace(/\s+/g, ' ').includes(r.quote.replace(/\s+/g, ' ').slice(0, 40)), r.id);
});
