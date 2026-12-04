import { useEffect, useMemo, useState } from 'react';
import {
  LuArrowLeft, LuBan, LuBot, LuCircleCheck, LuCopy, LuFileText, LuHand, LuArrowUpRight, LuPhoneCall, LuShieldCheck, LuSparkles,
  LuStickyNote, LuTriangleAlert, LuUserCheck, LuUsers, LuNetwork, LuListChecks, LuUser, LuGitBranch, LuClock, LuSmartphone,
} from 'react-icons/lu';
import { LuFolderOpen, LuDownload, LuShieldCheck as LuSealed, LuPrinter } from 'react-icons/lu';
import { RULE_BY_ID } from '../../engine/rules';
import { TYPOLOGY_LABEL } from '../../engine/types';
import { DAY } from '../../engine/rng';
import { OUTCOME_LABEL, reasonCodesFor, ROLE_LABEL, STATUS_LABEL, actionLabel, userById, type Alert, type Case, type CloseAction, type Platform } from '../platform';
import { caseAlerts, caseTimeline, type TimelineItem } from '../selectors';
import { act, navigate, useNow, usePlatform, toast } from '../store';
import { maskNameInText } from '../../engine/copilot';
import { downloadFile, ago, Avatar, bandChip, bandColor, Card, cx, Empty, fmtDateTime, fmtTime, gbp, Link, Masked, maskAcct, maskEmail, maskKey, maskName, maskPhone, Modal, RiskGauge, ScoreChip, SectionTitle, SlaTimer, Tabs } from '../ui/kit';
import { NotFound } from './NotFound';

type Tab = 'timeline' | 'reasons' | 'network' | 'customer' | 'similar' | 'file';

export function CasePage({ id }: { id: string }) {
  const p = usePlatform();
  const c = p.cases.get(id);
  const [tab, setTab] = useState<Tab>('reasons');
  if (!c) return <NotFound what={`Case ${id}`} />;
  const alerts = caseAlerts(p, c);
  const cust = p.customer(c.customerId);
  const value = p.caseValue(c);
  const held = alerts.filter((a) => a.status === 'held').reduce((s, a) => s + a.amount, 0);
  const owner = userById(c.assignee);
  return (
    <div>
      <div className="mb-4 flex items-center gap-2 text-[13px]">
        <Link to="/queue" className="t2 flex items-center gap-1.5 hover:underline"><LuArrowLeft /> Alert queue</Link>
        <span className="t3">/</span><span className="mono">{c.id}</span>
      </div>
      <Card className="mb-4">
        <div className="flex flex-wrap items-start gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="mono text-[24px] font-semibold tracking-tight">{c.id}</h1>
              <span className={cx('chip', c.status === 'closed' ? (c.outcome === 'genuine' ? 'chip-low' : 'chip-high') : c.status === 'awaiting_approval' ? 'chip-med' : 'chip-accent')}>{c.status === 'closed' ? OUTCOME_LABEL[c.outcome!] : STATUS_LABEL[c.status]}</span>
              <span className="chip">{TYPOLOGY_LABEL[c.typology]}</span>
              {p.restricted.get(c.customerId) === c.id && <span className="chip chip-high"><LuBan /> Account restricted</span>}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px]">
              <span className="flex items-center gap-1.5"><LuUser className="t3" /><Masked value={cust.name} masked={maskName(cust.name)} field="Customer name" customerId={cust.id} /></span>
              <span className="t2">{cust.segment === 'business' ? 'Business customer' : `${cust.ageBand}, ${cust.city}`}</span>
              <span className="t2">Customer since {new Date(cust.joinedAt).getFullYear()}</span>
              <span className="t2" title={fmtDateTime(c.createdAt)}>Raised {ago(c.createdAt)}</span>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Fact label="Case value" value={gbp(value)} sub={`${alerts.length} payment${alerts.length > 1 ? 's' : ''}`} />
              <Fact label="Held now" value={gbp(held)} sub={held ? 'Awaiting decision' : 'Nothing held'} tone={held ? 'med' : undefined} />
              <Fact label="SLA" value={<SlaTimer due={c.slaDueAt} closed={c.status === 'closed'} />} sub={c.band === 'high' ? '2 h target' : '8 h target'} />
              <div>
                <div className="t3 text-[11.5px]">Owner</div>
                {owner ? <div className="mt-1 flex items-center gap-2"><Avatar initials={owner.initials} size={24} tone={owner.id === p.user.id ? 'accent' : 'muted'} /><span className="text-[13px]">{owner.name}</span></div>
                  : c.status !== 'closed' ? <button className="btn btn-sm mt-1" onClick={() => act({ type: 'assign', caseId: c.id, userId: p.user.id }, `${c.id} assigned to you`)}><LuUserCheck /> Assign to me</button> : <span className="t3 text-[13px]">None</span>}
              </div>
            </div>
          </div>
          <div className="flex flex-col items-center">
            <RiskGauge score={c.score} band={c.band} size={150} />
            <span className="t3 mt-1 text-[11px]">Highest alert, rule set v{alerts[alerts.length - 1].configVersion}</span>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          <div className="card mb-4 p-1.5">
            <Tabs<Tab> value={tab} onChange={setTab} tabs={[
              { id: 'reasons', label: 'Reasons', icon: <LuListChecks /> },
              { id: 'timeline', label: 'Timeline', icon: <LuClock /> },
              { id: 'network', label: 'Network', icon: <LuNetwork /> },
              { id: 'customer', label: 'Customer', icon: <LuUser /> },
              { id: 'similar', label: 'Similar cases', icon: <LuGitBranch /> },
              { id: 'file', label: 'Case file', icon: <LuFolderOpen /> },
            ]} />
          </div>
          {tab === 'reasons' && <Reasons p={p} alerts={alerts} />}
          {tab === 'timeline' && <Timeline items={caseTimeline(p, c)} />}
          {tab === 'network' && <CaseNetwork p={p} c={c} alerts={alerts} />}
          {tab === 'customer' && <CustomerTab p={p} c={c} />}
          {tab === 'similar' && <Similar p={p} c={c} />}
          {tab === 'file' && <CaseFile p={p} c={c} />}
        </div>
        <div className="space-y-4">
          <DecisionPanel p={p} c={c} value={value} />
          <Copilot p={p} c={c} />
          <Notes p={p} c={c} />
        </div>
      </div>
    </div>
  );
}

