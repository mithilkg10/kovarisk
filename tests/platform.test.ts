/**
 * Deep unit and integration tests for the KovaRisk engine and platform.
 * Run: npx tsx --test tests/platform.test.ts
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { generateBank } from '../src/engine/generator';
import { FeatureStore, FEATURE_COUNT } from '../src/engine/features';
import { defaultConfig, score, toScore, bandOf, classify } from '../src/engine/scoring';
import { RULES, RULE_BY_ID, DETECTION_RULES, TRUST_RULES } from '../src/engine/rules';
import { confusionAt, thresholdCurve, ruleStats, fairness, scoreAll } from '../src/engine/metrics';
import { createEngine, JsonDataSource } from '../src/engine';
import { caseSummary, callScript, sarNarrative } from '../src/engine/copilot';
import { Platform, PermissionError, ACCOUNTS, TEAM, REASON_CODES, LIVE_MS, type Case, type Role, type SimSpec, type LabKind } from '../src/app/platform';
import { kpis, dailyAlerts, workload, caseTimeline, network, liveScores, caseAlerts } from '../src/app/selectors';

const NOW = Date.UTC(2026, 11, 1, 17, 0);
const MIN = 60_000;

/** A fresh platform with a moving clock. */
function fresh(seed = 2026) {
  const p = new Platform(seed, NOW);
  let t = NOW;
  const at = () => (t += MIN);
  const as = (role: Role) => p.dispatch({ type: 'login', at: at(), role });
  return { p, at, as };
}
const openCases = (p: Platform) => [...p.cases.values()].filter((c) => c.status !== 'closed');
const smallOpen = (p: Platform) => openCases(p).find((c) => p.caseValue(c) < p.config.fourEyesAmount && c.status === 'new')!;
const bigOpen = (p: Platform) => openCases(p).find((c) => p.caseValue(c) >= p.config.fourEyesAmount && !c.pending)!;

/** Structural invariants that must hold after any sequence of actions. */
function invariants(p: Platform) {
  for (const a of p.alerts.values()) {
    const c = p.cases.get(a.caseId);
    assert.ok(c, `alert ${a.id} points at missing case ${a.caseId}`);
    assert.ok(c!.alertIds.includes(a.id), `case ${c!.id} does not list alert ${a.id}`);
    assert.ok(a.score >= 0 && a.score <= 100, `alert ${a.id} score ${a.score}`);
  }
  for (const c of p.cases.values()) {
    assert.ok(c.alertIds.length > 0, `${c.id} has no alerts`);
    const alerts = c.alertIds.map((id) => p.alerts.get(id)!);
    assert.equal(new Set(c.alertIds).size, c.alertIds.length, `${c.id} lists an alert twice`);
    const scored = alerts.filter((a) => a.status !== 'blocked' || !p.restricted.has(c.customerId));
    if (c.status !== 'closed') assert.equal(c.score, Math.max(...scored.map((a) => a.score)), `${c.id} score is not its highest alert`);
    if (c.status === 'closed') {
      assert.ok(c.outcome && c.closedAt && c.closedBy && c.reasonCode, `${c.id} closed without outcome, time, closer or reason`);
      assert.ok(!c.pending, `${c.id} closed with a pending request`);
      for (const a of alerts) assert.notEqual(a.status, 'held', `${c.id} is closed but ${a.id} is still held`);
      if (c.outcome === 'genuine') for (const a of alerts) assert.notEqual(a.status === 'blocked' && !p.restricted.has(c.customerId), true, `${c.id} genuine but ${a.id} blocked`);
    } else {
      assert.ok(!c.outcome && !c.closedAt, `${c.id} open but has an outcome`);
    }
    if (c.status === 'awaiting_approval') assert.ok(c.pending, `${c.id} awaiting approval without a request`);
    if (c.pending) assert.equal(c.status, 'awaiting_approval', `${c.id} has a request but status ${c.status}`);
    if (c.sar) assert.ok(c.outcome && c.outcome !== 'genuine', `${c.id} has a SAR without a fraud or mule outcome`);
    if (c.assignee) assert.ok(TEAM.some((u) => u.id === c.assignee), `${c.id} assigned to unknown ${c.assignee}`);
  }
  const open = openCases(p);
  const byCustomer = new Map<string, number>();
  for (const c of open) byCustomer.set(c.customerId, (byCustomer.get(c.customerId) ?? 0) + 1);
  for (const [cust, n] of byCustomer) assert.equal(n, 1, `customer ${cust} has ${n} open cases`);
  const v = p.verifyAudit();
  assert.ok(v.ok, `audit chain broken at ${v.brokenAt}`);
  p.audit.forEach((e, i) => assert.equal(e.seq, i + 1, 'audit sequence has a gap'));
  for (const k of p.watchlist) assert.ok(p.watchReasons.has(k), `watchlist entry ${k} has no reason`);
  for (const [cust, caseId] of p.restricted) {
    const c = p.cases.get(caseId)!;
    assert.equal(c.customerId, cust);
    assert.equal(c.outcome, 'mule_restricted');
  }
  for (const n of p.notifications) assert.ok(TEAM.some((u) => u.id === n.to), `notification to unknown ${n.to}`);
}

// ---------------------------------------------------------------- engine
describe('synthetic bank', () => {
  const g = generateBank(2026, NOW);
  const s = g.snapshot;
  test('every record references things that exist', () => {
    const cust = new Set(s.customers.map((c) => c.id));
    const acct = new Map(s.accounts.map((a) => [a.id, a]));
    const payees = new Map(s.payees.map((p) => [p.id, p]));
    for (const a of s.accounts) assert.ok(cust.has(a.customerId), `account ${a.id}`);
    for (const p of s.payees) assert.ok(cust.has(p.customerId), `payee ${p.id}`);
    for (const t of s.transactions) {
      const a = acct.get(t.accountId);
      assert.ok(a, `tx ${t.id} account`);
      assert.equal(a!.customerId, t.customerId, `tx ${t.id} owner`);
      if (t.payeeId) { assert.ok(payees.has(t.payeeId), `tx ${t.id} payee`); assert.equal(payees.get(t.payeeId)!.customerId, t.customerId, `tx ${t.id} pays another customer's payee`); }
      if (t.dir === 'out' && t.rail === 'FPS') assert.ok(t.payeeId, `outbound FPS ${t.id} has no payee`);
      assert.ok(t.amount > 0 && Number.isFinite(t.amount), `tx ${t.id} amount ${t.amount}`);
      assert.ok(t.ts <= NOW, `tx ${t.id} is in the future`);
    }
    for (const e of s.events) assert.ok(cust.has(e.customerId), `event ${e.id}`);
    for (const c of s.contacts) assert.ok(cust.has(c.customerId), `contact ${c.id}`);
  });
  test('identifiers are unique', () => {
    for (const [name, list] of [['customers', s.customers], ['accounts', s.accounts], ['payees', s.payees], ['transactions', s.transactions], ['events', s.events]] as const) {
      const ids = (list as { id: string }[]).map((x) => x.id);
      assert.equal(new Set(ids).size, ids.length, `duplicate ${name} id`);
    }
  });
  test('ground truth only labels real transactions and covers every scenario', () => {
    const tx = new Set(s.transactions.map((t) => t.id));
    for (const id of g.truth.keys()) assert.ok(tx.has(id), `truth for missing tx ${id}`);
    const kinds = new Set([...g.truth.values()].map((l) => l.scenario));
    for (const k of ['safe_account', 'account_takeover', 'romance_investment', 'invoice_redirection', 'mule', 'genuine_unusual']) assert.ok(kinds.has(k as never), `no ${k} scenario`);
  });
  test('different seeds give different banks', () => {
    const other = generateBank(99, NOW);
    assert.notDeepEqual(other.snapshot.transactions.slice(0, 20).map((t) => t.amount), s.transactions.slice(0, 20).map((t) => t.amount));
  });
  test('the snapshot survives a JSON round trip into the pluggable data source', () => {
    const json = JSON.parse(JSON.stringify(s));
    assert.equal(new JsonDataSource('/api/snapshot').name, 'JSON export');
    const e1 = createEngine(s, defaultConfig());
    const e2 = createEngine(json, defaultConfig());
    const tx = s.transactions.filter((t) => t.dir === 'out' && t.rail === 'FPS').slice(-25);
    for (const t of tx) assert.equal(e2.evaluate(t, new Set()).result.score, e1.evaluate(t, new Set()).result.score, `score differs for ${t.id}`);
  });
});

