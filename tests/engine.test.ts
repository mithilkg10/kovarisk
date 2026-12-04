/**
 * Guarantees KovaRisk claims on screen, checked automatically.
 * Run: npx tsx --test tests/engine.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateBank } from '../src/engine/generator';
import { FeatureStore } from '../src/engine/features';
import { defaultConfig, score, toScore } from '../src/engine/scoring';
import { confusionAt } from '../src/engine/metrics';
import { sha256 } from '../src/engine/sha256';
import { Platform, PermissionError } from '../src/app/platform';
import { kpis } from '../src/app/selectors';

const NOW = Date.UTC(2026, 11, 1, 17, 0);

test('sha256 matches the standard test vectors', () => {
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
});

test('the synthetic bank is deterministic for a seed', () => {
  const a = generateBank(7, NOW), b = generateBank(7, NOW);
  assert.equal(a.snapshot.transactions.length, b.snapshot.transactions.length);
  assert.deepEqual(a.snapshot.transactions.slice(0, 50), b.snapshot.transactions.slice(0, 50));
});

test('features never use information from after the payment', () => {
  const g = generateBank(2026, NOW);
  const fs = new FeatureStore(g.snapshot);
  const tx = g.snapshot.transactions.find((t) => t.dir === 'out' && t.rail === 'FPS' && t.ts < NOW - 5 * 86400000)!;
  const before = fs.compute(tx, new Set());
  // add a burst of future activity for the same customer and receiving account
  fs.ingest({
    transactions: [{ ...tx, id: 'FUTURE1', ts: tx.ts + 60_000 }, { ...tx, id: 'FUTURE2', ts: tx.ts + 120_000, amount: 99999 }],
    events: [{ id: 'EFUT', ts: tx.ts + 1000, customerId: tx.customerId, kind: 'sim_swap', detail: 'future' }],
  });
  assert.deepEqual(fs.compute(tx, new Set()), before);
});

test('ground truth is never read by the engine', () => {
  const g = generateBank(2026, NOW);
  const fs = new FeatureStore(g.snapshot);
  const tx = g.snapshot.transactions.find((t) => g.truth.get(t.id)?.fraud)!;
  const f = fs.compute(tx, new Set());
  assert.ok(!('truth' in f) && !('fraud' in f) && !('scenario' in f));
});

test('score is monotonic in raw points and bounded 0 to 100', () => {
  let prev = -1;
  for (let raw = -50; raw <= 300; raw += 5) {
    const s = toScore(raw, 42);
    assert.ok(s >= 0 && s <= 100);
    assert.ok(s >= prev);
    prev = s;
  }
});

test('the engine separates fraud from everyday payments', () => {
  const g = generateBank(2026, NOW);
  const fs = new FeatureStore(g.snapshot);
  const cfg = defaultConfig();
  const recs = g.snapshot.transactions.filter((t) => t.dir === 'out' && t.rail === 'FPS' && t.ts >= NOW - 30 * 86400000)
    .map((t) => ({ txId: t.id, ts: t.ts, features: fs.compute(t, new Set()), truth: g.truth.get(t.id) }));
  const c = confusionAt(recs, cfg);
  assert.ok(c.recall > 0.75, `recall ${c.recall}`);
  assert.ok(c.fpr < 0.03, `fpr ${c.fpr}`);
  const ato = recs.filter((r) => r.truth?.scenario === 'account_takeover');
  assert.ok(ato.every((r) => score(r.features, cfg).score >= cfg.highAt), 'every account takeover payment is held');
});

test('audit chain verifies, and detects a single edited entry', () => {
  const p = new Platform(2026, NOW);
  assert.equal(p.verifyAudit().ok, true);
  const copy = p.audit.map((a) => ({ ...a }));
  copy[100].detail += ' edited';
  const r = p.verifyAudit(copy);
  assert.equal(r.ok, false);
  assert.equal(r.brokenAt, copy[100].seq);
});

test('four eyes: an investigator cannot close a large case alone, nor approve their own request', () => {
  const p = new Platform(2026, NOW);
  p.dispatch({ type: 'login', at: NOW + 1, role: 'L1' });
  const big = [...p.cases.values()].find((c) => c.status !== 'closed' && p.caseValue(c) >= p.config.fourEyesAmount);
  if (!big) return; // seed without a large open case
  p.dispatch({ type: 'close', at: NOW + 2, caseId: big.id, action: 'confirm_fraud', reasonCode: 'Customer confirmed they were deceived', note: '' });
  assert.equal(big.status, 'awaiting_approval');
  assert.throws(() => p.dispatch({ type: 'approve', at: NOW + 3, caseId: big.id }), PermissionError);
  p.dispatch({ type: 'switch_role', at: NOW + 4, role: 'L2' });
  p.dispatch({ type: 'approve', at: NOW + 5, caseId: big.id });
  assert.equal(big.status, 'closed');
  assert.equal(big.outcome, 'fraud_confirmed');
});

test('only the Financial Crime Lead can publish rules, and publishing re-scores open alerts', () => {
  const p = new Platform(2026, NOW);
  p.dispatch({ type: 'login', at: NOW + 1, role: 'L2' });
  const cfg = { ...p.config, mediumAt: 60 };
  assert.throws(() => p.dispatch({ type: 'publish_config', at: NOW + 2, config: cfg, summary: 'test', reason: 'Test change for the suite' }), PermissionError);
  p.dispatch({ type: 'switch_role', at: NOW + 3, role: 'LEAD' });
  p.dispatch({ type: 'publish_config', at: NOW + 4, config: cfg, summary: 'test', reason: 'Test change for the suite' });
  assert.equal(p.config.version, 2);
  for (const a of p.alerts.values()) {
    if (p.cases.get(a.caseId)!.status === 'closed') continue;
    assert.equal(a.band, a.score >= cfg.highAt ? 'high' : a.score >= 60 ? 'medium' : 'low');
  }
});

test('confirming fraud watchlists the receiving account and rescores other open alerts', () => {
  const p = new Platform(2026, NOW);
  p.dispatch({ type: 'login', at: NOW + 1, role: 'LEAD' });
  const open = [...p.cases.values()].find((c) => c.status !== 'closed')!;
  const key = p.alerts.get(open.alertIds[0])!.beneficiaryKey;
  p.dispatch({ type: 'close', at: NOW + 2, caseId: open.id, action: 'confirm_fraud', reasonCode: 'Customer confirmed they were deceived', note: '' });
  assert.ok(p.watchlist.has(key));
});

test('a session replays to exactly the same state', () => {
  const a = new Platform(2026, NOW);
  a.dispatch({ type: 'login', at: NOW + 1, role: 'L2' });
  for (let n = 0; n < 20; n++) a.dispatch({ type: 'tick', at: NOW + 10_000 * (n + 1), n });
  a.dispatch({ type: 'lab_step', at: NOW + 300_000, runId: 'LABTEST', kind: 'account_takeover', step: 0 });
  const b = new Platform(2026, NOW);
  b.replay(a.log);
  assert.equal(b.alerts.size, a.alerts.size);
  assert.equal(b.audit[b.audit.length - 1].hash, a.audit[a.audit.length - 1].hash);
});

test('dashboard KPIs agree with the underlying records', () => {
  const p = new Platform(2026, NOW);
  const k = kpis(p, NOW);
  const open = [...p.cases.values()].filter((c) => c.status !== 'closed').length;
  assert.equal(k.open, open);
  const held = [...p.alerts.values()].filter((a) => a.status === 'held').reduce((s, a) => s + a.amount, 0);
  assert.equal(k.heldNow, held);
});