function Fact({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: string; tone?: 'med' }) {
  return (
    <div>
      <div className="t3 text-[11.5px]">{label}</div>
      <div className={cx('mono tnum mt-1 text-[17px] font-semibold', tone === 'med' && 'c-med')}>{value}</div>
      {sub && <div className="t3 text-[11.5px]">{sub}</div>}
    </div>
  );
}

// ---------- Reasons ----------
function Reasons({ p, alerts }: { p: Platform; alerts: Alert[] }) {
  const [sel, setSel] = useState(alerts.length - 1);
  const a = alerts[Math.min(sel, alerts.length - 1)];
  const f = a.features;
  const raw = [...a.fired, ...a.trust].reduce((s, x) => s + x.weight, 0);
  const maxW = Math.max(...a.fired.map((x) => x.weight), 1);
  const evidence: [string, string, boolean][] = [
    ['Amount', `${gbp(f.amount)} (${f.amountRatio.toFixed(1)}x usual ${gbp(f.typicalAmount)})`, f.amountRatio > 3],
    ['Balance before', `${gbp(f.balanceBefore)}, payment takes ${Math.round(f.drainRatio * 100)}%`, f.drainRatio >= 0.7],
    ['Payee', `${f.payeeName}, ${f.paymentsToBeneficiaryBefore ? `paid ${f.paymentsToBeneficiaryBefore} times before` : 'never paid before'}`, f.paymentsToBeneficiaryBefore === 0],
    ['Confirmation of Payee', f.cop.replace('_', ' '), f.cop !== 'match'],
    ['Receiving account', `${maskKey(f.beneficiaryKey)}, opened ${Math.round(f.beneficiaryAgeDays)} days ago${f.watchlisted ? ', on watchlist' : ''}`, f.beneficiaryAgeDays < 30 || f.watchlisted],
    ['Device', `${p.engine.store.devices.get(f.deviceId)?.label ?? 'Unknown'}, first seen ${f.deviceAgeHours < 48 ? `${Math.round(f.deviceAgeHours)} h` : `${Math.round(f.deviceAgeHours / 24)} days`} ago`, f.deviceAgeHours < 24],
    ['Session', [f.onCall && 'on a call', f.remoteAccess && 'remote access active', `${f.confirmDwellSec}s on confirm`, f.sessionCity].filter(Boolean).join(', '), f.onCall || f.remoteAccess],
    ['Account security', [f.simSwap48h && 'SIM swap 48h', f.passwordReset24h && 'password reset 24h', f.limitIncrease24h && 'limit raised'].filter(Boolean).join(', ') || 'No recent changes', f.simSwap48h || f.passwordReset24h],
  ];
  return (
    <div className="space-y-4">
      {alerts.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {alerts.map((x, i) => (
            <button key={x.id} className={cx('btn btn-sm', i === sel && 'border-[var(--accent)]')} onClick={() => setSel(i)}>
              <ScoreChip score={x.score} band={x.band} /> {gbp(x.amount)} <span className="t3">{fmtTime(x.ts)}</span>
            </button>
          ))}
        </div>
      )}
      <Card>
        <SectionTitle title={`Why ${a.id} scored ${a.score}`} sub={`${gbp(a.amount)} to ${a.payeeName} at ${fmtDateTime(a.ts)} · payment ${a.status}${a.customerAnswer ? ` · in app scam check answered ${a.customerAnswer}` : ''}`} right={<span className={cx('chip', bandChip(a.band))}>{a.band}</span>} />
        <div className="space-y-2">
          {a.fired.map((x) => {
            const r = RULE_BY_ID.get(x.id)!;
            return (
              <div key={x.id} className="rounded-xl border hairline p-3" style={{ background: 'var(--panel)' }}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono chip h-[20px] px-1.5">{x.id}</span>
                  <span className="text-[13.5px] font-medium">{r.name}</span>
                  <span className="chip h-[20px]">{r.category}</span>
                  <span className="mono ml-auto text-[12.5px]"><span className="c-high">+{x.weight}</span> <span className="t3">pts · {x.points.toFixed(1)} of score</span></span>
                </div>
                <p className="t2 mt-1.5 text-[13px] leading-5">{x.reason}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--border)' }}><div className="h-full rounded-full" style={{ width: `${(x.weight / maxW) * 100}%`, background: bandColor(a.band) }} /></div>
              </div>
            );
          })}
          {a.trust.map((x) => (
            <div key={x.id} className="flex flex-wrap items-center gap-2 rounded-xl border hairline p-3" style={{ background: 'color-mix(in srgb, var(--low) 6%, transparent)' }}>
              <span className="mono chip chip-low h-[20px] px-1.5">{x.id}</span>
              <span className="text-[13px] font-medium">{RULE_BY_ID.get(x.id)!.name}</span>
              <span className="t2 text-[12.5px]">{x.reason}</span>
              <span className="mono c-low ml-auto text-[12.5px]">{x.weight} pts</span>
            </div>
          ))}
        </div>
        <div className="mono t2 mt-4 rounded-xl border hairline p-3 text-[12px] leading-6" style={{ background: 'var(--panel)' }}>
          raw = {[...a.fired, ...a.trust].map((x) => (x.weight > 0 ? `+${x.weight}` : `${x.weight}`)).join(' ')} = <b className="t1">{raw}</b><br />
          score = 100 × (1 − e<sup>−{raw}/{p.config.curve}</sup>) = <b className="t1">{a.score}</b> · bands: medium ≥ {p.config.mediumAt}, high ≥ {p.config.highAt}
        </div>
      </Card>
      <Card>
        <SectionTitle title="Evidence" sub="Point in time values the rules read. Nothing after the payment is used." />
        <div className="grid gap-x-6 sm:grid-cols-2">
          {evidence.map(([k, v, flag]) => (
            <div key={k} className="flex items-start justify-between gap-4 border-b py-2.5 text-[13px] hairline">
              <span className="t3 flex-none">{k}</span>
              <span className={cx('text-right', flag && 'c-high')}>{v}</span>
            </div>
          ))}
        </div>
        {(f.contactSafeAccount7d || f.contactInvestment30d) && (
          <div className="mt-3 rounded-xl border p-3 text-[13px] leading-5" style={{ borderColor: 'color-mix(in srgb, var(--high) 30%, transparent)', background: 'color-mix(in srgb, var(--high) 6%, transparent)' }}>
            <div className="c-high mb-1 flex items-center gap-1.5 text-[12px] font-semibold"><LuTriangleAlert /> Contact centre note</div>
            {f.contactSafeAccount7d ?? f.contactInvestment30d}
          </div>
        )}
      </Card>
    </div>
  );
}