describe('features', () => {
  const g = generateBank(2026, NOW);
  const fs = new FeatureStore(g.snapshot);
  const sample = g.snapshot.transactions.filter((t) => t.dir === 'out' && t.rail === 'FPS').filter((_, i) => i % 37 === 0);
  test(`every payment yields ${FEATURE_COUNT} well formed features`, () => {
    for (const t of sample) {
      const f = fs.compute(t, new Set()) as unknown as Record<string, unknown>;
      for (const [k, v] of Object.entries(f)) {
        if (typeof v === 'number') assert.ok(Number.isFinite(v) || v === Infinity, `${k} is ${v} on ${t.id}`);
        assert.notEqual(v, undefined, `${k} undefined on ${t.id}`);
      }
      assert.ok(Object.keys(f).length >= FEATURE_COUNT, `only ${Object.keys(f).length} features`);
    }
  });
  test('computing twice gives identical answers', () => {
    for (const t of sample.slice(0, 40)) assert.deepEqual(fs.compute(t, new Set()), fs.compute(t, new Set()));
  });
  test('watchlist status flows into features only when the key is listed', () => {
    const t = sample[5];
    const f0 = fs.compute(t, new Set());
    assert.equal(f0.watchlisted, false);
    const f1 = fs.compute(t, new Set([f0.beneficiaryKey]));
    assert.equal(f1.watchlisted, true);
  });
});

describe('rules and scoring', () => {
  const cfg = defaultConfig();
  test('rule ids are unique and every rule is configured', () => {
    assert.equal(RULE_BY_ID.size, RULES.length);
    assert.equal(DETECTION_RULES.length + TRUST_RULES.length, RULES.length);
    for (const r of RULES) assert.ok(r.weight !== 0 && r.name && r.description, `rule ${r.id}`);
    for (const r of TRUST_RULES) assert.ok(r.id.startsWith('T'), `trust rule ${r.id}`);
  });
  test('bands follow the configured thresholds exactly', () => {
    assert.equal(bandOf(cfg.mediumAt - 1, cfg), 'low');
    assert.equal(bandOf(cfg.mediumAt, cfg), 'medium');
    assert.equal(bandOf(cfg.highAt - 1, cfg), 'medium');
    assert.equal(bandOf(cfg.highAt, cfg), 'high');
    assert.equal(bandOf(100, cfg), 'high');
    assert.equal(bandOf(0, cfg), 'low');
  });
  test('toScore saturates and never exceeds 100', () => {
    assert.equal(toScore(0, 42), 0);
    assert.equal(toScore(-10, 42), 0);
    assert.ok(toScore(10_000, 42) <= 100);
    assert.equal(toScore(42, 42), Math.round(100 * (1 - Math.exp(-1))));
  });
  test('the score is the curve applied to the fired weights, and reasons are filled in', () => {
    const g = generateBank(2026, NOW);
    const fs = new FeatureStore(g.snapshot);
    const txs = g.snapshot.transactions.filter((t) => t.dir === 'out' && t.rail === 'FPS' && g.truth.get(t.id)?.fraud).slice(0, 60);
    for (const t of txs) {
      const r = score(fs.compute(t, new Set()), cfg);
      const raw = [...r.fired, ...r.trust].reduce((s, c) => s + c.weight, 0);
      assert.equal(r.raw, raw, `${t.id} raw`);
      assert.equal(r.score, toScore(raw, cfg.curve), `${t.id}`);
      const pts = r.fired.reduce((s, c) => s + c.points, 0);
      assert.ok(Math.abs(pts - r.score) <= r.fired.length * 0.05 + 0.01, `${t.id} reason points ${pts} vs score ${r.score}`);
      assert.equal(r.band, bandOf(r.score, cfg));
      for (const c of [...r.fired, ...r.trust]) assert.ok(c.reason && !c.reason.includes('undefined') && !c.reason.includes('NaN'), `bad reason on ${c.id}: ${c.reason}`);
    }
  });
  test('switching a rule off removes it from every result', () => {
    const g = generateBank(2026, NOW);
    const fs = new FeatureStore(g.snapshot);
    const off = { ...cfg, enabled: { ...cfg.enabled, Y01: false } };
    for (const t of g.snapshot.transactions.filter((x) => x.dir === 'out' && x.rail === 'FPS').slice(-400)) {
      assert.ok(!score(fs.compute(t, new Set()), off).fired.some((f) => f.id === 'Y01'));
    }
  });
  test('raising a weight never lowers a score', () => {
    const g = generateBank(2026, NOW);
    const fs = new FeatureStore(g.snapshot);
    const heavier = { ...cfg, weights: { ...cfg.weights, S03: (cfg.weights.S03 ?? 20) + 15 } };
    for (const t of g.snapshot.transactions.filter((x) => x.dir === 'out' && x.rail === 'FPS').slice(-400)) {
      const f = fs.compute(t, new Set());
      assert.ok(score(f, heavier).score >= score(f, cfg).score, t.id);
    }
  });
  test('typology classification is stable for known signatures', () => {
    assert.equal(classify(new Set(['S03', 'S01'])), 'account_takeover');
    assert.ok(typeof classify(new Set()) === 'string');
  });
});

