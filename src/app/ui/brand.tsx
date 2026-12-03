import { Globe } from './Globe';
import { useId } from 'react';

/** The KovaRisk mark: a shield carrying a K with a tick cut into its lower arm. */
export function KovaMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={glow ? { filter: 'drop-shadow(0 0 14px color-mix(in srgb, var(--accent) 55%, transparent))' } : undefined}>
      <defs>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--accent-2)" /><stop offset="1" stopColor="var(--accent)" /></linearGradient>
        <linearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".35" /><stop offset=".55" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      {/* shield body */}
      <path d="M32 6 54 13v15c0 15-10 26-22 31C20 54 10 43 10 28V13z" fill={`url(#s${id})`} />
      <path d="M32 6 54 13v15c0 15-10 26-22 31C20 54 10 43 10 28V13z" fill={`url(#h${id})`} />
      {/* K: stem, upper arm, and a lower arm that ends in a tick */}
      <path d="M24.5 19v25M41 19 26 32.5M30.5 29l7 9.5 6.5-8" fill="none" stroke="#fff" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Wordmark: Kova in the text colour, Risk in the accent. */
export function KovaWordmark({ height = 18 }: { height?: number }) {
  const w = (height * 150) / 28;
  return (
    <svg width={w} height={height} viewBox="0 0 150 28" role="img" aria-label="KovaRisk">
      <text x="0" y="23" fontFamily="Inter, Arial, sans-serif" fontSize="27" fontWeight="700" letterSpacing="-0.6" fill="var(--text)">Kova<tspan fill="var(--accent-2)">Risk</tspan></text>
    </svg>
  );
}

export function Brand({ sub = true, size = 30 }: { sub?: boolean; size?: number }) {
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