// ---------- Timeline ----------
const TL_ICON: Record<TimelineItem['kind'], React.ReactNode> = {
  payment: <LuArrowUpRight />, in: <LuArrowLeft />, session: <LuSmartphone />, event: <LuShieldCheck />, contact: <LuPhoneCall />, alert: <LuTriangleAlert />, note: <LuStickyNote />,
};
function Timeline({ items }: { items: TimelineItem[] }) {
  const [filter, setFilter] = useState<'all' | TimelineItem['kind']>('all');
  const shown = items.filter((i) => filter === 'all' || i.kind === filter);
  const toneColor = (t?: TimelineItem['tone']) => (t === 'high' ? 'var(--high)' : t === 'med' ? 'var(--med)' : t === 'low' ? 'var(--low)' : t === 'accent' ? 'var(--accent-2)' : t === 'info' ? 'var(--info)' : 'var(--text-3)');
  return (
    <Card>
      <SectionTitle title="Unified timeline" sub="Payments, sessions, security events, contact centre and decisions, newest first" right={
        <select className="select h-8 w-[150px]" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Filter timeline">
          <option value="all">All sources</option><option value="payment">Payments</option><option value="in">Money in</option><option value="session">Sessions</option><option value="event">Security events</option><option value="contact">Contact centre</option><option value="alert">Alerts</option><option value="note">Notes and decisions</option>
        </select>} />
      <ol className="relative ml-3 border-l hairline">
        {shown.map((i, k) => (
          <li key={k} className="relative pb-4 pl-6">
            <span className="absolute -left-[13px] top-0 grid h-[25px] w-[25px] place-items-center rounded-full border text-[12px]" style={{ background: 'var(--panel-solid)', borderColor: 'var(--border-strong)', color: toneColor(i.tone) }}>{TL_ICON[i.kind]}</span>
            <div className="flex flex-wrap items-baseline gap-x-3">
              <span className="text-[13.5px] font-medium">{i.title}</span>
              <span className="mono t3 text-[11.5px]">{fmtDateTime(i.ts)}</span>
            </div>
            {i.detail && <p className="t2 mt-0.5 text-[12.5px] leading-5">{i.detail}</p>}
          </li>
        ))}
      </ol>
    </Card>
  );
}