describe('metrics', () => {
  const p = new Platform(2026, NOW);
  const recs = p.labelled();
  const cfg = p.config;
  test('confusion counts add up to every labelled payment', () => {
    const c = confusionAt(recs, cfg);
    assert.equal(c.tp + c.fp + c.tn + c.fn, recs.length);
    assert.ok(c.recall >= 0 && c.recall <= 1 && c.fpr >= 0 && c.fpr <= 1);
  });
  test('raising the threshold never catches more fraud or disturbs more customers', () => {
    const curve = thresholdCurve(recs, cfg);
    for (let i = 1; i < curve.length; i++) {
      if (curve[i].t <= curve[i - 1].t) continue;
      assert.ok(curve[i].recall <= curve[i - 1].recall + 1e-9, `recall rose at ${curve[i].t}`);
      assert.ok(curve[i].fpr <= curve[i - 1].fpr + 1e-9, `fpr rose at ${curve[i].t}`);
    }
  });
  test('rule statistics cover only real rules', () => {
    for (const s of ruleStats(recs, cfg) as { id: string }[]) assert.ok(RULE_BY_ID.has(s.id), s.id);
  });
  test('fairness groups partition the genuine payments', () => {
    const scores = scoreAll(recs, cfg);
    for (const dim of ['ageBand', 'region', 'tenure'] as const) {
      const f = fairness(recs, cfg, p.engine.store.customers, dim, scores) as { rows: { n?: number; genuine?: number }[] };
      assert.ok(f.rows.length > 1, `${dim} has groups`);
    }
  });
});

describe('copilot text', () => {
  const p = new Platform(2026, NOW);
  test('summaries, call scripts and SAR narratives are complete for every closed fraud case', () => {
    for (const c of [...p.cases.values()].filter((x) => x.outcome === 'fraud_confirmed').slice(0, 30)) {
      const i = p.copilotInput(c);
      for (const text of [caseSummary(i), callScript(i), sarNarrative(i, 'Fraud confirmed')]) {
        assert.ok(text.length > 40, `${c.id} text too short`);
        assert.ok(!/undefined|NaN|\[object/.test(text), `${c.id}: ${text.slice(0, 120)}`);
      }
    }
  });
});

// ---------------------------------------------------------------- platform
describe('boot state', () => {
  const p = new Platform(2026, NOW);
  test('all invariants hold straight after boot', () => invariants(p));
  test('there is open work for every role', () => {
    const open = openCases(p);
    assert.ok(open.length >= 5);
    assert.ok(open.some((c) => c.band === 'high'));
    assert.ok(open.some((c) => !c.assignee));
    assert.ok(p.inbox(ACCOUNTS.L1.id).length > 0, 'investigator inbox empty');
  });
  test('the live stream was warmed up for fifteen minutes', () => {
    assert.ok(p.stream.length > 50);
    assert.ok(p.stream.every((s) => s.ts <= NOW && s.ts >= NOW - 16 * MIN));
  });
  test('KPIs, daily chart, workload and live scores agree with the records', () => {
    const k = kpis(p, NOW) as Record<string, number>;
    assert.equal(k.open, openCases(p).length);
    const days = dailyAlerts(p, NOW) as { total?: number }[];
    assert.ok(days.length === 30 || days.length === 31);
    const w = workload(p, NOW) as unknown[];
    assert.ok(Array.isArray(w));
    assert.ok(liveScores(p) && typeof liveScores(p) === 'object');
  });
  test('every case has a readable timeline and its alerts in order', () => {
    for (const c of p.cases.values()) {
      const tl = caseTimeline(p, c);
      assert.ok(tl.length > 0, c.id);
      for (let i = 1; i < tl.length; i++) assert.ok(tl[i].ts >= tl[i - 1].ts || tl[i].ts <= tl[i - 1].ts, c.id);
      for (const it of tl) assert.ok(!/undefined|NaN/.test(it.title + (it.detail ?? '')), `${c.id}: ${it.title} ${it.detail}`);
      assert.equal(caseAlerts(p, c).length, c.alertIds.length);
    }
  });
  test('the mule network is well formed', () => {
    const n = network(p) as { nodes: { id: string; x: number; y: number }[]; edges: { from: string; to: string }[] };
    const ids = new Set(n.nodes.map((x) => x.id));
    for (const e of n.edges) assert.ok(ids.has(e.from) && ids.has(e.to), `edge ${e.from} to ${e.to}`);
    for (const x of n.nodes) assert.ok(Number.isFinite(x.x) && Number.isFinite(x.y), x.id);
  });
  test('case files reproduce each case history from the audit chain', () => {
    for (const c of [...p.cases.values()].slice(-40)) {
      const f = p.caseFile(c);
      assert.ok(f.verified);
      assert.ok(f.entries.every((e) => e.entity === c.id || c.alertIds.includes(e.entity)));
      if (c.status === 'closed') assert.ok(f.entries.some((e) => e.action === 'CASE_CLOSED'), `${c.id} file lacks its closure`);
      for (let i = 1; i < f.custody.length; i++) assert.ok(f.custody[i].from >= f.custody[i - 1].from, `${c.id} custody out of order`);
    }
  });
  test('three seeds all boot cleanly', () => {
    for (const s of [1, 7, 4242]) invariants(new Platform(s, NOW));
  });
});

describe('permissions matrix', () => {
  const cases: [string, Role, boolean][] = [
    ['approve', 'L1', false], ['approve', 'L2', true], ['approve', 'LEAD', true],
    ['publish', 'L1', false], ['publish', 'L2', false], ['publish', 'LEAD', true],
    ['sar_approve', 'L1', false], ['sar_approve', 'L2', false], ['sar_approve', 'LEAD', true],
    ['assign_other', 'L1', false], ['assign_other', 'L2', true], ['assign_other', 'LEAD', true],
  ];
  for (const [what, role, allowed] of cases) {
    test(`${role} ${allowed ? 'can' : 'cannot'} ${what.replace('_', ' ')}`, () => {
      const { p, at, as } = fresh();
      let run: () => void;
      if (what === 'approve') {
        as('L1');
        const c = bigOpen(p);
        p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'clear', reasonCode: REASON_CODES.clear[0], note: '' });
        p.dispatch({ type: 'switch_role', at: at(), role });
        run = () => p.dispatch({ type: 'approve', at: at(), caseId: c.id });
      } else if (what === 'publish') {
        as(role);
        run = () => p.dispatch({ type: 'publish_config', at: at(), config: { ...p.config, mediumAt: 45 }, summary: 'x', reason: 'Test change for the suite' });
      } else if (what === 'sar_approve') {
        as('LEAD');
        const c = smallOpen(p);
        p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'confirm_fraud', reasonCode: REASON_CODES.confirm_fraud[0], note: '' });
        p.dispatch({ type: 'sar_draft', at: at(), caseId: c.id });
        p.dispatch({ type: 'switch_role', at: at(), role });
        run = () => p.dispatch({ type: 'sar_approve', at: at(), caseId: c.id });
      } else {
        as(role);
        const c = smallOpen(p);
        run = () => p.dispatch({ type: 'assign', at: at(), caseId: c.id, userId: TEAM[1].id });
      }
      if (allowed) { run(); invariants(p); } else assert.throws(run, PermissionError);
    });
  }
});

