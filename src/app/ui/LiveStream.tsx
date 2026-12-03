import { useMemo } from 'react';
import type { Platform } from '../platform';
import { navigate, useNow } from '../store';
import { ago, bandColor, cx, gbp } from './kit';

const BUCKET = 15_000;
const BUCKETS = 60; // last 15 minutes

/** Every payment the engine scored in the last 15 minutes, in 20 second columns, coloured by band. */
export function LiveStream({ p }: { p: Platform }) {
  const now = useNow(1000);
  const end = Math.floor(now / BUCKET) * BUCKET + BUCKET;
  const start = end - BUCKETS * BUCKET;
  const { cols, max, counts, perMin, latest } = useMemo(() => {
    const cols = Array.from({ length: BUCKETS }, (_, i) => ({ t: start + i * BUCKET, low: 0, medium: 0, high: 0 }));
    const counts = { low: 0, medium: 0, high: 0 };
    let last2 = 0;
    for (const s of p.stream) {
      if (s.ts < start || s.ts >= end) continue;
      const i = Math.floor((s.ts - start) / BUCKET);
      cols[i][s.band]++;
      counts[s.band]++;
      if (s.ts >= now - 120_000) last2++;
    }
    const max = Math.max(4, ...cols.map((c) => c.low + c.medium + c.high)) * 1.15;
    const latest = [...p.stream].reverse().slice(0, 4);
    return { cols, max, counts, perMin: last2 / 2, latest };
  }, [p.version, start, now]);
  const total = counts.low + counts.medium + counts.high;
  return (
    <div className="card relative overflow-hidden p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5"><span className="ping absolute inset-0 rounded-full" style={{ background: 'var(--low)' }} /><span className="relative h-2.5 w-2.5 rounded-full" style={{ background: 'var(--low)' }} /></span>
            <h2 className="text-[15px] font-semibold tracking-tight">Live payment stream</h2>
          </div>
          <p className="t3 mt-1 text-[12.5px]">Every payment scored by the engine in the last 15 minutes</p>
        </div>
        <div className="flex items-end gap-6">
          <div className="text-right"><div className="mono tnum text-[26px] font-semibold leading-none">{perMin.toFixed(1)}</div><div className="t3 mt-1 text-[11px]">payments a minute</div></div>
          <div className="text-right"><div className="mono tnum text-[26px] font-semibold leading-none">{total}</div><div className="t3 mt-1 text-[11px]">in 15 minutes</div></div>
          <div className="text-right"><div className="mono tnum c-high text-[26px] font-semibold leading-none">{counts.medium + counts.high}</div><div className="t3 mt-1 text-[11px]">stopped or checked</div></div>
        </div>
      </div>
      <div className="relative mt-5 h-[150px]">
        <div className="sweep pointer-events-none absolute inset-0" />
        {[0.5, 1].map((f) => <div key={f} className="absolute left-0 right-0 border-t border-dashed hairline" style={{ bottom: `${f * 100}%` }} />)}
        <div className="absolute inset-0 flex items-end gap-[3px]">
          {cols.map((c, i) => {
            const tot = c.low + c.medium + c.high;
            const isNow = i === BUCKETS - 1;
            return (
              <div key={c.t} className={cx('relative flex h-full flex-1 flex-col justify-end', isNow && 'livebar-new')} title={`${new Date(c.t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}: ${tot} payments`}>
                {(['high', 'medium', 'low'] as const).map((b) => c[b] > 0 && (
                  <div key={b} className="livebar w-full first:rounded-t-[4px]" style={{ height: `${(c[b] / max) * 100}%`, background: bandColor(b), opacity: isNow ? 1 : 0.55 + (i / BUCKETS) * 0.4, boxShadow: isNow ? `0 0 16px ${bandColor(b)}` : undefined }} />
                ))}
                {tot === 0 && <div className="h-[2px] w-full rounded" style={{ background: 'var(--border)' }} />}
              </div>
            );
          })}
        </div>
      </div>
      <div className="t3 mono mt-2 flex justify-between text-[10.5px]"><span>15 min ago</span><span>10 min</span><span>5 min</span><span className="c-low">now</span></div>
      <div className="mt-4 grid gap-2 border-t pt-4 hairline sm:grid-cols-2 xl:grid-cols-4">
        {latest.map((s, i) => (
          <button key={`${s.ts}${s.payee}${i}`} onClick={() => { const c = [...p.cases.values()].find((x) => x.customerId === s.customerId && x.status !== 'closed'); if (c && s.band !== 'low') navigate(`/cases/${c.id}`); }} className={cx('flex items-center gap-3 rounded-xl border px-3 py-2 text-left hairline', i === 0 && 'slide-in')} style={{ background: 'var(--panel)' }}>
            <span className="mono grid h-8 w-10 flex-none place-items-center rounded-lg text-[12px] font-semibold" style={{ background: `color-mix(in srgb, ${bandColor(s.band)} 15%, transparent)`, color: bandColor(s.band) }}>{s.score}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px]">{gbp(s.amount)} to {s.payee}</span><span className="t3 block text-[11px]">{s.band === 'low' ? 'Sent' : s.band === 'medium' ? 'Scam check shown' : 'Held'} · {ago(s.ts, now)}</span></span>
          </button>
        ))}
      </div>
    </div>
  );
}
