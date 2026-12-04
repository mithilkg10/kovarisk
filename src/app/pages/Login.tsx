import { useEffect } from 'react';
import { LuArrowRight, LuSmartphone, LuCheck, LuHand, LuShieldQuestion, LuBookOpen } from 'react-icons/lu';
import { ACCOUNTS, ROLE_LABEL, type Role } from '../platform';
import { act, navigate, usePlatform, useNow } from '../store';
import { kpis } from '../selectors';
import { Wordmark } from '../Shell';
import { Globe } from '../ui/Globe';
import { cx, gbp } from '../ui/kit';

const ROLE_LINE: Record<Role, string> = {
  L1: 'Works the queue and escalates hard cases',
  L2: 'Takes escalations and approves large decisions',
  LEAD: 'Owns the rules, fairness and SAR sign off',
};

/** The last few real payments scored by the engine, as they arrive. */
function LiveTicker() {
  const p = usePlatform();
  const now = useNow(1000);
  const last = p.stream.slice(-4).reverse();
  return (
    <div className="lg-glass w-[300px] rounded-2xl p-4">
      <div className="mb-3 flex items-center justify-between text-[11.5px]">
        <span className="flex items-center gap-2 font-medium"><span className="live-dot" /> Live engine</span>
        <span className="t3 mono">{p.stream.filter((s) => s.ts > now - 60_000).length} / min</span>
      </div>
      <div className="space-y-2">
        {last.map((s) => {
          const held = s.band === 'high', checked = s.band === 'medium';
          return (
            <div key={`${s.ts}${s.payee}${s.amount}`} className="lg-row flex items-center gap-3 text-[12.5px]">
              <span className={cx('grid h-6 w-6 flex-none place-items-center rounded-full text-[12px]', held ? 'lg-bad' : checked ? 'lg-mid' : 'lg-ok')}>{held ? <LuHand /> : checked ? <LuShieldQuestion /> : <LuCheck />}</span>
              <span className="min-w-0 flex-1 truncate">{s.payee}</span>
              <span className="mono tnum">{gbp(s.amount)}</span>
              <span className={cx('w-[52px] text-right text-[11px]', held ? 'c-high' : checked ? 'c-med' : 't3')}>{held ? 'Held' : checked ? 'Checked' : 'Sent'}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div className="mono text-[22px] font-semibold tracking-tight">{value}</div>
      <div className="t3 mt-0.5 text-[12px] leading-4">{label}</div>
    </div>
  );
}

export function LoginPage() {
  const p = usePlatform();
  const now = useNow(15000);
  useEffect(() => { delete document.documentElement.dataset.role; }, []);
  const k = kpis(p, now);
  const go = (role: Role, to = '/desk') => {
    act({ type: 'login', role });
    navigate(to);
  };
  return (
    <main className="lg-page relative min-h-dvh overflow-hidden">
      <div aria-hidden="true" className="lg-bg pointer-events-none absolute inset-0" />

      {/* Globe: right half on desktop, a soft backdrop on small screens */}
      <div aria-hidden="true" className="lg-globe pointer-events-none absolute">
        <Globe className="h-full w-full" />
      </div>

      <div className="relative z-10 mx-auto flex min-h-dvh max-w-[1240px] flex-col px-6 lg:px-10">
        <header className="flex h-20 items-center justify-between">
          <Wordmark />
          <nav className="flex items-center gap-1 text-[13px]">
            <button className="lg-link hidden sm:inline-flex" onClick={() => navigate('/about')}><LuBookOpen /> How it works</button>
            <button className="lg-link" onClick={() => go('L1', '/simulator')}><LuSmartphone /> Customer app</button>
          </nav>
        </header>

        <div className="lg-grid grid flex-1 items-center gap-10 pb-8 pt-2">
          <section>
            <div className="fade-up lg-pill inline-flex items-center gap-2 rounded-full px-3 py-1 text-[12px]">
              <span className="live-dot" /> Financial crime triage and AML compliance · research prototype
            </div>
            <h1 className="fade-up mt-5 font-semibold leading-[1.02] tracking-[-0.035em]" style={{ fontSize: 'clamp(38px, 4.4vw, 60px)', animationDelay: '60ms' }}>
              Stop the scam.<br /><span className="headline-grad">Prove the controls.</span>
            </h1>
            <p className="fade-up t2 mt-5 max-w-[470px] text-[16.5px] leading-7" style={{ animationDelay: '120ms' }}>
              Every payment is scored as it happens, and every business customer's AML policy is checked against the rules. Only the risky ones wait, and a person always makes the final call.
            </p>

            <div className="fade-up lg-panel mt-8 rounded-2xl p-2" style={{ animationDelay: '180ms' }}>
              <div className="flex items-center justify-between px-3 pb-2 pt-2">
                <span className="text-[13px] font-semibold">Sign in to the fraud desk</span>
                <span className="t3 hidden text-[11.5px] sm:inline">No password · demo accounts</span>
              </div>
              {(['L1', 'L2', 'LEAD'] as Role[]).map((r) => (
                <button key={r} data-role={r} onClick={() => go(r)} className="lg-seat group flex w-full items-center gap-3.5 rounded-xl px-3 py-3 text-left">
                  <span className="lg-avatar grid h-10 w-10 flex-none place-items-center rounded-full text-[13px] font-bold text-white">{ACCOUNTS[r].initials}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2"><span className="text-[14.5px] font-semibold">{ACCOUNTS[r].name}</span><span className="role-text text-[12px] font-medium">{ROLE_LABEL[r]}</span></span>
                    <span className="t3 block truncate text-[12.5px]">{ROLE_LINE[r]}</span>
                  </span>
                  <LuArrowRight className="t3 flex-none transition-transform group-hover:translate-x-1" />
                </button>
              ))}
            </div>

            <div className="fade-up mt-8 grid grid-cols-3 gap-4 sm:gap-6" style={{ animationDelay: '240ms' }}>
              <Stat value={`${Math.round(k.recall30 * 100)}%`} label="of fraud payments flagged, 30 days" />
              <Stat value={`${(k.fpr7 * 100).toFixed(2)}%`} label="of genuine payments interrupted, 7 days" />
              <Stat value={k.paymentsScored24h.toLocaleString('en-GB')} label="payments scored in 24 hours" />
            </div>
          </section>

          <section aria-hidden="true" className="relative hidden h-full min-h-[560px] lg:block">
            <div className="fade-up absolute bottom-[12%] left-[2%]" style={{ animationDelay: '320ms' }}><LiveTicker /></div>
          </section>
        </div>

        <footer className="t3 flex flex-wrap items-center justify-between gap-2 border-t py-5 text-[11.5px] hairline">
          <span>Synthetic data. Larkfield Bank and every customer are fictional. Nothing leaves this browser tab.</span>
          <span>© 2026 KovaRisk Global. All rights reserved.</span>
        </footer>
      </div>
    </main>
  );
}