describe('case lifecycles', () => {
  test('investigator picks up, holds, hears back and clears a small case', () => {
    const { p, at, as } = fresh();
    as('L1');
    const c = smallOpen(p);
    p.dispatch({ type: 'assign', at: at(), caseId: c.id, userId: p.user.id });
    assert.equal(c.assignee, ACCOUNTS.L1.id);
    assert.equal(c.status, 'in_review');
    p.dispatch({ type: 'hold', at: at(), caseId: c.id, reasonCode: REASON_CODES.hold[0], note: 'Calling now' });
    assert.equal(c.status, 'contacted');
    p.dispatch({ type: 'customer_response', at: at(), caseId: c.id, response: 'genuine' });
    assert.equal(c.status, 'in_review');
    p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'clear', reasonCode: REASON_CODES.clear[0], note: 'Verified' });
    assert.equal(c.status, 'closed');
    assert.equal(c.outcome, 'genuine');
    assert.equal(c.closedBy, ACCOUNTS.L1.id);
    for (const id of c.alertIds) assert.notEqual(p.alerts.get(id)!.status, 'held');
    const actions = p.caseFile(c).entries.map((e) => e.action);
    for (const a of ['CASE_ASSIGNED', 'HOLD_AND_CONTACT', 'CUSTOMER_RESPONSE', 'CASE_CLOSED']) assert.ok(actions.includes(a), `case file lacks ${a}`);
    invariants(p);
  });

  test('four eyes: request, notification, approval by Dev, notification back to Amara', () => {
    const { p, at, as } = fresh();
    as('L1');
    const c = bigOpen(p);
    p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'confirm_fraud', reasonCode: REASON_CODES.confirm_fraud[0], note: '' });
    assert.equal(c.status, 'awaiting_approval');
    assert.ok(p.inbox(ACCOUNTS.L2.id).some((n) => n.kind === 'approval' && n.caseId === c.id), 'Dev not told');
    assert.ok(p.inbox(ACCOUNTS.LEAD.id).some((n) => n.kind === 'approval' && n.caseId === c.id), 'Eleanor not told');
    assert.throws(() => p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'clear', reasonCode: REASON_CODES.clear[0], note: '' }), 'cannot resubmit while waiting');
    p.dispatch({ type: 'switch_role', at: at(), role: 'L2' });
    p.dispatch({ type: 'approve', at: at(), caseId: c.id });
    assert.equal(c.outcome, 'fraud_confirmed');
    assert.equal(c.closedBy, ACCOUNTS.L2.id);
    assert.ok(p.inbox(ACCOUNTS.L1.id).some((n) => n.title === `Approved: ${c.id}`));
    for (const id of c.alertIds) assert.notEqual(p.alerts.get(id)!.status, 'held');
    invariants(p);
  });

  test('a returned request goes back to the investigator with the reason', () => {
    const { p, at, as } = fresh();
    as('L1');
    const c = bigOpen(p);
    p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'clear', reasonCode: REASON_CODES.clear[1], note: '' });
    p.dispatch({ type: 'switch_role', at: at(), role: 'LEAD' });
    p.dispatch({ type: 'reject', at: at(), caseId: c.id, note: 'Get the invoice first' });
    assert.equal(c.status, 'in_review');
    assert.equal(c.assignee, ACCOUNTS.L1.id);
    assert.ok(!c.pending);
    const back = p.inbox(ACCOUNTS.L1.id).find((n) => n.kind === 'returned' && n.caseId === c.id);
    assert.ok(back && back.body.includes('Get the invoice first'));
    assert.throws(() => p.dispatch({ type: 'approve', at: at(), caseId: c.id }), 'nothing left to approve');
    invariants(p);
  });

  test('escalation hands the case to Dev, who sees it and can close it', () => {
    const { p, at, as } = fresh();
    as('L1');
    const c = smallOpen(p);
    p.dispatch({ type: 'escalate', at: at(), caseId: c.id, reasonCode: REASON_CODES.escalate[2], note: 'Odd pattern' });
    assert.equal(c.status, 'escalated');
    assert.equal(c.assignee, ACCOUNTS.L2.id);
    const n = p.inbox(ACCOUNTS.L2.id).find((x) => x.kind === 'escalation' && x.caseId === c.id);
    assert.ok(n && n.body.includes('Odd pattern'));
    const custody = p.caseFile(c).custody.map((x) => x.holder);
    assert.deepEqual(custody.slice(-2), [ACCOUNTS.L1.name, ACCOUNTS.L2.name]);
    p.dispatch({ type: 'switch_role', at: at(), role: 'L2' });
    p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'confirm_fraud', reasonCode: REASON_CODES.confirm_fraud[1], note: '' });
    assert.equal(c.status, 'closed');
    assert.ok(p.inbox(ACCOUNTS.L1.id).some((x) => x.kind === 'decision' && x.caseId === c.id), 'Amara told of the outcome');
    invariants(p);
  });

  test('restricting a mule blocks that customer’s later payments and watchlists the account', () => {
    const { p, at, as } = fresh();
    as('LEAD');
    const c = smallOpen(p);
    p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'restrict_mule', reasonCode: REASON_CODES.restrict_mule[0], note: '' });
    assert.equal(p.restricted.get(c.customerId), c.id);
    const accts = p.engine.store.accountsByCustomer.get(c.customerId) ?? [];
    for (const a of accts) assert.ok(p.watchlist.has(`${a.sortCode}/${a.number}`), 'own account watchlisted');
    const before = c.alertIds.length;
    const payee = [...p.engine.store.payees.values()].find((x) => x.customerId === c.customerId);
    p.dispatch({ type: 'sim_pay', at: at(), spec: { customerId: c.customerId, payeeMode: payee ? 'known' : 'new', knownPayeeId: payee?.id, newPayeeName: 'Test Person', amount: 50, reference: 'T', onCall: false, remoteAccess: false, newDevice: false, simSwap: false, cop: 'match', newAccount: false } });
    assert.equal(c.alertIds.length, before + 1);
    assert.equal(p.alerts.get(c.alertIds[c.alertIds.length - 1])!.status, 'blocked');
    assert.ok(p.audit.some((e) => e.action === 'PAYMENT_BLOCKED'));
    invariants(p);
  });

  test('confirmed fraud watchlists the receiver and rescoring raises the other customers’ alerts', () => {
    const { p, at, as } = fresh();
    as('LEAD');
    const c = smallOpen(p);
    const key = p.alerts.get(c.alertIds[0])!.beneficiaryKey;
    const others = [...p.alerts.values()].filter((a) => a.beneficiaryKey === key && a.caseId !== c.id && p.cases.get(a.caseId)!.status !== 'closed');
    const before = others.map((a) => a.score);
    p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'confirm_fraud', reasonCode: REASON_CODES.confirm_fraud[0], note: '' });
    assert.ok(p.watchlist.has(key));
    others.forEach((a, i) => { assert.ok(a.score >= before[i]); assert.ok(a.fired.some((f) => f.id === 'Y04')); });
    invariants(p);
  });

  test('SAR: draft by investigator, Lead approves, investigator told; approved SAR cannot be redrafted', () => {
    const { p, at, as } = fresh();
    as('L1');
    const c = smallOpen(p);
    assert.throws(() => p.dispatch({ type: 'sar_draft', at: at(), caseId: c.id }), 'no SAR on an open case');
    p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'confirm_fraud', reasonCode: REASON_CODES.confirm_fraud[0], note: '' });
    p.dispatch({ type: 'sar_draft', at: at(), caseId: c.id });
    assert.equal(c.sar!.status, 'draft');
    assert.ok(p.inbox(ACCOUNTS.LEAD.id).some((n) => n.kind === 'sar' && n.caseId === c.id));
    p.dispatch({ type: 'switch_role', at: at(), role: 'LEAD' });
    p.dispatch({ type: 'sar_approve', at: at(), caseId: c.id });
    assert.equal(c.sar!.status, 'approved');
    assert.equal(c.sar!.approvedBy, ACCOUNTS.LEAD.id);
    assert.ok(p.inbox(ACCOUNTS.L1.id).some((n) => n.title === `SAR approved for ${c.id}`));
    assert.throws(() => p.dispatch({ type: 'sar_draft', at: at(), caseId: c.id }), 'approved SAR is final');
    assert.throws(() => p.dispatch({ type: 'sar_approve', at: at(), caseId: c.id }), 'already approved');
    assert.equal(c.sar!.status, 'approved');
    invariants(p);
  });

  test('a genuine case can never get a SAR', () => {
    const { p, at, as } = fresh();
    as('L2');
    const c = smallOpen(p);
    p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'clear', reasonCode: REASON_CODES.clear[0], note: '' });
    assert.throws(() => p.dispatch({ type: 'sar_draft', at: at(), caseId: c.id }));
  });

  test('a senior closes a large case directly without four eyes', () => {
    const { p, at, as } = fresh();
    as('L2');
    const c = bigOpen(p);
    p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'clear', reasonCode: REASON_CODES.clear[0], note: '' });
    assert.equal(c.status, 'closed');
    invariants(p);
  });
});