// ---------- Network ----------
function CaseNetwork({ p, c, alerts }: { p: Platform; c: Case; alerts: Alert[] }) {
  const s = p.engine.store;
  const keys = [...new Set(alerts.map((a) => a.beneficiaryKey).filter(Boolean))];
  const linked = keys.map((k) => {
    const payers = new Map<string, number>();
    for (const t of s.fpsByBeneficiary.get(k) ?? []) payers.set(t.customerId, (payers.get(t.customerId) ?? 0) + t.amount);
    return { key: k, name: alerts.find((a) => a.beneficiaryKey === k)!.payeeName, payers, watch: p.watchlist.has(k), watchCase: p.watchReasons.get(k) };
  });
  const W = 720, rowH = 64;
  const H = Math.max(180, linked.reduce((n, l) => n + Math.max(1, l.payers.size) * rowH, 0) + 20);
  let y = 20;
  return (
    <Card>
      <SectionTitle title="Who else paid these accounts" sub="Receiving accounts in this case and every Larkfield customer who paid them" />
      {linked.length === 0 ? <Empty icon={<LuNetwork />} title="No receiving accounts" /> : (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Payment network for this case">
          {linked.map((l) => {
            const payers = [...l.payers.entries()];
            const blockH = Math.max(1, payers.length) * rowH;
            const cy = y + blockH / 2;
            const out = (
              <g key={l.key}>
                {payers.map(([cid, amt], i) => {
                  const py = y + i * rowH + rowH / 2;
                  const self = cid === c.customerId;
                  const other = [...p.cases.values()].filter((x) => x.customerId === cid).sort((a, b) => b.createdAt - a.createdAt)[0];
                  return (
                    <g key={cid} style={{ cursor: other && !self ? 'pointer' : 'default' }} onClick={() => other && !self && navigate(`/cases/${other.id}`)}>
                      <path d={`M210 ${py} C 360 ${py}, 360 ${cy}, 500 ${cy}`} fill="none" stroke={self ? 'var(--accent-2)' : 'var(--high)'} strokeWidth={Math.min(6, 1.2 + amt / 4000)} opacity="0.7" />
                      <rect x="10" y={py - 20} width="200" height="40" rx="10" fill="var(--panel-solid)" stroke={self ? 'var(--accent)' : 'var(--border-strong)'} />
                      <text x="24" y={py - 3} fontSize="12.5" fontWeight="600" fill="var(--text)">{self ? 'This customer' : maskName(p.customer(cid).name)}</text>
                      <text x="24" y={py + 13} fontSize="11" fill="var(--text-3)" className="mono">{gbp(amt)}{other && !self ? ` · ${other.id}` : ''}</text>
                    </g>
                  );
                })}
                <rect x="500" y={cy - 26} width="210" height="52" rx="12" fill={l.watch ? 'color-mix(in srgb, var(--high) 14%, var(--panel-solid))' : 'var(--panel-solid)'} stroke={l.watch ? 'var(--high)' : 'var(--border-strong)'} />
                <text x="516" y={cy - 5} fontSize="12.5" fontWeight="600" fill="var(--text)">{l.name.slice(0, 24)}</text>
                <text x="516" y={cy + 12} fontSize="11" fill={l.watch ? 'var(--high)' : 'var(--text-3)'} className="mono">{l.watch ? `Watchlisted (${l.watchCase})` : maskKey(l.key)}</text>
              </g>
            );
            y += blockH;
            return out;
          })}
        </svg>
      )}
      <p className="t3 mt-3 text-[12px]">Several unrelated customers paying one new account is the classic sign of a mule. Click another customer to open their case. <Link to="/network" className="c-accent hover:underline">Open the full network</Link></p>
    </Card>
  );
}

