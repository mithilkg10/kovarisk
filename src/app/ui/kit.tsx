import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LuEye, LuEyeOff, LuX, LuCircleCheck, LuCircleX, LuBan, LuInfo } from 'react-icons/lu';
import { createPortal } from 'react-dom';
import type { Band } from '../../engine/scoring';
import { act, hrefFor, navigate, useNow, useToasts } from '../store';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export const gbp = (n: number, dp = 0) => '£' + n.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
export const pct = (n: number, dp = 1) => `${(n * 100).toFixed(dp)}%`;
export const fmtTime = (ts: number) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const fmtDate = (ts: number) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const fmtDateTime = (ts: number) => `${fmtDate(ts)}, ${fmtTime(ts)}`;
export function ago(ts: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
export const bandChip = (b: Band) => (b === 'high' ? 'chip-high' : b === 'medium' ? 'chip-med' : 'chip-low');
export const bandColor = (b: Band) => (b === 'high' ? 'var(--high)' : b === 'medium' ? 'var(--med)' : 'var(--low)');
export const bandLabel = (b: Band) => (b === 'high' ? 'High' : b === 'medium' ? 'Medium' : 'Low');

export function Link({ to, className, children, title }: { to: string; className?: string; children: ReactNode; title?: string }) {
  return (
    <a href={hrefFor(to)} title={title} className={className} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); navigate(to); }}>
      {children}
    </a>
  );
}

export function Card({ className, children, pad = true }: { className?: string; children: ReactNode; pad?: boolean }) {
  return <div className={cx('card', pad && 'p-5', className)}>{children}</div>;
}