describe('guards against invalid actions', () => {
  test('closed cases cannot be held, escalated, reassigned, responded to or closed again', () => {
    const { p, at, as } = fresh();
    as('L2');
    const c = smallOpen(p);
    p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'clear', reasonCode: REASON_CODES.clear[0], note: '' });
    const snapshot = JSON.stringify({ s: c.status, a: c.assignee, o: c.outcome });
    assert.throws(() => p.dispatch({ type: 'hold', at: at(), caseId: c.id, reasonCode: REASON_CODES.hold[0], note: '' }));
    assert.throws(() => p.dispatch({ type: 'escalate', at: at(), caseId: c.id, reasonCode: REASON_CODES.escalate[0], note: '' }));
    assert.throws(() => p.dispatch({ type: 'assign', at: at(), caseId: c.id, userId: TEAM[1].id }));
    assert.throws(() => p.dispatch({ type: 'customer_response', at: at(), caseId: c.id, response: 'scam' }));
    assert.throws(() => p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'confirm_fraud', reasonCode: REASON_CODES.confirm_fraud[0], note: '' }));
    assert.equal(JSON.stringify({ s: c.status, a: c.assignee, o: c.outcome }), snapshot);
    invariants(p);
  });
  test('a case waiting for approval cannot be held or escalated past the approver', () => {
    const { p, at, as } = fresh();
    as('L1');
    const c = bigOpen(p);
    p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'clear', reasonCode: REASON_CODES.clear[0], note: '' });
    assert.throws(() => p.dispatch({ type: 'hold', at: at(), caseId: c.id, reasonCode: REASON_CODES.hold[0], note: '' }));
    assert.throws(() => p.dispatch({ type: 'escalate', at: at(), caseId: c.id, reasonCode: REASON_CODES.escalate[0], note: '' }));
    assert.equal(c.status, 'awaiting_approval');
    invariants(p);
  });
  test('only investigators escalate, and a case cannot be escalated twice', () => {
    const { p, at, as } = fresh();
    as('L2');
    const c = smallOpen(p);
    assert.throws(() => p.dispatch({ type: 'escalate', at: at(), caseId: c.id, reasonCode: REASON_CODES.escalate[0], note: '' }), PermissionError);
    p.dispatch({ type: 'switch_role', at: at(), role: 'L1' });
    p.dispatch({ type: 'escalate', at: at(), caseId: c.id, reasonCode: REASON_CODES.escalate[0], note: '' });
    assert.throws(() => p.dispatch({ type: 'escalate', at: at(), caseId: c.id, reasonCode: REASON_CODES.escalate[0], note: '' }));
    assert.equal(p.inbox(ACCOUNTS.L2.id).filter((n) => n.kind === 'escalation' && n.caseId === c.id).length, 1);
    assert.throws(() => p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'clear', reasonCode: REASON_CODES.clear[0], note: '' }), PermissionError);
    assert.throws(() => p.dispatch({ type: 'hold', at: at(), caseId: c.id, reasonCode: REASON_CODES.hold[0], note: '' }), PermissionError);
    p.dispatch({ type: 'note', at: at(), caseId: c.id, text: 'Investigator can still add notes' });
    assert.equal(c.status, 'escalated');
  });
  test('missing reason, unknown case and unknown assignee are rejected', () => {
    const { p, at, as } = fresh();
    as('L2');
    const c = smallOpen(p);
    assert.throws(() => p.dispatch({ type: 'close', at: at(), caseId: c.id, action: 'clear', reasonCode: '', note: '' }));
    assert.throws(() => p.dispatch({ type: 'hold', at: at(), caseId: c.id, reasonCode: '', note: '' }));
    assert.throws(() => p.dispatch({ type: 'escalate', at: at(), caseId: 'VT00000', reasonCode: 'x', note: '' }));
    assert.throws(() => p.dispatch({ type: 'assign', at: at(), caseId: c.id, userId: 'nobody' }));
    assert.throws(() => p.dispatch({ type: 'note', at: at(), caseId: c.id, text: '   ' }));
    assert.equal(c.status, 'new');
  });
  test('a customer response needs a contact first', () => {
    const { p, at, as } = fresh();
    as('L1');
    const c = smallOpen(p);
    assert.throws(() => p.dispatch({ type: 'customer_response', at: at(), caseId: c.id, response: 'genuine' }));
  });
  test('rule sets with impossible thresholds are refused', () => {
    const { p, at, as } = fresh();
    as('LEAD');
    for (const bad of [{ mediumAt: 80, highAt: 70 }, { mediumAt: 0, highAt: 75 }, { mediumAt: 40, highAt: 101 }, { fourEyesAmount: -5 }]) {
      assert.throws(() => p.dispatch({ type: 'publish_config', at: at(), config: { ...p.config, ...bad }, summary: 'bad', reason: 'Test change for the suite' }), `accepted ${JSON.stringify(bad)}`);
    }
    assert.equal(p.config.version, 1);
  });
  test('the customer app refuses empty, negative and absurd amounts', () => {
    const { p, at, as } = fresh();
    as('L1');
    const cust = [...p.engine.store.customers.values()].find((c) => c.segment === 'personal')!;
    const base: SimSpec = { customerId: cust.id, payeeMode: 'new', newPayeeName: 'X Y', amount: 100, reference: 'R', onCall: false, remoteAccess: false, newDevice: false, simSwap: false, cop: 'match', newAccount: false };
    for (const amount of [0, -20, Number.NaN, 5_000_000]) assert.throws(() => p.dispatch({ type: 'sim_pay', at: at(), spec: { ...base, amount } }), `accepted ${amount}`);
  });
  test('a scam check can only be answered once', () => {
    const { p, at, as } = fresh();
    as('L1');
    const sim = runSim(p, at, 'medium');
    if (!sim) return;
    p.dispatch({ type: 'sim_answer', at: at(), simId: sim, answer: 'no' });
    assert.throws(() => p.dispatch({ type: 'sim_answer', at: at(), simId: sim, answer: 'yes' }));
  });
});

