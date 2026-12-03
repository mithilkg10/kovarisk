import { generateBank } from '../src/engine/generator';
import { FeatureStore } from '../src/engine/features';
import { score, defaultConfig } from '../src/engine/scoring';
const t0 = Date.now();
const now = Date.UTC(2026, 11, 1, 17, 0);
const g = generateBank(2026, now);
const t1 = Date.now();
const fs = new FeatureStore(g.snapshot);
const cfg = defaultConfig();
const evalStart = now - 30*86400000;
const rows:any[] = [];
for (const t of g.snapshot.transactions) {
  if (t.dir!=='out'||t.rail!=='FPS'||t.ts<evalStart) continue;
  const f = fs.compute(t, new Set());
  const r = score(f, cfg);
  rows.push({t, f, r, truth: g.truth.get(t.id)});
}
const t2 = Date.now();
console.log('gen ms', t1-t0, 'score ms', t2-t1, 'tx', g.snapshot.transactions.length, 'scored', rows.length);
const by: Record<string, number[]> = {};
for (const x of rows) { const k = x.truth?.scenario ?? 'none'; (by[k] ??= []).push(x.r.score); }
for (const [k, v] of Object.entries(by)) {
  v.sort((a,b)=>a-b);
  const hi = v.filter(s=>s>=75).length, med = v.filter(s=>s>=40&&s<75).length;
  console.log(k.padEnd(20), 'n', v.length, 'high', hi, 'med', med, 'low', v.length-hi-med, 'median', v[Math.floor(v.length/2)]);
}
// false positive drivers in background
const bg = rows.filter(x=>x.truth?.scenario==='background' && x.r.score>=40);
const cnt: Record<string,number> = {};
for (const x of bg) for (const c of x.r.fired) cnt[c.id]=(cnt[c.id]??0)+1;
console.log('bg flagged', bg.length, cnt);
const gu = rows.filter(x=>x.truth?.scenario==='genuine_unusual' && x.r.score>=40);
const c2: Record<string,number> = {};
for (const x of gu) for (const c of x.r.fired) c2[c.id]=(c2[c.id]??0)+1;
console.log('genuine unusual flagged', gu.length, c2);
const typ: Record<string,Record<string,number>> = {};
for (const x of rows) if (x.r.score>=40) { const k = x.truth?.scenario; (typ[k] ??= {}); typ[k][x.r.typology]=(typ[k][x.r.typology]??0)+1; }
console.log(typ);