export function SectionTitle({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {sub && <p className="t3 mt-0.5 text-[12.5px]">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function PageHeader({ eyebrow, title, sub, right }: { eyebrow?: string; title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="c-accent mb-1.5 text-[12px] font-semibold uppercase tracking-[.14em]">{eyebrow}</div>}
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight">{title}</h1>
        {sub && <p className="t2 mt-1.5 max-w-3xl text-[14px] leading-6">{sub}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export function ScoreChip({ score, band }: { score: number; band: Band }) {
  return (
    <span className={cx('chip mono tnum', bandChip(band))} title={`${bandLabel(band)} risk`}>
      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: bandColor(band) }} />
      {score}
    </span>
  );
}

export function RiskGauge({ score, band, size = 132, label = 'Risk score' }: { score: number; band: Band; size?: number; label?: string }) {
  const r = size / 2 - 10;
  const len = Math.PI * r;
  const off = len * (1 - score / 100);
  const color = bandColor(band);
  return (
    <svg width={size} height={size / 2 + 22} viewBox={`0 0 ${size} ${size / 2 + 22}`} role="img" aria-label={`${label} ${score} out of 100, ${bandLabel(band)}`}>
      <path d={`M10 ${size / 2} A ${r} ${r} 0 0 1 ${size - 10} ${size / 2}`} fill="none" stroke="var(--border-strong)" strokeWidth="9" strokeLinecap="round" />
      <path key={score} className="gauge-arc" style={{ ['--len' as string]: len }} d={`M10 ${size / 2} A ${r} ${r} 0 0 1 ${size - 10} ${size / 2}`} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={off} />
      <text x={size / 2} y={size / 2 - 2} textAnchor="middle" fontSize={size / 4.2} fontWeight="650" fill="var(--text)" className="mono">{score}</text>
      <text x={size / 2} y={size / 2 + 17} textAnchor="middle" fontSize="11" fontWeight="600" fill={color} letterSpacing="1.2">{bandLabel(band).toUpperCase()}</text>
    </svg>
  );
}

export function SlaTimer({ due, closed }: { due: number; closed?: boolean }) {
  const now = useNow(1000);
  if (closed) return <span className="t3 text-[12px]">Done</span>;
  const ms = due - now;
  const late = ms < 0;
  const m = Math.floor(Math.abs(ms) / 60000);
  const h = Math.floor(m / 60);
  const txt = h > 0 ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m ${String(Math.floor((Math.abs(ms) % 60000) / 1000)).padStart(2, '0')}s`;
  return (
    <span className={cx('mono tnum text-[12px] font-medium', late ? 'c-high' : ms < 30 * 60000 ? 'c-med' : 't2')}>
      {late ? `${txt} over` : txt}
    </span>
  );
}

export function Stat({ label, value, sub, tone, icon }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'low' | 'med' | 'high' | 'accent'; icon?: ReactNode }) {
  return (
    <div className="card card-hover p-4">
      <div className="flex items-center justify-between">
        <span className="t3 text-[12px] font-medium">{label}</span>
        {icon && <span className={cx('text-[15px]', tone ? `c-${tone}` : 't3')}>{icon}</span>}
      </div>
      <div className="mono tnum mt-2 text-[24px] font-semibold tracking-tight">{value}</div>
      {sub && <div className="t3 mt-1 text-[12px]">{sub}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; icon?: ReactNode; count?: number }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={cx('tab', value === t.id && 'on')} onClick={() => onChange(t.id)}>
          {t.icon}{t.label}{t.count !== undefined && <span className="chip h-[18px] px-1.5 text-[10.5px]">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={cx('switch', on && 'on')} onClick={() => onChange(!on)} />;
}

export function Modal({ open, onClose, title, children, width = 520 }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: number }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  // Rendered into <body>: a blurred ancestor would otherwise trap a fixed overlay inside its own box.
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="panel-solid fade-up w-full rounded-2xl p-6" style={{ maxWidth: width, boxShadow: 'var(--shadow)' }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[16px] font-semibold">{title}</h3>
          <button className="btn btn-ghost btn-sm" aria-label="Close" onClick={onClose}><LuX /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

const MASK_REASONS = ['Verifying identity on a call', 'Preparing a SAR', 'Customer requested a copy', 'Quality check'];

/** Personal data is masked by default. Revealing it needs a reason, writes an audit entry and hides again after 60 seconds. */
export function Masked({ value, masked, field, customerId }: { value: string; masked: string; field: string; customerId: string }) {
  const [shown, setShown] = useState(false);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState(MASK_REASONS[0]);
  const timer = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const reveal = () => {
    if (act({ type: 'reveal', customerId, field, reason }) === null) {
      setShown(true);
      setAsking(false);
      timer.current = window.setTimeout(() => setShown(false), 60_000);
    }
  };
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="mono text-[12.5px]">{shown ? value : masked}</span>
      <button className="t3 hover:t1" aria-label={shown ? `Hide ${field}` : `Reveal ${field}`} onClick={() => (shown ? setShown(false) : setAsking(true))}>
        {shown ? <LuEyeOff size={13} /> : <LuEye size={13} />}
      </button>
      <Modal open={asking} onClose={() => setAsking(false)} title={`Reveal ${field}`} width={420}>
        <p className="t2 mb-4 text-[13.5px] leading-6">Personal data is masked by default. Revealing it is logged in the audit trail with your reason and hides again after 60 seconds.</p>
        <label className="label">Reason</label>
        <select className="select mt-1.5" value={reason} onChange={(e) => setReason(e.target.value)}>
          {MASK_REASONS.map((r) => <option key={r}>{r}</option>)}
        </select>
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn" onClick={() => setAsking(false)}>Cancel</button>
          <button className="btn btn-primary" onClick={reveal}>Reveal and log</button>
        </div>
      </Modal>
    </span>
  );
}

export const displayName = (c: { name: string; segment: string }) => (c.segment === 'business' ? c.name : maskName(c.name));
export const maskName = (n: string) => n.split(' ').map((p, i) => (i === 0 ? p : p[0] + '•••')).join(' ');
export const maskEmail = (e: string) => e.replace(/^(.).*(@.*)$/, '$1••••$2');
export const maskPhone = (p: string) => p.replace(/\d(?=\d{3})/g, '•');
export const maskAcct = (n: string) => '••••' + n.slice(-4);
export const maskKey = (k: string) => (k ? '•• •• ' + k.slice(6, 8) + ' / ••••' + k.slice(-4) : 'unknown');

export function Toasts() {
  const list = useToasts();
  return (
    <div className="no-print pointer-events-none fixed bottom-5 right-5 z-[60] flex w-[360px] max-w-[calc(100vw-40px)] flex-col gap-2" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} data-toast={t.kind} className="panel-solid slide-in pointer-events-auto flex items-start gap-3 rounded-xl px-4 py-3 text-[13px]" style={{ boxShadow: 'var(--shadow)' }}>
          <span className={cx('mt-0.5', t.kind === 'ok' ? 'c-low' : t.kind === 'info' ? 'c-accent' : 'c-high')}>
            {t.kind === 'ok' ? <LuCircleCheck /> : t.kind === 'denied' ? <LuBan /> : t.kind === 'error' ? <LuCircleX /> : <LuInfo />}
          </span>
          <span className="leading-5">{t.kind === 'denied' && <b>Not permitted. </b>}{t.text}</span>
        </div>
      ))}
    </div>
  );
}

export function Empty({ icon, title, sub, action }: { icon: ReactNode; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="c-accent mb-3 grid h-12 w-12 place-items-center rounded-2xl text-[22px]" style={{ background: 'color-mix(in srgb, var(--accent) 12%, transparent)' }}>{icon}</div>
      <div className="font-semibold">{title}</div>
      {sub && <p className="t3 mt-1 max-w-sm text-[13px] leading-5">{sub}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Avatar({ initials, size = 26, tone = 'accent' }: { initials: string; size?: number; tone?: 'accent' | 'muted' }) {
  return (
    <span className="grid flex-none place-items-center rounded-full text-[10px] font-semibold" style={{ width: size, height: size, background: tone === 'accent' ? 'color-mix(in srgb, var(--accent) 22%, transparent)' : 'var(--panel-hover)', color: tone === 'accent' ? 'var(--accent-2)' : 'var(--text-2)', border: '1px solid var(--border)' }}>
      {initials}
    </span>
  );
}

export function downloadFile(name: string, content: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