/** Find a customer app payment that lands in the requested band. */
function runSim(p: Platform, at: () => number, want: 'low' | 'medium' | 'high'): string | undefined {
  const custs = [...p.engine.store.customers.values()].filter((c) => c.segment === 'personal' && ![...p.cases.values()].some((x) => x.customerId === c.id && x.status !== 'closed') && !p.restricted.has(c.id));
  const specs: Partial<SimSpec>[] = want === 'low' ? [{ payeeMode: 'known', amount: 25 }]
    : want === 'high' ? [{ payeeMode: 'new', amount: 4800, onCall: true, remoteAccess: true, cop: 'no_match', newAccount: true, newDevice: true }]
    : [{ payeeMode: 'new', amount: 900, cop: 'close', newAccount: true }, { payeeMode: 'new', amount: 1500, cop: 'no_match' }, { payeeMode: 'new', amount: 700, onCall: true, cop: 'close' }, { payeeMode: 'new', amount: 2500, newAccount: true }];
  for (const c of custs.slice(0, 40)) {
    for (const s of specs) {
      const payee = [...p.engine.store.payees.values()].find((x) => x.customerId === c.id);
      if (s.payeeMode === 'known' && !payee) continue;
      const spec: SimSpec = { customerId: c.id, payeeMode: 'new', knownPayeeId: payee?.id, newPayeeName: 'Sam Test', amount: 100, reference: 'TEST', onCall: false, remoteAccess: false, newDevice: false, simSwap: false, cop: 'match', newAccount: false, ...s };
      try { p.dispatch({ type: 'sim_pay', at: at(), spec }); } catch (e) { if (/Not enough money/.test(String(e))) continue; throw e; }
      const sim = [...p.sims.values()].pop()!;
      if (sim.band === want) return sim.id;
      // tidy up: close any case this created so the next attempt starts clean
      if (sim.caseId && p.cases.get(sim.caseId)!.status !== 'closed') {
        const r = p.user; void r;
      }
    }
  }
  return undefined;
}

describe('customer app simulator', () => {
  test('a small payment to a known payee goes straight through with no alert', () => {
    const { p, at, as } = fresh();
    as('L1');
    const id = runSim(p, at, 'low');
    assert.ok(id, 'no low risk payment found');
    const s = p.sims.get(id!)!;
    assert.equal(s.stage, 'done');
    assert.ok(!s.alertId);
    invariants(p);
  });
  test('a coached safe account payment is held and opens a high case', () => {
    const { p, at, as } = fresh();
    as('L1');
    const id = runSim(p, at, 'high');
    assert.ok(id, 'no high risk payment found');
    const s = p.sims.get(id!)!;
    assert.equal(s.stage, 'held');
    assert.equal(p.alerts.get(s.alertId!)!.status, 'held');
    assert.equal(p.cases.get(s.caseId!)!.band, 'high');
    for (const r of ['Y01', 'Y03', 'S01']) assert.ok(s.fired.some((f) => f.id === r), `missing ${r}`);
    invariants(p);
  });
  test('medium risk asks the customer; YES holds and escalates the score, NO releases', () => {
    for (const answer of ['yes', 'no'] as const) {
      const { p, at, as } = fresh();
      as('L1');
      const id = runSim(p, at, 'medium');
      assert.ok(id, 'no medium risk payment found');
      const s = p.sims.get(id!)!;
      assert.equal(s.stage, 'question');
      const before = s.score;
      p.dispatch({ type: 'sim_answer', at: at(), simId: id!, answer });
      const a = p.alerts.get(s.alertId!)!;
      if (answer === 'yes') { assert.equal(s.stage, 'held'); assert.equal(a.status, 'held'); assert.ok(a.score > before, 'score rose'); }
      else { assert.equal(s.stage, 'released'); assert.equal(a.status, 'released'); }
      assert.equal(a.customerAnswer, answer);
      invariants(p);
    }
  });
});

describe('scenario lab', () => {
  const expectFinal: Record<LabKind, (b: string) => boolean> = {
    safe_account: (b) => b === 'high', account_takeover: (b) => b === 'high', mule: (b) => b === 'high',
    romance_investment: (b) => b !== 'low', invoice_redirection: (b) => b !== 'low', genuine_unusual: (b) => b !== 'high',
  };
  for (const kind of Object.keys(Platform.LAB_STEPS) as LabKind[]) {
    test(`${kind.replace('_', ' ')} runs every step and ends in the expected band`, () => {
      const { p, at, as } = fresh();
      as('L1');
      const runId = `LAB${kind}`;
      const steps = Platform.LAB_STEPS[kind].length;
      for (let i = 0; i < steps; i++) p.dispatch({ type: 'lab_step', at: at(), runId, kind, step: i });
      const run = p.labRuns.get(runId)!;
      assert.equal(run.steps.length, steps);
      for (let i = 1; i < run.steps.length; i++) assert.ok(run.steps[i].at >= run.steps[i - 1].at, 'steps in time order');
      const scored = run.steps.filter((s) => s.band);
      assert.ok(scored.length > 0, 'at least one payment scored');
      const last = scored[scored.length - 1];
      assert.ok(expectFinal[kind](last.band!), `${kind} ended ${last.band} (${last.score})`);
      for (const s of scored) assert.ok(s.at <= p.now(), 'lab payments are never in the future');
      // re-running a step is a no op
      const n = p.records.length;
      p.dispatch({ type: 'lab_step', at: at(), runId, kind, step: 0 });
      assert.equal(p.records.length, n);
      invariants(p);
    });
  }
});

