import { Globe } from './Globe';
import { useId } from 'react';

/** The KovaRisk mark: an emerald shield carrying a K whose lower leg is a tick. */
export function KovaMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" aria-hidden="true" style={glow ? { filter: 'drop-shadow(0 0 14px rgba(16,185,129,.55))' } : undefined}>
      <defs>
        <linearGradient id={`g${id}`} x1="20" y1="10" x2="108" y2="118" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#6EE7B7" /><stop offset=".55" stopColor="#10B981" /><stop offset="1" stopColor="#047857" /></linearGradient>
        <linearGradient id={`h${id}`} x1="64" y1="12" x2="64" y2="70" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#fff" stopOpacity=".35" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      <path d="M64 10 106 25v35c0 29-18 48-42 58C40 108 22 89 22 60V25z" fill={`url(#g${id})`} />
      <path d="M64 10 106 25v35c0 6-1 11-2 16C88 62 66 56 22 56V25z" fill={`url(#h${id})`} />
      <path d="M64 18 99 30.5v29.5c0 24-14.6 40-35 49" fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth="2" />
      <g fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeWidth="10">
        <path d="M47 38v50" /><path d="M83 38 55 63" /><path d="M60 66l11 14 20-27" />
      </g>
    </svg>
  );
}

/** Wordmark: Kova in the text colour, Risk in the emerald gradient. */
export function KovaWordmark({ height = 18 }: { height?: number }) {
  const id = useId().replace(/:/g, '');
  const w = (height * 150) / 28;
  return (
    <svg width={w} height={height} viewBox="0 0 150 28" role="img" aria-label="KovaRisk">
      <defs><linearGradient id={`w${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6EE7B7" /><stop offset=".55" stopColor="#10B981" /><stop offset="1" stopColor="#059669" /></linearGradient></defs>
      <text x="0" y="23" fontFamily="Inter, Arial, sans-serif" fontSize="27" fontWeight="800" letterSpacing="-0.9" fill="var(--text)">Kova<tspan fill={`url(#w${id})`}>Risk</tspan></text>
    </svg>
  );
}

export function Brand({ sub = true, size = 34 }: { sub?: boolean; size?: number }) {
  return (
    <div className="flex items-center gap-2.5">
      <KovaMark size={size} />
      <div className="leading-none">
        <KovaWordmark height={size * 0.56} />
        {sub && <div className="t3 mt-1.5 whitespace-nowrap text-[9px] font-medium tracking-[.16em]">FINANCIAL CRIME COMPLIANCE</div>}
      </div>
    </div>
  );
}

/** The globe turns in the middle of every page, behind the content, never clickable. */
export function Ambient() {
  return (
    <div className="ambient pointer-events-none fixed bottom-0 left-0 right-0 top-[29px] z-0 lg:left-[248px]" aria-hidden="true">
      <Globe className="ambient-globe" />
    </div>
  );
}
