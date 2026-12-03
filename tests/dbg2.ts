import { generateBank } from '../src/engine/generator';
import { FeatureStore } from '../src/engine/features';
import { score, defaultConfig } from '../src/engine/scoring';
const g = generateBank(2026, Date.UTC(2026, 11, 1, 17, 0));
const fs = new FeatureStore(g.snapshot);
const cnt: Record<string, number> = {};
for (const s of g.scenarios.filter(s=>s.kind==='genuine_unusual')) for (const id of s.txIds) { const t = fs.txById.get(id)!; const f = fs.compute(t,new Set()); const r = score(f, defaultConfig());
 if (r.score>=40) { console.log(s.title.padEnd(16), r.score, r.fired.map(x=>x.id).join(','), '|', r.trust.map(x=>x.id).join(','), 'typ', f.typicalAmount, 'devAgeD', Math.round(f.deviceAgeHours/24)); } }