// ---------- Customer ----------
function CustomerTab({ p, c }: { p: Platform; c: Case }) {
  const s = p.engine.store;
  const cust = p.customer(c.customerId);
  const now = p.now();
  const accounts = s.accountsByCustomer.get(cust.id) ?? [];
  const hist = (s.outFpsByCustomer.get(cust.id) ?? []).filter((t) => t.ts >= now - 90 * DAY);
  const hours = new Array(24).fill(0);
  hist.forEach((t) => hours[new Date(t.ts).getUTCHours()]++);
  const maxH = Math.max(1, ...hours);
  const devices = [...s.devices.values()].filter((d) => d.customerId === cust.id);
  const payees = [...s.payees.values()].filter((x) => x.customerId === cust.id);
  const amounts = hist.map((t) => t.amount).sort((a, b) => a - b);
  const median = amounts.length ? amounts[Math.floor(amounts.length / 2)] : 0;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <SectionTitle title="Profile" sub="Personal data is masked; revealing it is logged" />
        <dl className="space-y-2.5 text-[13px]">
          {([
            ['Name', <Masked key="n" value={cust.name} masked={maskName(cust.name)} field="Customer name" customerId={cust.id} />],
            ['Email', <Masked key="e" value={cust.email} masked={maskEmail(cust.email)} field="Email" customerId={cust.id} />],
            ['Mobile', <Masked key="m" value={cust.phone} masked={maskPhone(cust.phone)} field="Mobile" customerId={cust.id} />],
            ['Postcode', <Masked key="p" value={cust.postcode} masked={cust.postcode.split(' ')[0] + ' •••'} field="Postcode" customerId={cust.id} />],
            ['Segment', cust.segment === 'business' ? 'Business banking' : 'Personal banking'],
            ['Age band', cust.ageBand],
            ['Home', `${cust.city}, ${cust.region}`],
            ['Customer since', new Date(cust.joinedAt).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })],
          ] as [string, React.ReactNode][]).map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b pb-2 hairline"><dt className="t3">{k}</dt><dd className="text-right">{v}</dd></div>)}
        </dl>
      </Card>
      <Card>
        <SectionTitle title="Accounts" sub="Balances now, from transactions in this session" />
        <div className="space-y-2">
          {accounts.map((a) => (
            <div key={a.id} className="flex items-center justify-between rounded-xl border p-3 hairline">
              <div><div className="text-[13px] font-medium capitalize">{a.kind} account</div><div className="t3 text-[12px]"><Masked value={`${a.sortCode} ${a.number}`} masked={`${a.sortCode.slice(0, 2)} •• •• ${maskAcct(a.number)}`} field="Account number" customerId={cust.id} /></div></div>
              <div className="mono tnum text-[15px] font-semibold">{gbp(s.balanceBefore(a.id, now + 1), 2)}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3 text-center">
          <div><div className="mono text-[17px] font-semibold">{hist.length}</div><div className="t3 text-[11px]">payments, 90 days</div></div>
          <div><div className="mono text-[17px] font-semibold">{gbp(median)}</div><div className="t3 text-[11px]">median payment</div></div>
          <div><div className="mono text-[17px] font-semibold">{payees.length}</div><div className="t3 text-[11px]">saved payees</div></div>
        </div>
      </Card>
      <Card>
        <SectionTitle title="Usual payment hours" sub="Outgoing Faster Payments by hour, last 90 days (UTC)" />
        <div className="flex h-[90px] items-end gap-[3px]">
          {hours.map((h, i) => <div key={i} title={`${i}:00, ${h} payments`} className="flex-1 rounded-t" style={{ height: `${Math.max(3, (h / maxH) * 100)}%`, background: h ? 'var(--accent)' : 'var(--border)' }} />)}
        </div>
        <div className="t3 mono mt-1 flex justify-between text-[10.5px]"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
      </Card>
      <Card>
        <SectionTitle title="Devices" sub="Every device that has signed in" />
        <div className="space-y-2">
          {devices.map((d) => {
            const fresh = now - d.firstSeen < DAY * 2;
            return (
              <div key={d.id} className="flex items-center gap-3 text-[13px]">
                <LuSmartphone className={fresh ? 'c-high' : 't3'} />
                <span className="flex-1">{d.label}</span>
                <span className={cx('text-[12px]', fresh ? 'c-high' : 't3')}>first seen {ago(d.firstSeen, now)}</span>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

// ---------- Similar ----------
function Similar({ p, c }: { p: Platform; c: Case }) {
  const sims = p.similarCases(c);
  return (
    <Card>
      <SectionTitle title="Closed cases with the closest pattern" sub="Similarity is the overlap of fired rules (Jaccard)" />
      {sims.length === 0 ? <Empty icon={<LuGitBranch />} title="No closed cases yet" /> : (
        <div className="space-y-2">
          {sims.map(({ c: x, sim }) => (
            <Link key={x.id} to={`/cases/${x.id}`} className="card card-hover flex flex-wrap items-center gap-3 p-3">
              <span className="mono font-medium">{x.id}</span>
              <span className="t2 text-[13px]">{TYPOLOGY_LABEL[x.typology]}</span>
              <ScoreChip score={x.score} band={x.band} />
              <span className={cx('chip', x.outcome === 'genuine' ? 'chip-low' : 'chip-high')}>{OUTCOME_LABEL[x.outcome!]}</span>
              <span className="t3 text-[12px]">{x.reasonCode}</span>
              <span className="mono c-accent ml-auto text-[13px]">{Math.round(sim * 100)}% match</span>
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}

// ---------- Decision panel ----------
function DecisionPanel({ p, c, value }: { p: Platform; c: Case; value: number }) {
  const [form, setForm] = useState<null | CloseAction | 'hold' | 'escalate'>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [rejectNote, setRejectNote] = useState('');
  const needsFourEyes = value >= p.config.fourEyesAmount;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'h' && (c.status === 'new' || c.status === 'in_review' || (c.status === 'escalated' && p.user.role !== 'L1'))) open('hold');
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [c.status, p.user.role]);
  const open = (f: NonNullable<typeof form>) => { setForm(f); setReason(reasonCodesFor(f, c.typology)[0]); setNote(''); };
  const submit = () => {
    if (!form) return;
    let err: string | null;
    if (form === 'hold') err = act({ type: 'hold', caseId: c.id, reasonCode: reason, note }, 'Payment held. Customer contact logged.');
    else if (form === 'escalate') err = act({ type: 'escalate', caseId: c.id, reasonCode: reason, note }, 'Escalated to Senior Analyst');
    else err = act({ type: 'close', caseId: c.id, action: form, reasonCode: reason, note }, needsFourEyes && p.user.role === 'L1' ? 'Sent for four eyes approval' : `${c.id}: ${actionLabel(form).toLowerCase()}`);
    if (!err) setForm(null);
  };
  const muleCase = c.typology === 'mule';

  if (c.status === 'closed') {
    const by = userById(c.closedBy);
    return (
      <Card>
        <SectionTitle title="Decision" />
        <div className="flex items-start gap-3">
          <span className={cx('mt-0.5 text-[20px]', c.outcome === 'genuine' ? 'c-low' : 'c-high')}>{c.outcome === 'genuine' ? <LuCircleCheck /> : <LuBan />}</span>
          <div>
            <div className="font-semibold">{OUTCOME_LABEL[c.outcome!]}</div>
            <div className="t2 text-[13px]">{c.reasonCode}</div>
            <div className="t3 mt-1 text-[12px]">By {by?.name ?? 'team'} · {fmtDateTime(c.closedAt!)} · {Math.round((c.closedAt! - c.createdAt) / 60000)} min after alert</div>
          </div>
        </div>
        {c.outcome !== 'genuine' && <Sar p={p} c={c} />}
      </Card>
    );
  }

  if (c.status === 'awaiting_approval' && c.pending) {
    const own = c.pending.by === p.user.id;
    const canApprove = p.user.role !== 'L1' && !own;
    return (
      <Card>
        <SectionTitle title="Four eyes approval" sub={`${gbp(value)} is above the ${gbp(p.config.fourEyesAmount)} limit`} />
        <div className="rounded-xl border p-3 text-[13px] leading-5 hairline" style={{ background: 'color-mix(in srgb, var(--med) 7%, transparent)' }}>
          <div className="font-semibold">{actionLabel(c.pending.action)}</div>
          <div className="t2">{c.pending.reasonCode}{c.pending.note && `. ${c.pending.note}`}</div>
          <div className="t3 mt-1 text-[12px]">Requested by {userById(c.pending.by)?.name} · {ago(c.pending.at)}</div>
        </div>
        {!canApprove && <p className="t3 mt-3 text-[12.5px] leading-5">{own ? 'You raised this request, so someone else must approve it.' : 'Switch to Senior Analyst or Crime Lead in the top right to approve.'}</p>}
        <div className="mt-3 flex gap-2">
          <button className="btn btn-primary flex-1" disabled={!canApprove} title={canApprove ? undefined : 'Needs a Senior Analyst or the Crime Lead who did not raise the request'} onClick={() => act({ type: 'approve', caseId: c.id }, 'Approved and closed')}><LuCircleCheck /> Approve</button>
          <button className="btn flex-1" disabled={!canApprove} onClick={() => act({ type: 'reject', caseId: c.id, note: rejectNote || 'Needs more evidence' }, 'Request returned to investigator')}>Reject</button>
        </div>
        <input className="input mt-2" placeholder="Reason if rejecting (optional)" value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} />
      </Card>
    );
  }

  if (c.status === 'escalated' && p.user.role === 'L1') {
    return (
      <Card>
        <SectionTitle title="Decision" sub="Escalated" />
        <div className="rounded-xl border p-3 hairline" style={{ background: 'var(--panel)' }}>
          <div className="font-semibold">With {userById(c.assignee)?.name ?? 'a Senior Analyst'}</div>
          <div className="t2 mt-1 text-[12.5px] leading-5">You escalated this case. The Senior Analyst decides it now and you will be notified of the outcome. You can still add notes.</div>
        </div>
      </Card>
    );
  }
  return (
    <Card>
      <SectionTitle title="Decision" sub={`Acting as ${ROLE_LABEL[p.user.role]}`} />
      {needsFourEyes && p.user.role === 'L1' && <div className="c-med mb-3 flex items-start gap-2 text-[12.5px] leading-5"><LuUsers className="mt-0.5 flex-none" /> {gbp(value)} is above {gbp(p.config.fourEyesAmount)}. Your closing decision will go to a Senior Analyst for approval.</div>}
      {c.status === 'contacted' && (
        <div className="mb-3 rounded-xl border p-3 hairline" style={{ background: 'var(--panel)' }}>
          <div className="t2 mb-2 text-[12.5px]">Customer contacted. Record what they said:</div>
          <div className="flex gap-2">
            <button className="btn btn-sm flex-1" onClick={() => act({ type: 'customer_response', caseId: c.id, response: 'genuine' }, 'Response recorded')}>Confirms genuine</button>
            <button className="btn btn-sm btn-danger flex-1" onClick={() => act({ type: 'customer_response', caseId: c.id, response: 'scam' }, 'Response recorded')}>Discloses scam</button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        {c.status !== 'contacted' && <button className="btn col-span-2" onClick={() => open('hold')}><LuHand /> Hold and contact <span className="kbd ml-1">H</span></button>}
        <button className="btn btn-ok" onClick={() => open('clear')}><LuCircleCheck /> Clear</button>
        {muleCase ? <button className="btn btn-danger" onClick={() => open('restrict_mule')}><LuBan /> Restrict mule</button> : <button className="btn btn-danger" onClick={() => open('confirm_fraud')}><LuBan /> Confirm fraud</button>}
        {p.user.role === 'L1' && c.status !== 'escalated' && <button className="btn col-span-2" onClick={() => open('escalate')}><LuArrowUpRight /> Escalate to Senior Analyst</button>}
      </div>
      <p className="t3 mt-3 text-[11.5px] leading-4">KovaRisk never closes a case on its own. Every decision needs a reason code and is written to the audit chain.</p>
      <Modal open={!!form} onClose={() => setForm(null)} title={form === 'hold' ? 'Hold and contact customer' : form === 'escalate' ? 'Escalate to Senior Analyst' : form ? actionLabel(form) : ''}>
        {form && (
          <div>
            <label className="label">Reason code</label>
            <select className="select mt-1.5" value={reason} onChange={(e) => setReason(e.target.value)}>{reasonCodesFor(form, c.typology).map((r) => <option key={r}>{r}</option>)}</select>
            <label className="label mt-4 block">Note</label>
            <textarea className="textarea mt-1.5" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you check?" />
            {form === 'confirm_fraud' && <p className="t3 mt-3 text-[12px] leading-5">Held payments will be blocked and the receiving accounts added to the watchlist. Any other open alert paying those accounts is rescored immediately.</p>}
            {form === 'restrict_mule' && <p className="t3 mt-3 text-[12px] leading-5">The account will be restricted: any further outbound payment is stopped automatically and filed against this case.</p>}
            {form === 'clear' && <p className="t3 mt-3 text-[12px] leading-5">Held payments will be released to the payee.</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn" onClick={() => setForm(null)}>Cancel</button>
              <button className={cx('btn', form === 'confirm_fraud' || form === 'restrict_mule' ? 'btn-danger' : 'btn-primary')} onClick={submit}>{needsFourEyes && p.user.role === 'L1' && form !== 'hold' && form !== 'escalate' ? 'Request approval' : 'Confirm'}</button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}

function Sar({ p, c }: { p: Platform; c: Case }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4 border-t pt-4 hairline">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium">Suspicious Activity Report</span>
        {c.sar ? <span className={cx('chip', c.sar.status === 'approved' ? 'chip-low' : 'chip-med')}>{c.sar.status === 'approved' ? 'Approved' : 'Draft'}</span> : <span className="chip">None</span>}
      </div>
      <div className="mt-2 flex gap-2">
        {!c.sar && <button className="btn btn-sm flex-1" onClick={() => act({ type: 'sar_draft', caseId: c.id }, 'SAR draft created from case evidence')}><LuFileText /> Draft SAR</button>}
        {c.sar && <button className="btn btn-sm flex-1" onClick={() => setOpen(true)}><LuFileText /> View</button>}
        {c.sar?.status === 'draft' && p.user.role === 'LEAD' && <button className="btn btn-sm btn-primary flex-1" onClick={() => act({ type: 'sar_approve', caseId: c.id }, 'SAR approved')}>Approve</button>}
      </div>
      {c.sar?.status === 'draft' && p.user.role !== 'LEAD' && <div className="t3 mt-2 text-[12px]">Waiting for the nominated officer (Financial Crime Lead) to approve.</div>}
      <Modal open={open} onClose={() => setOpen(false)} title={`SAR for ${c.id}`} width={640}>
        <pre className="prose-pre max-h-[55vh] overflow-auto">{privacyText(p, c, c.sar?.text ?? '')}</pre>
        <div className="t3 mt-3 text-[12px]">Drafted by {userById(c.sar?.draftedBy)?.name}{c.sar?.approvedBy && ` · approved by ${userById(c.sar.approvedBy)?.name}`}</div>
        <div className="mt-4 flex justify-end gap-2"><button className="btn" onClick={() => { navigator.clipboard?.writeText(privacyText(p, c, c.sar?.text ?? '')); toast('Copied', 'ok'); }}><LuCopy /> Copy</button><button className="btn btn-primary" onClick={() => navigate(`/reports?case=${c.id}`)}>Open printable pack</button></div>
      </Modal>
    </div>
  );
}

// ---------- Copilot ----------
/** Draft text shows the customer's name masked, like the case header, unless it was revealed with a reason. */
export function privacyText(p: Platform, c: Case, text: string) {
  const cust = p.customer(c.customerId);
  const revealed = p.revealed.some((r) => r.customerId === cust.id && r.field === 'Customer name');
  return revealed ? text : maskNameInText(text, cust.name, cust.segment);
}

function Copilot({ p, c }: { p: Platform; c: Case }) {
  const [tab, setTab] = useState<'summary' | 'script'>('summary');
  const out = useMemo(() => p.copilot(c), [p.version, c.id]);
  const text = privacyText(p, c, tab === 'summary' ? out.summary : out.script);
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2"><span className="c-accent"><LuSparkles /></span><span className="text-[15px] font-semibold">Copilot</span><span className="chip chip-accent h-[19px]">Draft</span></div>
        <button className="btn btn-ghost btn-sm" aria-label="Copy" onClick={() => { navigator.clipboard?.writeText(text); toast('Copied to clipboard', 'ok'); }}><LuCopy /></button>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'summary', label: 'Case summary' }, { id: 'script', label: 'Call script' }]} />
      <pre className="prose-pre mt-3 max-h-[300px] overflow-auto">{text}</pre>
      <p className="t3 mt-3 flex items-start gap-1.5 text-[11.5px] leading-4"><LuBot className="mt-0.5 flex-none" /> Written only from this case's evidence. It cannot change a score or close a case.</p>
    </Card>
  );
}

function Notes({ p, c }: { p: Platform; c: Case }) {
  const [text, setText] = useState('');
  const notes = [...c.notes].sort((a, b) => b.ts - a.ts);
  return (
    <Card>
      <SectionTitle title="Notes" sub={`${notes.length} entries`} />
      <div className="flex gap-2">
        <input className="input" placeholder="Add a note" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) { act({ type: 'note', caseId: c.id, text: text.trim() }); setText(''); } }} />
        <button className="btn" disabled={!text.trim()} onClick={() => { act({ type: 'note', caseId: c.id, text: text.trim() }); setText(''); }}>Add</button>
      </div>
      <div className="mt-3 max-h-[280px] space-y-3 overflow-y-auto">
        {notes.map((n) => (
          <div key={n.id} className="text-[12.5px] leading-5">
            <div className="t3 flex items-center gap-2 text-[11.5px]"><span className="font-medium">{userById(n.by)?.name ?? 'System'}</span><span>{fmtDateTime(n.ts)}</span><span className="chip h-[17px] px-1.5 text-[10px]">{n.kind}</span></div>
            <div className="t2 mt-0.5">{n.text}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------- Case file ----------
export function caseFileJson(p: Platform, c: Case) {
  const f = p.caseFile(c);
  const cust = p.customer(c.customerId);
  return JSON.stringify({
    caseNumber: c.id, registeredAt: new Date(c.createdAt).toISOString(), registeredBy: 'KovaRisk engine', status: c.status, outcome: c.outcome ?? null,
    typology: c.typology, score: c.score, value: p.caseValue(c), customer: { id: cust.id, segment: cust.segment },
    custody: f.custody.map((x) => ({ holder: x.holder, how: x.how, from: new Date(x.from).toISOString(), to: x.to ? new Date(x.to).toISOString() : null })),
    payments: c.alertIds.map((id) => { const a = p.alerts.get(id)!; return { alert: a.id, at: new Date(a.ts).toISOString(), amount: a.amount, payee: a.payeeName, score: a.score, status: a.status, rules: a.fired.map((r) => r.id) }; }),
    history: f.entries.map((e) => ({ seq: e.seq, at: new Date(e.ts).toISOString(), actor: e.actor, role: e.role, action: e.action, detail: e.detail, hash: e.hash, prevHash: e.prevHash })),
    notes: c.notes.map((n) => ({ at: new Date(n.ts).toISOString(), by: userById(n.by)?.name ?? 'System', kind: n.kind, text: n.text })),
    sar: c.sar ? { status: c.sar.status } : null,
    seal: { auditChainVerified: f.verified, firstEntry: f.firstSeq, lastEntry: f.lastSeq },
  }, null, 2);
}

function CaseFile({ p, c }: { p: Platform; c: Case }) {
  const f = p.caseFile(c);
  const sizeKb = (caseFileJson(p, c).length / 1024).toFixed(1);
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <div className="grid h-12 w-12 place-items-center rounded-2xl text-[22px] role-text" style={{ background: 'var(--panel-hover)' }}><LuFolderOpen /></div>
          <div className="min-w-0 flex-1">
            <div className="text-[16px] font-semibold">Case file {c.id}</div>
            <div className="t2 mt-0.5 text-[13px]">Registered {fmtDateTime(c.createdAt)} by the KovaRisk engine from alert {c.alertIds[0]} · {f.entries.length} recorded events · {sizeKb} KB</div>
            <div className={cx('mt-2 inline-flex items-center gap-1.5 text-[12.5px]', f.verified ? 'c-low' : 'c-high')}><LuSealed /> {f.verified ? `Sealed by the audit chain, entries #${f.firstSeq} to #${f.lastSeq}, verified` : 'Audit chain verification failed'}</div>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-sm" onClick={() => downloadFile(`${c.id}_case_file.json`, caseFileJson(p, c), 'application/json')}><LuDownload /> Download file</button>
            <button className="btn btn-sm" onClick={() => navigate(`/reports?case=${c.id}`)}><LuPrinter /> Case pack</button>
          </div>
        </div>
      </Card>
      <Card>
        <SectionTitle title="Chain of custody" sub="Who held this case, and how it changed hands" />
        <div className="flex flex-wrap items-stretch gap-2">
          {f.custody.map((x, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className={cx('rounded-xl border px-3 py-2.5 hairline', i === f.custody.length - 1 && c.status !== 'closed' && 'border-[var(--accent)]')} style={{ background: 'var(--panel)' }}>
                <div className="text-[13px] font-medium">{x.holder}</div>
                <div className="t3 text-[11.5px]">{x.how} · {fmtTime(x.from)}{x.to ? ` to ${fmtTime(x.to)}` : ' · now'}</div>
              </div>
              {i < f.custody.length - 1 && <LuArrowUpRight className="t3 rotate-45" />}
            </div>
          ))}
          {c.status === 'closed' && <div className="flex items-center gap-2"><LuArrowUpRight className="t3 rotate-45" /><div className="rounded-xl border px-3 py-2.5 hairline" style={{ background: c.outcome === 'genuine' ? 'color-mix(in srgb, var(--low) 10%, transparent)' : 'color-mix(in srgb, var(--high) 10%, transparent)' }}><div className="text-[13px] font-medium">{OUTCOME_LABEL[c.outcome!]}</div><div className="t3 text-[11.5px]">Closed {fmtTime(c.closedAt!)}</div></div></div>}
        </div>
      </Card>
      <Card pad={false}>
        <div className="px-5 pt-5"><SectionTitle title="Recorded history" sub="Every entry, as written to the hash chained audit log" /></div>
        <div className="overflow-x-auto"><table className="table">
          <thead><tr><th>#</th><th>Time</th><th>By</th><th>Action</th><th>Detail</th><th>Hash</th></tr></thead>
          <tbody>
            {f.entries.map((e) => (
              <tr key={e.seq}>
                <td className="mono t3">{e.seq}</td>
                <td className="mono t2 whitespace-nowrap text-[12px]">{fmtDateTime(e.ts)}</td>
                <td className="whitespace-nowrap text-[12.5px]">{e.actor}<div className="t3 text-[11px]">{e.role}</div></td>
                <td><span className="chip mono h-[20px] text-[10.5px]">{e.action}</span></td>
                <td className="t2 text-[12.5px]">{e.detail}</td>
                <td className="mono t3 text-[11px]">{e.hash.slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </Card>
    </div>
  );
}
