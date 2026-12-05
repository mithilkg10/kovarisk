import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LuBell, LuLogOut, LuInbox, LuFolderOpen, LuArrowUpRight, LuUserCheck, LuSparkles } from 'react-icons/lu';
import { Ambient, Brand } from './ui/brand';
import { ACCOUNTS, userById, type NotifKind } from './platform';
import {
  LuLayoutDashboard, LuListChecks, LuNetwork, LuSmartphone, LuFlaskConical, LuSlidersHorizontal, LuScale, LuScrollText,
  LuFileText, LuFileSearch, LuInfo, LuSearch, LuSun, LuMoon, LuRotateCcw, LuMenu, LuX, LuChevronDown, LuKeyboard, LuArrowRight, LuCheck,
} from 'react-icons/lu';
import { ROLE_LABEL, type Role } from './platform';
import { act, navigate, resetSession, sessionEndsAt, setTheme, toast, useNow, usePath, usePlatform } from './store';
import { Avatar, cx, Link, Modal, ScoreChip } from './ui/kit';
import { kpis } from './selectors';

const NAV: { group: string; items: { to: string; label: string; icon: ReactNode; badge?: 'queue' | 'inbox' }[] }[] = [
  { group: 'Operate', items: [
    { to: '/desk', label: 'My desk', icon: <LuInbox />, badge: 'inbox' as const },
    { to: '/overview', label: 'Command centre', icon: <LuLayoutDashboard /> },
    { to: '/queue', label: 'Alert queue', icon: <LuListChecks />, badge: 'queue' },
    { to: '/network', label: 'Mule network', icon: <LuNetwork /> },
  ] },
  { group: 'Test', items: [
    { to: '/simulator', label: 'Customer app', icon: <LuSmartphone /> },
    { to: '/lab', label: 'Scenario lab', icon: <LuFlaskConical /> },
  ] },
  { group: 'Govern', items: [
    { to: '/rules', label: 'Rules studio', icon: <LuSlidersHorizontal /> },
    { to: '/fairness', label: 'Fairness and quality', icon: <LuScale /> },
    { to: '/registry', label: 'Case registry', icon: <LuFolderOpen /> },
    { to: '/audit', label: 'Audit log', icon: <LuScrollText /> },
    { to: '/reports', label: 'Reports and SARs', icon: <LuFileText /> },
    { to: '/policy', label: 'AML compliance', icon: <LuFileSearch /> },
    { to: '/about', label: 'How it works', icon: <LuInfo /> },
  ] },
];

export function Wordmark({ small }: { small?: boolean }) {
  return <Brand sub={!small} size={small ? 26 : 32} />;
}

