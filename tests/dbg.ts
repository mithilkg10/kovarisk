import { generateBank } from '../src/engine/generator';
import { FeatureStore } from '../src/engine/features';
import { score, defaultConfig } from '../src/engine/scoring';
const now = Date.UTC(2026, 11, 1, 17, 0);
const g = generateBank(2026, now);
const fs = new FeatureStore(g.snapshot);
const sc = g.scenarios.filter(s=>s.kind==='romance_investment').slice(0,3);
for (const s of sc) { console.log(s.title);
 for (const id of s.txIds) { const t = fs.txById.get(id)!; const f = fs.compute(t,new Set()); const r = score(f, defaultConfig());
  console.log(' ', t.amount, r.score, r.fired.map(x=>x.id).join(','), r.trust.map(x=>x.id).join(','), 'typ',f.typicalAmount, 'prev', f.paymentsToBeneficiaryBefore, f.escalatingSeries, Math.round(f.payeeAgeMin/1440)); } }