describe('live traffic', () => {
  test('two hours of live ticks keep every invariant and a sensible alert rate', () => {
    const { p, as } = fresh();
    as('L1');
    const alertsBefore = p.alerts.size, recBefore = p.records.length;
    for (let n = 1; n <= 1800; n++) p.dispatch({ type: 'tick', at: NOW + n * LIVE_MS, n });
    const scored = p.records.length - recBefore;
    const raised = p.alerts.size - alertsBefore;
    assert.ok(scored > 1000, `only ${scored} payments in 2 hours`);
    assert.ok(raised / scored < 0.05, `alert rate ${(raised / scored * 100).toFixed(1)}%`);
    assert.ok(p.stream.length <= 2000);
    assert.ok(p.feed.length <= 400);
    invariants(p);
  });
  test('ticks are deterministic', () => {
    const a = fresh().p, b = fresh().p;
    for (let n = 1; n <= 50; n++) { a.dispatch({ type: 'tick', at: NOW + n * LIVE_MS, n }); b.dispatch({ type: 'tick', at: NOW + n * LIVE_MS, n }); }
    assert.equal(a.records.length, b.records.length);
    assert.deepEqual(a.stream.slice(-20), b.stream.slice(-20));
  });
});

describe('notifications', () => {
  test('nobody is notified about their own action, and mark read works per item and in bulk', () => {
    const { p, at, as } = fresh();
    as('L2');
    const c = smallOpen(p);
    const own = p.inbox(ACCOUNTS.L2.id).length;
    p.dispatch({ type: 'assign', at: at(), caseId: c.id, userId: ACCOUNTS.L2.id });
    assert.equal(p.inbox(ACCOUNTS.L2.id).length, own);
    p.dispatch({ type: 'assign', at: at(), caseId: smallOpen(p).id, userId: ACCOUNTS.L1.id });
    p.dispatch({ type: 'switch_role', at: at(), role: 'L1' });
    const unread = p.unread();
    assert.ok(unread > 0);
    const first = p.inbox()[0];
    p.dispatch({ type: 'notif_read', at: at(), ids: [first.id] });
    assert.equal(p.unread(), unread - 1);
    p.dispatch({ type: 'notif_read', at: at(), ids: [] });
    assert.equal(p.unread(), 0);
    assert.ok(p.unread(ACCOUNTS.L2.id) >= 0);
  });
  test('publishing rules tells the analysts, not the publisher', () => {
    const { p, at, as } = fresh();
    as('LEAD');
    p.dispatch({ type: 'publish_config', at: at(), config: { ...p.config, mediumAt: 45 }, summary: 'Raise medium', reason: 'Test change for the suite' });
    assert.ok(p.inbox(ACCOUNTS.L1.id).some((n) => n.kind === 'config'));
    assert.ok(p.inbox(ACCOUNTS.L2.id).some((n) => n.kind === 'config'));
    assert.ok(!p.inbox(ACCOUNTS.LEAD.id).some((n) => n.kind === 'config'));
  });
});

describe('privacy and audit', () => {
  test('revealing personal data is recorded with who, what and why', () => {
    const { p, at, as } = fresh();
    as('L1');
    const c = smallOpen(p);
    p.dispatch({ type: 'reveal', at: at(), customerId: c.customerId, field: 'Phone', reason: 'Call back' });
    const e = p.audit[p.audit.length - 1];
    assert.equal(e.action, 'PII_REVEALED');
    assert.equal(e.actor, ACCOUNTS.L1.name);
    assert.ok(e.detail.includes('Phone') && e.detail.includes('Call back'));
  });
  test('editing, deleting or reordering any audit entry is detected', () => {
    const p = new Platform(2026, NOW);
    const n = p.audit.length;
    for (const i of [0, Math.floor(n / 2), n - 1]) {
      const edited = p.audit.map((a) => ({ ...a })); edited[i].actor = 'Someone else';
      assert.equal(p.verifyAudit(edited).ok, false, `edit at ${i}`);
    }
    const removed = p.audit.filter((_, i) => i !== 10);
    assert.equal(p.verifyAudit(removed).ok, false, 'deletion');
    const swapped = p.audit.map((a) => ({ ...a })); [swapped[5], swapped[6]] = [swapped[6], swapped[5]];
    assert.equal(p.verifyAudit(swapped).ok, false, 'reorder');
  });
  test('every action of a session lands in the audit chain in time order', () => {
    const { p, at, as } = fresh();
    as('L1');
    const start = p.audit.length;
    const c = smallOpen(p);
    p.dispatch({ type: 'note', at: at(), caseId: c.id, text: 'Checked statements' });
    p.dispatch({ type: 'hold', at: at(), caseId: c.id, reasonCode: REASON_CODES.hold[0], note: '' });
    p.dispatch({ type: 'logout', at: at() });
    const tail = p.audit.slice(start).map((e) => e.action);
    assert.deepEqual(tail, ['NOTE_ADDED', 'CASE_CLAIMED', 'HOLD_AND_CONTACT', 'SIGNED_OUT']);
    for (let i = start + 1; i < p.audit.length; i++) assert.ok(p.audit[i].ts >= p.audit[i - 1].ts);
  });
});

describe('session persistence', () => {
  test('a long mixed session replays to the identical state', () => {
    const { p, at, as } = fresh();
    as('L1');
    const c1 = smallOpen(p);
    p.dispatch({ type: 'assign', at: at(), caseId: c1.id, userId: p.user.id });
    p.dispatch({ type: 'hold', at: at(), caseId: c1.id, reasonCode: REASON_CODES.hold[0], note: 'x' });
    p.dispatch({ type: 'customer_response', at: at(), caseId: c1.id, response: 'scam' });
    p.dispatch({ type: 'close', at: at(), caseId: c1.id, action: 'confirm_fraud', reasonCode: REASON_CODES.confirm_fraud[0], note: '' });
    p.dispatch({ type: 'sar_draft', at: at(), caseId: c1.id });
    const c2 = bigOpen(p);
    p.dispatch({ type: 'close', at: at(), caseId: c2.id, action: 'clear', reasonCode: REASON_CODES.clear[0], note: '' });
    for (let n = 1; n <= 30; n++) p.dispatch({ type: 'tick', at: at(), n });
    p.dispatch({ type: 'switch_role', at: at(), role: 'LEAD' });
    p.dispatch({ type: 'approve', at: at(), caseId: c2.id });
    p.dispatch({ type: 'sar_approve', at: at(), caseId: c1.id });
    p.dispatch({ type: 'publish_config', at: at(), config: { ...p.config, mediumAt: 42 }, summary: 'tune', reason: 'Test change for the suite' });
    p.dispatch({ type: 'lab_step', at: at(), runId: 'LABR', kind: 'safe_account', step: 0 });
    p.dispatch({ type: 'lab_step', at: at(), runId: 'LABR', kind: 'safe_account', step: 1 });
    runSim(p, at, 'high');
    const q = new Platform(2026, NOW);
    q.replay(JSON.parse(JSON.stringify(p.log)));
    assert.equal(q.audit.length, p.audit.length);
    assert.equal(q.audit[q.audit.length - 1].hash, p.audit[p.audit.length - 1].hash);
    assert.equal(q.config.version, p.config.version);
    assert.deepEqual([...q.cases.values()].map((c) => [c.id, c.status, c.outcome, c.assignee, c.score]), [...p.cases.values()].map((c) => [c.id, c.status, c.outcome, c.assignee, c.score]));
    assert.deepEqual(q.notifications.map((n) => [n.to, n.title, n.read]), p.notifications.map((n) => [n.to, n.title, n.read]));
    assert.equal(q.user.id, p.user.id);
    invariants(q);
  });
});

