import { useState, type ReactNode } from 'react';

const lin = (d0: number, d1: number, r0: number, r1: number) => (v: number) => (d1 === d0 ? r0 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0));
const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
};

export interface Series { key: string; label: string; color: string }

/** Stacked bar chart with hover readout. */
export function StackedBars({ data, series, height = 220, xLabel }: { data: { label: string; values: Record<string, number> }[]; series: Series[]; height?: number; xLabel?: (i: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = height, L = 34, R = 8, T = 10, B = 24;
  const totals = data.map((d) => series.reduce((a, s) => a + (d.values[s.key] ?? 0), 0));
  const max = niceMax(Math.max(1, ...totals));
  const y = lin(0, max, H - B, T);
  const bw = (W - L - R) / Math.max(1, data.length);
  const ticks = [0, max / 2, max];
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Stacked bar chart">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="10.5" fill="var(--text-3)" className="mono">{Math.round(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          let acc = 0;
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={L + i * bw} y={T} width={bw} height={H - B - T} fill={hover === i ? 'var(--panel-hover)' : 'transparent'} />
              {series.map((s) => {
                const v = d.values[s.key] ?? 0;
                if (!v) return null;
                const y0 = y(acc), y1 = y(acc + v);
                acc += v;
                return <rect key={s.key} x={L + i * bw + bw * 0.18} y={y1} width={bw * 0.64} height={Math.max(1, y0 - y1)} rx="2" fill={s.color} opacity={hover === null || hover === i ? 0.9 : 0.45} />;
              })}
              {(xLabel ? xLabel(i) : i % Math.ceil(data.length / 8) === 0 ? d.label : '') && <text x={L + i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize="10.5" fill="var(--text-3)">{xLabel ? xLabel(i) : d.label}</text>}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="panel-solid pointer-events-none absolute top-0 z-10 rounded-lg px-3 py-2 text-[12px]" style={{ left: `${Math.min(70, ((hover + 0.5) / data.length) * 100)}%`, boxShadow: 'var(--shadow)' }}>
          <div className="mb-1 font-semibold">{data[hover].label}</div>
          {series.map((s) => (data[hover].values[s.key] ? (
            <div key={s.key} className="flex items-center gap-2"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} /><span className="t2">{s.label}</span><span className="mono ml-auto pl-3">{data[hover].values[s.key]}</span></div>
          ) : null))}
          <div className="t3 mt-1 border-t pt-1 hairline">Total <span className="mono">{totals[hover]}</span></div>
        </div>
      )}
    </div>
  );
}

export function Legend({ series }: { series: Series[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
      {series.map((s) => (
        <span key={s.key} className="t2 flex items-center gap-1.5 text-[12px]"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.label}</span>
      ))}
    </div>
  );
}

/** Two axis trade off chart: fraud caught (left axis, %) against genuine customers disturbed (right axis, per 10k). */
export function TradeoffChart({ points, current, onPick }: { points: { t: number; recall: number; disturbedPer10k: number }[]; current: number; onPick?: (t: number) => void }) {
  const W = 720, H = 260, L = 44, R = 50, T = 14, B = 30;
  const x = lin(points[0]?.t ?? 0, points[points.length - 1]?.t ?? 100, L, W - R);
  const yl = lin(0, 1, H - B, T);
  const maxD = niceMax(Math.max(10, ...points.map((p) => p.disturbedPer10k)));
  const yr = lin(0, maxD, H - B, T);
  const path = (f: (p: (typeof points)[0]) => number) => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${f(p).toFixed(1)}`).join('');
  const cur = points.reduce((b, p) => (Math.abs(p.t - current) < Math.abs(b.t - current) ? p : b), points[0]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Fraud caught against customers disturbed by threshold">
      {[0, 0.25, 0.5, 0.75, 1].map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={yl(t)} y2={yl(t)} stroke="var(--grid)" />
          <text x={L - 8} y={yl(t) + 4} textAnchor="end" fontSize="10.5" fill="var(--accent-2)" className="mono">{Math.round(t * 100)}%</text>
          <text x={W - R + 8} y={yl(t) + 4} fontSize="10.5" fill="var(--med)" className="mono">{Math.round(maxD * t)}</text>
        </g>
      ))}
      {points.filter((_, i) => i % 2 === 1).map((p) => <text key={p.t} x={x(p.t)} y={H - 10} textAnchor="middle" fontSize="10.5" fill="var(--text-3)" className="mono">{p.t}</text>)}
      <text x={(L + W - R) / 2} y={H} textAnchor="middle" fontSize="10.5" fill="var(--text-3)">alert threshold (score)</text>
      <path d={path((p) => yl(p.recall))} fill="none" stroke="var(--accent-2)" strokeWidth="2.25" />
      <path d={path((p) => yr(p.disturbedPer10k))} fill="none" stroke="var(--med)" strokeWidth="2.25" strokeDasharray="5 4" />
      <line x1={x(cur.t)} x2={x(cur.t)} y1={T} y2={H - B} stroke="var(--text-2)" strokeDasharray="3 3" />
      <circle cx={x(cur.t)} cy={yl(cur.recall)} r="5" fill="var(--accent-2)" />
      <circle cx={x(cur.t)} cy={yr(cur.disturbedPer10k)} r="5" fill="var(--med)" />
      {onPick && points.map((p) => <rect key={p.t} x={x(p.t) - 12} y={T} width={24} height={H - B - T} fill="transparent" style={{ cursor: 'pointer' }} onClick={() => onPick(p.t)} />)}
    </svg>
  );
}

export function HBar({ value, max, color, label }: { value: number; max: number; color: string; label?: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 overflow-hidden rounded-full" style={{ background: 'var(--border)' }}>
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, (value / (max || 1)) * 100)}%`, background: color, transition: 'width .4s' }} />
      </div>
      {label && <span className="mono tnum w-16 text-right text-[12px]">{label}</span>}
    </div>
  );
}

export function Sparkline({ values, color = 'var(--accent-2)', height = 34 }: { values: number[]; color?: string; height?: number }) {
  const W = 120;
  const max = Math.max(1, ...values);
  const x = lin(0, Math.max(1, values.length - 1), 2, W - 2);
  const y = lin(0, max, height - 3, 3);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="w-full" preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d}L${W - 2},${height}L2,${height}Z`} fill={color} opacity="0.12" />
      <path d={d} fill="none" stroke={color} strokeWidth="1.75" />
    </svg>
  );
}

export function Donut({ parts, size = 120, center }: { parts: { value: number; color: string; label: string }[]; size?: number; center?: ReactNode }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth="12" />
        {parts.map((p) => {
          const len = (p.value / total) * c;
          const el = <circle key={p.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth="12" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} transform={`rotate(-90 ${size / 2} ${size / 2})`} />;
          acc += len;
          return el;
        })}
      </svg>
      {center && <div className="absolute inset-0 grid place-items-center text-center">{center}</div>}
    </div>
  );
}