function Sidebar({ onNav }: { onNav?: () => void }) {
  const p = usePlatform();
  const path = usePath();
  const openCount = [...p.cases.values()].filter((c) => c.status !== 'closed').length;
  return (
    <nav className="flex h-full flex-col gap-5 p-4" aria-label="Main">
      <div className="px-1.5 pt-1"><Link to="/overview"><Wordmark /></Link></div>
      <div className="panel-solid rounded-xl px-3 py-2.5 text-[12px]">
        <div className="flex items-center gap-2.5">
          <Avatar initials={p.user.initials} size={30} />
          <div className="min-w-0"><div className="truncate font-medium">{p.user.name}</div><div className="role-text text-[11px]">{ROLE_LABEL[p.user.role]}</div></div>
        </div>
        <div className="t3 mt-2 border-t pt-2 text-[11px] hairline">Larkfield Bank (fictional)</div>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto">
        {NAV.map((g) => (
          <div key={g.group}>
            <div className="label mb-1.5 px-2.5">{g.group}</div>
            <div className="space-y-0.5">
              {g.items.map((i) => (
                <span key={i.to} onClick={onNav}>
                  <Link to={i.to} className={cx('navlink', path.startsWith(i.to) && 'active')}>
                    <span className="text-[16px]">{i.icon}</span>{i.label}
                    {i.badge === 'queue' && openCount > 0 && <span className="chip chip-accent ml-auto h-[19px] px-1.5 text-[10.5px]">{openCount}</span>}
                    {i.badge === 'inbox' && p.unread() > 0 && <span className="chip chip-high ml-auto h-[19px] px-1.5 text-[10.5px]">{p.unread()}</span>}
                  </Link>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="t3 px-2 text-[11px] leading-4">Rule set v{p.config.version} · engine in browser<br />Synthetic data only</div>
    </nav>
  );
}

const PAGES: [string, string][] = [['Command centre', '/overview'], ['Alert queue', '/queue'], ['Mule network', '/network'], ['Customer app', '/simulator'], ['Scenario lab', '/lab'], ['Rules studio', '/rules'], ['Fairness and quality', '/fairness'], ['Audit log', '/audit'], ['Reports and SARs', '/reports'], ['AML compliance', '/policy'], ['How it works', '/about']];

function SearchBox() {
  const p = usePlatform();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) { e.preventDefault(); ref.current?.focus(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [] as { key: string; to: string; label: string; sub: string; score?: number; band?: 'low' | 'medium' | 'high' }[];
    const pages = PAGES.filter(([l]) => l.toLowerCase().includes(s)).map(([l, to]) => ({ key: to, to, label: l, sub: 'Page' }));
    const cases = [...p.cases.values()].filter((c) => {
      const cust = p.customer(c.customerId);
      const payees = c.alertIds.map((id) => p.alerts.get(id)!.payeeName.toLowerCase()).join(' ');
      return c.id.toLowerCase().includes(s) || cust.name.toLowerCase().includes(s) || cust.id.toLowerCase().includes(s) || payees.includes(s) || c.typology.replace('_', ' ').includes(s);
    }).sort((a, b) => Number(a.status === 'closed') - Number(b.status === 'closed') || b.createdAt - a.createdAt).slice(0, 7)
      .map((c) => { const cust = p.customer(c.customerId); return { key: c.id, to: `/cases/${c.id}`, label: `${c.id} · ${cust.segment === 'business' ? cust.name : cust.name.split(' ')[0] + ' ' + cust.name.split(' ')[1]?.[0] + '.'}`, sub: c.status === 'closed' ? 'Closed case' : 'Open case', score: c.score, band: c.band }; });
    // AML compliance checks are searchable by business customer; the demo customer is findable before its first check.
    const aml = p.policyChecks.filter((x) => x.customer.toLowerCase().includes(s) || x.id.toLowerCase().includes(s)).slice(-3).reverse()
      .map((x) => ({ key: x.id, to: `/policy?check=${x.id}`, label: `${x.customer} · ${x.id}`, sub: `AML check, score ${x.output.score.score}` }));
    const demo = !aml.length && 'ashby bullion ltd'.includes(s) && s.length >= 3 ? [{ key: 'aml-demo', to: '/policy', label: 'Ashby Bullion Ltd', sub: 'AML compliance demo customer' }] : [];
    return [...aml, ...demo, ...pages, ...cases];
  }, [q, p.version]);
  useEffect(() => setSel(0), [q]);
  const go = (to: string) => { navigate(to); setQ(''); setOpen(false); ref.current?.blur(); };
  return (
    <div className="relative w-full max-w-[400px]">
      <LuSearch className="t3 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
      <input ref={ref} className="input pl-9 pr-10" placeholder="Search cases, customers, payees or pages" value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 200)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((x) => Math.min(results.length - 1, x + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSel((x) => Math.max(0, x - 1)); }
          if (e.key === 'Enter' && results[sel]) go(results[sel].to);
          if (e.key === 'Escape') { setQ(''); ref.current?.blur(); }
        }} aria-label="Search" />
      <span className="kbd absolute right-3 top-1/2 -translate-y-1/2">/</span>
      {open && q.trim() && (
        <div className="panel-solid absolute left-0 right-0 top-11 z-40 overflow-hidden rounded-xl py-1" style={{ boxShadow: 'var(--shadow)' }}>
          {results.length === 0 && <div className="t3 px-3 py-3 text-[13px]">No case, customer, payee or page matches "{q}"</div>}
          {results.map((r, i) => (
            <button key={r.key} className={cx('flex w-full items-center gap-3 px-3 py-2.5 text-left text-[13px]', i === sel && 'bg-[var(--panel-hover)]')} onMouseEnter={() => setSel(i)} onMouseDown={(e) => { e.preventDefault(); go(r.to); }}>
              <span className="flex-1 truncate">{r.label}</span>
              <span className="t3 text-[11.5px]">{r.sub}</span>
              {r.score !== undefined && <ScoreChip score={r.score} band={r.band!} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const NOTIF_ICON: Record<NotifKind, ReactNode> = {
  escalation: <LuArrowUpRight />, approval: <LuUserCheck />, decision: <LuCheck />, assignment: <LuInbox />, alert: <LuBell />, sar: <LuFileText />, config: <LuSlidersHorizontal />, returned: <LuRotateCcw />,
};

export function NotifRow({ n, onOpen }: { n: import('./platform').Notification; onOpen?: () => void }) {
  return (
    <button onClick={() => { act({ type: 'notif_read', ids: [n.id] }); if (n.caseId) navigate(`/cases/${n.caseId}`); onOpen?.(); }} className={cx('flex w-full items-start gap-3 rounded-lg px-2.5 py-2.5 text-left hover:bg-[var(--panel-hover)]', !n.read && 'notif-unread')}>
      <span className={cx('mt-0.5 grid h-7 w-7 flex-none place-items-center rounded-lg text-[13px]', n.kind === 'alert' || n.kind === 'returned' ? 'c-high' : 'c-accent')} style={{ background: 'var(--panel-hover)' }}>{NOTIF_ICON[n.kind]}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2"><span className="truncate text-[13px] font-medium">{n.title}</span>{!n.read && <span className="h-1.5 w-1.5 flex-none rounded-full" style={{ background: 'var(--accent)' }} />}</span>
        <span className="t2 block text-[12px] leading-[18px]">{n.body}</span>
        <span className="t3 block text-[11px]">{new Date(n.ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{n.from ? ` · from ${userById(n.from)?.name}` : ''}</span>
      </span>
    </button>
  );
}

function Bell() {
  const p = usePlatform();
  const [open, setOpen] = useState(false);
  const list = p.inbox().slice(0, 12);
  const unread = p.unread();
  const seen = useRef(unread);
  useEffect(() => {
    if (unread > seen.current) {
      const n = p.inbox()[0];
      if (n && !n.read) toast(`${n.title}. ${n.body}`, 'info');
    }
    seen.current = unread;
  }, [unread]);
  // Close on Escape, on a click outside, and when the page changes.
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(64);
  const path = usePath();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const click = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('keydown', key);
    window.addEventListener('mousedown', click);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('mousedown', click); };
  }, [open]);
  return (
    <div className="relative" ref={box}>
      <button className="btn btn-ghost relative h-9 w-9 px-0" aria-label={`Notifications, ${unread} unread`} aria-expanded={open} onClick={(e) => { setTop(Math.round(e.currentTarget.getBoundingClientRect().bottom + 8)); setOpen(!open); }}>
        <LuBell className={cx(unread > 0 && 'bell-ring')} />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-[17px] min-w-[17px] place-items-center rounded-full px-1 text-[10px] font-bold text-white" style={{ background: 'var(--high)' }}>{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="panel-solid fixed left-3 right-3 z-50 rounded-xl p-2 sm:absolute sm:left-auto sm:right-0 sm:top-11 sm:w-[380px]" style={{ boxShadow: 'var(--shadow)', top: window.innerWidth < 640 ? top : undefined }} onMouseLeave={() => setOpen(false)}>
          <div className="flex items-center justify-between px-2.5 pb-2 pt-1">
            <span className="text-[13.5px] font-semibold">Notifications for {p.user.name.split(' ')[0]}</span>
            {unread > 0 && <button className="c-accent text-[12px] hover:underline" onClick={() => act({ type: 'notif_read', ids: [] })}>Mark all read</button>}
          </div>
          <div className="max-h-[min(420px,calc(100vh-200px))] overflow-y-auto">
            {list.length === 0 && <p className="t3 px-3 py-6 text-center text-[13px]">Nothing yet. Escalations, approvals and new high risk cases show up here.</p>}
            {list.map((n) => <NotifRow key={n.id} n={n} onOpen={() => setOpen(false)} />)}
          </div>
          <button className="btn btn-sm mt-2 w-full" onClick={() => { navigate('/desk'); setOpen(false); }}>Open my desk</button>
        </div>
      )}
    </div>
  );
}

function RoleMenu() {
  const p = usePlatform();
  const [open, setOpen] = useState(false);
  const logout = () => { act({ type: 'logout' }); setOpen(false); navigate('/login'); };
  return (
    <div className="relative">
      <button className="btn h-9 gap-2 pl-1.5 pr-2.5" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}>
        <Avatar initials={p.user.initials} size={26} />
        <span className="hidden text-left leading-tight sm:block"><span className="block text-[12.5px]">{p.user.name}</span><span className="role-text block text-[10.5px]">{ROLE_LABEL[p.user.role]}</span></span>
        <LuChevronDown className="t3" />
      </button>
      {open && (
        <div className="panel-solid absolute right-0 top-11 z-50 w-[300px] rounded-xl p-2" style={{ boxShadow: 'var(--shadow)' }} onMouseLeave={() => setOpen(false)}>
          <div className="label px-2 pb-1.5 pt-1">Switch account</div>
          {(['L1', 'L2', 'LEAD'] as Role[]).map((r) => {
            const u = ACCOUNTS[r];
            const n = p.unread(u.id);
            return (
              <button key={r} data-role={r} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-[var(--panel-hover)]" onClick={() => { act({ type: 'switch_role', role: r }, `Signed in as ${u.name}`); setOpen(false); navigate('/desk'); }}>
                <Avatar initials={u.initials} size={28} />
                <span className="min-w-0 flex-1"><span className="block text-[13px] font-medium">{u.name}</span><span className="role-text block text-[11.5px]">{ROLE_LABEL[r]}</span></span>
                {n > 0 && <span className="chip chip-high h-[19px] px-1.5 text-[10.5px]">{n}</span>}
                {p.user.role === r && <LuCheck className="c-accent" />}
              </button>
            );
          })}
          <div className="my-1.5 border-t hairline" />
          <button className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-[13px] hover:bg-[var(--panel-hover)]" onClick={logout}><LuLogOut className="t3" /> Log out</button>
          <button className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-[13px] hover:bg-[var(--panel-hover)]" onClick={resetSession}><LuRotateCcw className="t3" /> Reset demo data</button>
        </div>
      )}
    </div>
  );
}

function LogoutButton() {
  return <button className="btn btn-ghost h-9 gap-1.5 px-2.5 text-[12.5px]" onClick={() => { act({ type: 'logout' }); navigate('/login'); }} aria-label="Log out"><LuLogOut /><span className="hidden xl:inline">Log out</span></button>;
}

function ThemeToggle() {
  const [t, setT] = useState(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  return (
    <button className="btn btn-ghost h-9 w-9 px-0" aria-label="Toggle theme" onClick={() => { const n = t === 'dark' ? 'light' : 'dark'; setTheme(n); setT(n); }}>
      {t === 'dark' ? <LuSun /> : <LuMoon />}
    </button>
  );
}

function LivePill() {
  const p = usePlatform();
  const now = useNow(5000);
  const k = kpis(p, now);
  return (
    <div className="hidden items-center gap-2 rounded-full border hairline px-3 py-1.5 text-[12px] md:flex" title="Payments are scored in your browser as they arrive">
      <span className="live-dot" />
      <span className="t2">Live</span>
      <span className="mono tnum">{k.paymentsScored24h.toLocaleString('en-GB')}</span>
      <span className="t3">scored in 24h</span>
    </div>
  );
}

const TOUR = [
  { to: '/desk', title: 'Your desk', text: 'Each account has its own desk, notifications and colour. Escalate a case and sign in as Dev to receive it.' },
  { to: '/overview', title: 'Command centre', text: 'Every number is computed by the engine from the live data in this tab.' },
  { to: '/queue', title: 'Work the queue', text: 'Open the top case. High risk payments are already held.' },
  { to: '/simulator', title: 'Be the customer', text: 'Send a payment while on a scam call and watch it get held.' },
  { to: '/rules', title: 'Tune the trade off', text: 'Move the threshold and see fraud caught against customers disturbed.' },
  { to: '/audit', title: 'Prove it', text: 'Every action is hash chained. Verify the chain, then try to tamper with it.' },
];

function Tour() {
  const path = usePath();
  const [hidden, setHidden] = useState(() => sessionStorage.getItem('kovarisk.tour') === 'off');
  const idx = TOUR.findIndex((t) => path.startsWith(t.to));
  if (hidden || idx < 0) return null;
  const step = TOUR[idx];
  const next = TOUR[idx + 1];
  return (
    <div className="no-print panel-solid fade-up fixed bottom-3 left-3 z-40 hidden w-[224px] rounded-2xl p-4 lg:block" style={{ boxShadow: 'var(--shadow)' }}>
      <div className="flex items-center justify-between">
        <span className="c-accent text-[11px] font-semibold uppercase tracking-[.12em]">Two minute tour · {idx + 1}/{TOUR.length}</span>
        <button className="t3" aria-label="Close tour" onClick={() => { sessionStorage.setItem('kovarisk.tour', 'off'); setHidden(true); }}><LuX /></button>
      </div>
      <div className="mt-2 text-[14px] font-semibold">{step.title}</div>
      <p className="t2 mt-1 text-[12.5px] leading-5">{step.text}</p>
      <div className="mt-3 flex gap-1">{TOUR.map((t, i) => <span key={t.to} className="h-1 flex-1 rounded-full" style={{ background: i <= idx ? 'var(--accent)' : 'var(--border-strong)' }} />)}</div>
      {next ? <button className="btn btn-primary btn-sm mt-3 w-full" onClick={() => navigate(next.to)}>Next: {next.title} <LuArrowRight /></button>
        : <button className="btn btn-sm mt-3 w-full" onClick={() => { sessionStorage.setItem('kovarisk.tour', 'off'); setHidden(true); }}>Finish tour</button>}
    </div>
  );
}

function Shortcuts() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === '?' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) setOpen((o) => !o); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  const rows: [string, string][] = [['/', 'Search cases'], ['J  K', 'Move down and up the queue'], ['Enter', 'Open selected case'], ['A', 'Assign selected case to me'], ['H', 'Hold and contact (in a case)'], ['?', 'Show this sheet']];
  return (
    <>
      <button className="btn btn-ghost hidden h-9 w-9 px-0 md:inline-flex" aria-label="Keyboard shortcuts" onClick={() => setOpen(true)}><LuKeyboard /></button>
      <Modal open={open} onClose={() => setOpen(false)} title="Keyboard shortcuts" width={420}>
        <div className="space-y-2.5">{rows.map(([k, v]) => <div key={k} className="flex items-center justify-between text-[13.5px]"><span className="t2">{v}</span><span className="kbd">{k}</span></div>)}</div>
      </Modal>
    </>
  );
}

function SessionClock() {
  const now = useNow(15000);
  const left = Math.max(0, Math.round((sessionEndsAt() - now) / 60000));
  return <span className="t3 hidden text-[11.5px] xl:inline">Demo session · {left} min left</span>;
}

export function Shell({ children }: { children: ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const p = usePlatform();
  useEffect(() => { document.documentElement.dataset.role = p.user.role; }, [p.user.role]);
  return (
    <div className="relative min-h-dvh">
      <div className="no-print border-b hairline px-4 py-1.5 text-center text-[11.5px]" style={{ background: 'color-mix(in srgb, var(--accent) 9%, transparent)' }}>
        <span className="t2">Research prototype on synthetic data. Larkfield Bank and every customer are fictional. Nothing you do leaves this browser tab.</span>
      </div>
      <aside className="no-print fixed bottom-0 left-0 top-[29px] z-20 hidden w-[248px] border-r hairline lg:block" style={{ background: 'color-mix(in srgb, var(--bg-2) 88%, transparent)', backdropFilter: 'blur(18px)' }}><Sidebar /></aside>
      {drawer && (
        <div className="fixed inset-0 z-50 bg-black/60 lg:hidden" onClick={() => setDrawer(false)}>
          <aside className="h-full w-[270px] border-r hairline" style={{ background: 'var(--bg-2)' }} onClick={(e) => e.stopPropagation()}><Sidebar onNav={() => setDrawer(false)} /></aside>
        </div>
      )}
      <div className="relative z-10 lg:pl-[248px]">
        <header className="no-print sticky top-0 z-30 flex h-[60px] items-center gap-3 border-b hairline px-4 backdrop-blur-xl sm:px-6" style={{ background: 'color-mix(in srgb, var(--bg) 82%, transparent)' }}>
          <button className="btn btn-ghost h-9 w-9 px-0 lg:hidden" aria-label="Open menu" onClick={() => setDrawer(true)}><LuMenu /></button>
          <div className="lg:hidden"><Wordmark small /></div>
          <div className="hidden flex-1 sm:block"><SearchBox /></div>
          <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-2">
            <SessionClock />
            <LivePill />
            <span className="hidden sm:contents"><Shortcuts /></span>
            <ThemeToggle />
            <Bell />
            <RoleMenu />
            <LogoutButton />
          </div>
        </header>
        <main className="print-page relative mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8"><Ambient /><div className="relative z-10">{children}<footer className="t3 mt-10 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-[11.5px] hairline"><span>© 2026 KovaRisk Global. All rights reserved.</span><span>Research prototype on synthetic data. Not legal advice.</span></footer></div></main>
      </div>
      <Tour />
    </div>
  );
}