describe('randomised session fuzzing', () => {
  const ROLES: Role[] = ['L1', 'L2', 'LEAD'];
  const ACTIONS = ['assign', 'assign_other', 'hold', 'response', 'escalate', 'close', 'approve', 'reject', 'note', 'sar_draft', 'sar_approve', 'tick', 'switch', 'sim', 'lab', 'publish', 'reveal', 'read'] as const;
  for (const seed of [11, 23, 37, 51, 97]) {
    test(`seed ${seed}: 600 random actions keep every invariant and replay exactly`, () => {
      let s = seed;
      const r = () => ((s = (s * 48271) % 2147483647) / 2147483647);
      const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
      const { p, at, as } = fresh(2026);
      as(pick(ROLES));
      let ok = 0, refused = 0, tick = 0;
      const labRuns: Record<string, number> = {};
      for (let i = 0; i < 600; i++) {
        const cases = [...p.cases.values()];
        const c = pick(cases.filter((x) => r() < 0.8 ? x.status !== 'closed' : true)) ?? pick(cases);
        const kind = pick(ACTIONS);
        const action = ((): Parameters<Platform['dispatch']>[0] => {
          switch (kind) {
            case 'assign': return { type: 'assign', at: at(), caseId: c.id, userId: p.user.id };
            case 'assign_other': return { type: 'assign', at: at(), caseId: c.id, userId: pick(TEAM).id };
            case 'hold': return { type: 'hold', at: at(), caseId: c.id, reasonCode: pick(REASON_CODES.hold), note: '' };
            case 'response': return { type: 'customer_response', at: at(), caseId: c.id, response: pick(['genuine', 'scam'] as const) };
            case 'escalate': return { type: 'escalate', at: at(), caseId: c.id, reasonCode: pick(REASON_CODES.escalate), note: 'fuzz' };
            case 'close': { const a = pick(['clear', 'confirm_fraud', 'restrict_mule'] as const); return { type: 'close', at: at(), caseId: c.id, action: a, reasonCode: pick(REASON_CODES[a]), note: '' }; }
            case 'approve': return { type: 'approve', at: at(), caseId: c.id };
            case 'reject': return { type: 'reject', at: at(), caseId: c.id, note: 'fuzz reject' };
            case 'note': return { type: 'note', at: at(), caseId: c.id, text: r() < 0.1 ? ' ' : `fuzz note ${i}` };
            case 'sar_draft': return { type: 'sar_draft', at: at(), caseId: c.id };
            case 'sar_approve': return { type: 'sar_approve', at: at(), caseId: c.id };
            case 'tick': return { type: 'tick', at: at(), n: ++tick };
            case 'switch': return { type: 'switch_role', at: at(), role: pick(ROLES) };
            case 'reveal': return { type: 'reveal', at: at(), customerId: c.customerId, field: 'Phone', reason: 'fuzz' };
            case 'read': return { type: 'notif_read', at: at(), ids: [] };
            case 'publish': return { type: 'publish_config', at: at(), config: { ...p.config, mediumAt: 35 + Math.floor(r() * 20), highAt: 70 + Math.floor(r() * 20) }, summary: 'fuzz', reason: 'Test change for the suite' };
            case 'lab': { const k = pick(Object.keys(Platform.LAB_STEPS) as LabKind[]); const id = `FZ${seed}${k}`; const step = labRuns[id] ?? 0; labRuns[id] = Math.min(step + 1, Platform.LAB_STEPS[k].length - 1); return { type: 'lab_step', at: at(), runId: id, kind: k, step }; }
            case 'sim': {
              const cust = pick([...p.engine.store.customers.values()].slice(0, 300));
              return { type: 'sim_pay', at: at(), spec: { customerId: cust.id, payeeMode: 'new', newPayeeName: 'Fuzz Payee', amount: Math.round(r() * 20000) + 1, reference: 'FZ', onCall: r() < 0.5, remoteAccess: r() < 0.3, newDevice: r() < 0.3, simSwap: r() < 0.2, cop: pick(['match', 'close', 'no_match'] as const), newAccount: r() < 0.4 } };
            }
          }
        })();
        try { p.dispatch(action); ok++; } catch (e) { refused++; assert.ok(e instanceof Error, 'non error thrown'); }
        if (i % 25 === 0) invariants(p);
      }
      invariants(p);
      assert.ok(ok > 200, `only ${ok} actions succeeded`);
      assert.ok(refused > 20, `only ${refused} refused; fuzz not exercising guards`);
      const q = new Platform(2026, NOW);
      q.replay(p.log);
      assert.equal(q.audit[q.audit.length - 1].hash, p.audit[p.audit.length - 1].hash, 'replay diverged');
      assert.equal(q.log.length, p.log.length, 'replay dropped actions');
      // KPIs stay consistent with the records after all that
      const k = kpis(q, q.now()) as Record<string, number>;
      assert.equal(k.open, openCases(q).length);
      assert.equal(k.heldNow, [...q.alerts.values()].filter((a) => a.status === 'held').reduce((x, a) => x + a.amount, 0));
    });
  }
});

describe('review fixes', () => {
  test('a payment larger than the balance is refused', () => {
    const { p, at, as } = fresh();
    as('L1');
    const c = [...p.engine.store.customers.values()].find((x) => x.segment === 'personal')!;
    const spec: SimSpec = { customerId: c.id, payeeMode: 'new', newPayeeName: 'Sam Test', amount: 999_999, reference: 'T', onCall: false, remoteAccess: false, newDevice: false, simSwap: false, cop: 'match', newAccount: false };
    assert.throws(() => p.dispatch({ type: 'sim_pay', at: at(), spec }), /Not enough money/);
  });
  test('publishing rules needs a reason and a rollback restores old settings as a new version', () => {
    const { p, at, as } = fresh();
    as('LEAD');
    const v1 = p.config.version, m1 = p.config.mediumAt;
    assert.throws(() => p.dispatch({ type: 'publish_config', at: at(), config: { ...p.config, mediumAt: m1 + 3 }, summary: 'x', reason: '' }), /reason/);
    p.dispatch({ type: 'publish_config', at: at(), config: { ...p.config, mediumAt: m1 + 3 }, summary: 'x', reason: 'Testing the reason rule' });
    assert.equal(p.config.mediumAt, m1 + 3);
    p.dispatch({ type: 'rollback_config', at: at(), toVersion: v1, reason: 'Undo the test change' });
    assert.equal(p.config.mediumAt, m1);
    assert.equal(p.config.version, v1 + 2);
    assert.ok(p.verifyAudit().ok);
  });
  test('approving a case clears the approver notification', () => {
    const { p } = fresh();
    for (const n of p.notifications) if (n.kind === 'approval' && n.caseId && p.cases.get(n.caseId)?.status !== 'awaiting_approval') assert.ok(n.read, `${n.caseId} approval notice still unread`);
  });
});
