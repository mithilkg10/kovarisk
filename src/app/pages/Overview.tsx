import { LuArrowRight, LuClock, LuFlaskConical, LuHand, LuShieldCheck, LuTimer, LuTarget, LuUsers, LuActivity } from 'react-icons/lu';
import { TYPOLOGY_LABEL, type Typology } from '../../engine/types';
import { OUTCOME_LABEL, STATUS_LABEL, userById } from '../platform';
import { dailyAlerts, kpis, TYPOLOGY_COLOR, workload } from '../selectors';
import { navigate, useNow, usePlatform } from '../store';
import { Donut, Legend, StackedBars, HBar } from '../ui/charts';
import { LiveStream } from '../ui/LiveStream';
import { ago, Avatar, bandColor, Card, cx, gbp, Link, PageHeader, pct, ScoreChip, SectionTitle, SlaTimer, Stat } from '../ui/kit';

const SERIES = (Object.keys(TYPOLOGY_LABEL) as Typology[]).map((k) => ({ key: k, label: TYPOLOGY_LABEL[k], color: TYPOLOGY_COLOR[k] }));

export function OverviewPage() {
  const p = usePlatform();
  const now = useNow(5000);
  const k = kpis(p, now);
  const daily = dailyAlerts(p, now);
  const team = workload(p, now);
  const open = [...p.cases.values()].filter((c) => c.status !== 'closed').sort((a, b) => a.slaDueAt - b.slaDueAt);
  const closed30 = [...p.cases.values()].filter((c) => c.closedAt && c.closedAt >= now - 30 * 86400000);
  const outcomes = (['fraud_confirmed', 'mule_restricted', 'genuine'] as const).map((o) => ({ label: OUTCOME_LABEL[o], value: closed30.filter((c) => c.outcome === o).length, color: o === 'genuine' ? 'var(--low)' : o === 'mule_restricted' ? '#f59e0b' : 'var(--high)' }));
  const feed = [...p.feed].reverse().slice(0, 14);
  return (
    <div>
      <PageHeader
        eyebrow="Larkfield Bank fraud operations"
        title="Command centre"
        sub={`${k.paymentsScored24h.toLocaleString('en-GB')} payments scored in the last 24 hours. Every figure on this page is calculated from the engine and the case data in this session.`}
        right={<><button className="btn" onClick={() => navigate('/lab')}><LuFlaskConical /> Run a scenario</button><button className="btn btn-primary" onClick={() => navigate('/queue')}>Open queue <LuArrowRight /></button></>}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Open cases" value={k.open} icon={<LuActivity />} tone="accent" sub={<><span className={k.highWaiting ? 'c-high' : ''}>{k.highWaiting} high unassigned</span> · <span className={k.breaching ? 'c-med' : ''}>{k.breaching} past SLA</span></>} />
        <Stat label="Money held now" value={gbp(k.heldNow)} icon={<LuHand />} tone="med" sub="Payments paused pending a decision" />
        <Stat label="Protected, 30 days" value={gbp(k.protected30)} icon={<LuShieldCheck />} tone="low" sub="Held payments blocked as fraud" />
        <Stat label="Median time to decision" value={`${Math.round(k.medianDecisionMin)} min`} icon={<LuTimer />} sub={`First touch ${Math.round(k.medianFirstTouchMin)} min, last 7 days`} />
        <Stat label="Fraud payments flagged" value={pct(k.recall30, 0)} icon={<LuTarget />} tone="accent" sub={`${pct(k.valueRecall30, 0)} by value, labelled set, 30 days`} />
        <Stat label="Genuine payments disturbed" value={`${k.disturbed7.toFixed(0)} in 10k`} icon={<LuUsers />} sub={`False positive rate ${pct(k.fpr7, 2)}, 7 days`} />
      </div>

      <div className="mt-4"><LiveStream p={p} /></div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <SectionTitle title="Alerts by typology" sub="Alerts raised per day over the last 30 days" right={<span className="t3 text-[12px]">{daily.reduce((s, d) => s + Object.values(d.values).reduce((a, b) => a + b, 0), 0)} alerts</span>} />
          <StackedBars data={daily} series={SERIES} />
          <div className="mt-3"><Legend series={SERIES} /></div>
        </Card>
        <Card pad={false} className="flex flex-col">
          <div className="flex items-center justify-between px-5 pt-5"><SectionTitle title="Live signal feed" sub="Payments and events as they are scored" /><span className="live-dot -mt-4" /></div>
          <div className="scroll-fade max-h-[330px] flex-1 overflow-y-auto px-5 pb-4">
            {feed.length === 0 && <p className="t3 py-8 text-center text-[13px]">Waiting for live traffic. New payments arrive every few seconds.</p>}
            {feed.map((f) => (
              <button key={f.id} onClick={() => f.ref && f.kind !== 'payment' && f.ref.startsWith('VT') && navigate(`/cases/${f.ref}`)} className="slide-in flex w-full items-start gap-3 border-b hairline py-2.5 text-left last:border-0">
                <span className="mt-1.5 h-2 w-2 flex-none rounded-full" style={{ background: f.band ? bandColor(f.band) : f.kind === 'decision' ? 'var(--accent)' : 'var(--text-3)' }} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] leading-5">{f.text}</span>
                  <span className="t3 text-[11px]">{f.kind} · {ago(f.ts, now)}</span>
                </span>
              </button>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card pad={false} className="xl:col-span-2">
          <div className="px-5 pt-5"><SectionTitle title="Cases by SLA" sub="Open cases, most urgent first" right={<Link to="/queue" className="c-accent text-[12.5px] hover:underline">Full queue</Link>} /></div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Case</th><th>Customer</th><th>Typology</th><th>Score</th><th>Status</th><th>Owner</th><th className="text-right">SLA</th></tr></thead>
              <tbody>
                {open.slice(0, 7).map((c) => (
                  <tr key={c.id} className="row" onClick={() => navigate(`/cases/${c.id}`)}>
                    <td className="mono">{c.id}</td>
                    <td className="max-w-[160px] truncate">{p.customer(c.customerId).name}</td>
                    <td className="t2">{TYPOLOGY_LABEL[c.typology]}</td>
                    <td><ScoreChip score={c.score} band={c.band} /></td>
                    <td className="t2">{STATUS_LABEL[c.status]}</td>
                    <td>{c.assignee ? <span className="flex items-center gap-2"><Avatar initials={userById(c.assignee)!.initials} size={22} tone="muted" /><span className="t2 hidden text-[12px] 2xl:inline">{userById(c.assignee)!.name}</span></span> : <span className="t3">Unassigned</span>}</td>
                    <td className="text-right"><SlaTimer due={c.slaDueAt} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="grid content-start gap-4">
          <Card>
            <SectionTitle title="Closed in 30 days" sub="Outcomes recorded by investigators" />
            <div className="flex items-center gap-5">
              <Donut parts={outcomes} center={<div><div className="mono text-[22px] font-semibold">{closed30.length}</div><div className="t3 text-[10.5px]">cases</div></div>} />
              <div className="flex-1 space-y-2.5">
                {outcomes.map((o) => <div key={o.label} className="flex items-center gap-2 text-[12.5px]"><span className="h-2 w-2 rounded-sm" style={{ background: o.color }} /><span className="t2">{o.label}</span><span className="mono ml-auto">{o.value}</span></div>)}
                <div className="t3 border-t pt-2 text-[11.5px] hairline">Alert precision {pct(k.precisionDecided, 0)}</div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <Card className="mt-4">
        <SectionTitle title="Team workload" sub="Open cases per investigator and closures" right={<span className="t3 flex items-center gap-1.5 text-[12px]"><LuClock /> updated live</span>} />
        <div className="grid gap-x-8 gap-y-3 md:grid-cols-2 xl:grid-cols-5">
          {team.map((t) => (
            <div key={t.user.id} className="flex items-center gap-3">
              <Avatar initials={t.user.initials} size={32} tone="muted" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between"><span className="truncate text-[13px] font-medium">{t.user.name}</span><span className={cx('mono text-[12px]', t.open > 3 && 'c-med')}>{t.open} open</span></div>
                <HBar value={t.closed7} max={Math.max(...team.map((x) => x.closed7), 1)} color="var(--accent)" />
                <div className="t3 mt-0.5 text-[11px]">{t.closed7} closed in 7 days · {t.user.role === 'L1' ? 'Investigator' : t.user.role === 'L2' ? 'Senior Analyst' : 'Crime Lead'}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
