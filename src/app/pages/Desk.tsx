import { LuArrowRight, LuBell, LuCheck, LuHand, LuInbox, LuScale, LuSlidersHorizontal, LuFileText, LuUserCheck, LuArrowUpRight, LuClock, LuX } from 'react-icons/lu';
import { fairness } from '../../engine/metrics';
import { TYPOLOGY_LABEL } from '../../engine/types';
import { ROLE_LABEL, STATUS_LABEL, TEAM, actionLabel, userById, type Case } from '../platform';
import { kpis, liveScores, workload } from '../selectors';
import { act, navigate, useNow, usePlatform } from '../store';
import { NotifRow } from '../Shell';
import { ago, Avatar, Card, cx, Empty, gbp, ScoreChip, SectionTitle, SlaTimer } from '../ui/kit';

const greeting = (ts: number) => { const h = new Date(ts).getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

export function DeskPage() {
  const p = usePlatform();
  const now = useNow(10000);
  const u = p.user;
  const k = kpis(p, now);
  const inbox = p.inbox();
  const unread = p.unread();
  const all = [...p.cases.values()];
  const mine = all.filter((c) => c.assignee === u.id && c.status !== 'closed').sort((a, b) => a.slaDueAt - b.slaDueAt);
  const myPending = all.filter((c) => c.pending?.by === u.id);
  const approvals = all.filter((c) => c.status === 'awaiting_approval' && c.pending?.by !== u.id);
  const escalated = all.filter((c) => c.status === 'escalated' && c.assignee === u.id);
  const unassigned = all.filter((c) => c.status !== 'closed' && !c.assignee).sort((a, b) => b.score - a.score || a.slaDueAt - b.slaDueAt);
  const closedByMe = all.filter((c) => c.closedBy === u.id && (c.closedAt ?? 0) >= now - 7 * 86400000).length;
  const pickNext = () => {
    const c = unassigned[0];
    if (!c) return;
    act({ type: 'assign', caseId: c.id, userId: u.id }, `${c.id} is yours`);
    navigate(`/cases/${c.id}`);
  };

  const headline = u.role === 'L1'
    ? `${mine.length} case${mine.length === 1 ? '' : 's'} on your desk${unassigned.length ? `, ${unassigned.length} waiting in the queue` : ''}.`
    : u.role === 'L2'
      ? `${escalated.length} escalated to you and ${approvals.length} waiting for your approval.`
      : `${all.filter((c) => c.sar?.status === 'draft').length + p.policyChecks.filter((x) => x.sar?.status === 'draft').length} SAR drafts to sign off. Rule set v${p.config.version} is live.`;

  return (
    <div>
      <div className="relative mb-6 overflow-hidden rounded-3xl border p-7 hairline" style={{ background: 'linear-gradient(120deg, color-mix(in srgb, var(--accent) 16%, transparent), transparent 55%)' }}>
        <div className="relative flex flex-wrap items-center gap-5">
          <span className="hidden sm:block"><Avatar initials={u.initials} size={56} /></span>
          <div className="min-w-[220px] flex-1">
            <div className="role-text text-[12px] font-semibold uppercase tracking-[.14em]">{ROLE_LABEL[u.role]} desk</div>
            <h1 className="mt-1 text-[28px] font-semibold leading-tight tracking-tight">{greeting(now)}, {u.name.split(' ')[0]}</h1>
            <p className="t2 mt-1 text-[14.5px]">{headline}</p>
          </div>
          {u.role === 'L1' && <button className="btn btn-primary btn-lg" onClick={pickNext} disabled={!unassigned.length}><LuHand /> Pick up next case</button>}
          {u.role === 'L2' && <button className="btn btn-primary btn-lg" onClick={() => navigate('/queue')}>Review the queue <LuArrowRight /></button>}
          {u.role === 'LEAD' && <button className="btn btn-primary btn-lg" onClick={() => navigate('/overview')}>Command centre <LuArrowRight /></button>}
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat icon={<LuBell />} label="Unread notifications" value={unread} hot={unread > 0} />
        {u.role === 'L1' && <>
          <MiniStat icon={<LuInbox />} label="On my desk" value={mine.length} />
          <MiniStat icon={<LuClock />} label="Mine past SLA" value={mine.filter((c) => c.slaDueAt < now).length} hot={mine.some((c) => c.slaDueAt < now)} />
          <MiniStat icon={<LuCheck />} label="Closed by me, 7 days" value={closedByMe} />
        </>}
        {u.role === 'L2' && <>
          <MiniStat icon={<LuArrowUpRight />} label="Escalated to me" value={escalated.length} hot={escalated.length > 0} />
          <MiniStat icon={<LuUserCheck />} label="Awaiting approval" value={approvals.length} hot={approvals.length > 0} />
          <MiniStat icon={<LuClock />} label="Team cases past SLA" value={k.breaching} />
        </>}
        {u.role === 'LEAD' && <>
          <MiniStat icon={<LuFileText />} label="SARs to approve" value={all.filter((c) => c.sar?.status === 'draft').length} hot={all.some((c) => c.sar?.status === 'draft')} />
          <MiniStat icon={<LuSlidersHorizontal />} label="Live rule set" value={`v${p.config.version}`} />
          <MiniStat icon={<LuScale />} label="Fraud flagged, 30 days" value={`${Math.round(k.recall30 * 100)}%`} />
        </>}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-4">
          {u.role === 'L1' && <>
            <CaseList title="My cases" sub="Assigned to you, most urgent first" cases={mine} empty="Nothing assigned to you. Pick up the next case from the queue." />
            {myPending.length > 0 && <CaseList title="Waiting on a Senior Analyst" sub="Closures above the four eyes limit that you sent for approval" cases={myPending} />}
            <CaseList title="Unassigned in the queue" sub="Highest risk first" cases={unassigned.slice(0, 6)} claim />
          </>}
          {u.role === 'L2' && <>
            <Approvals cases={approvals} />
            <CaseList title="Escalated to you" sub="Investigators handed these over with a reason" cases={escalated} empty="No escalations right now. When an investigator escalates a case it lands here and in your notifications." />
            <Team />
          </>}
          {u.role === 'LEAD' && <>
            <Sars />
            <Governance />
            <Team />
          </>}
        </div>
        <Card pad={false} className="h-fit">
          <div className="flex items-center justify-between px-5 pt-5">
            <SectionTitle title="Notifications" sub={`${inbox.length} for ${u.name.split(' ')[0]}`} />
            {unread > 0 && <button className="c-accent -mt-4 text-[12px] hover:underline" onClick={() => act({ type: 'notif_read', ids: [] })}>Mark all read</button>}
          </div>
          <div className="max-h-[640px] overflow-y-auto px-2 pb-3">
            {inbox.length === 0 ? <Empty icon={<LuBell />} title="All quiet" sub="Escalations, approvals, returned cases and new high risk alerts arrive here." /> : inbox.slice(0, 30).map((n) => <NotifRow key={n.id} n={n} />)}
          </div>
        </Card>
      </div>
    </div>
  );
}

function MiniStat({ icon, label, value, hot }: { icon: React.ReactNode; label: string; value: React.ReactNode; hot?: boolean }) {
  return (
    <div className="card card-hover flex items-center gap-3 p-4">
      <span className={cx('grid h-10 w-10 place-items-center rounded-xl text-[17px]', hot ? 'c-high' : 'role-text')} style={{ background: 'var(--panel-hover)' }}>{icon}</span>
      <div><div className="mono tnum text-[22px] font-semibold leading-none">{value}</div><div className="t3 mt-1 text-[11.5px]">{label}</div></div>
    </div>
  );
}

function CaseList({ title, sub, cases, empty, claim }: { title: string; sub: string; cases: Case[]; empty?: string; claim?: boolean }) {
  const p = usePlatform();
  return (
    <Card pad={false}>
      <div className="px-5 pt-5"><SectionTitle title={title} sub={sub} right={<span className="mono t3 text-[12px]">{cases.length}</span>} /></div>
      {cases.length === 0 ? <p className="t3 px-5 pb-5 text-[13px]">{empty ?? 'Nothing here.'}</p> : (
        <div className="px-2 pb-2">
          {cases.map((c) => {
            const cust = p.customer(c.customerId);
            const last = [...c.notes].sort((a, b) => b.ts - a.ts)[0];
            return (
              <div key={c.id} className="flex cursor-pointer flex-wrap items-center gap-3 rounded-xl px-3 py-3 hover:bg-[var(--panel-hover)]" onClick={() => navigate(`/cases/${c.id}`)}>
                <ScoreChip score={c.score} band={c.band} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><span className="mono text-[13px] font-medium">{c.id}</span><span className="t2 truncate text-[13px]">{cust.segment === 'business' ? cust.name : `${cust.name.split(' ')[0]} ${cust.name.split(' ')[1]?.[0]}.`}</span><span className="chip h-[19px]">{STATUS_LABEL[c.status]}</span></div>
                  <div className="t3 truncate text-[12px]">{TYPOLOGY_LABEL[c.typology]} · {gbp(p.caseValue(c))}{last ? ` · ${userById(last.by)?.name ?? 'System'}: ${last.text.slice(0, 70)}` : ''}</div>
                </div>
                <SlaTimer due={c.slaDueAt} />
                {claim && <button className="btn btn-sm" onClick={(e) => { e.stopPropagation(); act({ type: 'assign', caseId: c.id, userId: p.user.id }, `${c.id} is yours`); }}>Claim</button>}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function Approvals({ cases }: { cases: Case[] }) {
  const p = usePlatform();
  return (
    <Card>
      <SectionTitle title="Awaiting your approval" sub="Four eyes requests from investigators" right={<span className="mono t3 text-[12px]">{cases.length}</span>} />
      {cases.length === 0 ? <p className="t3 text-[13px]">No requests. Any closure above {gbp(p.config.fourEyesAmount)} by an investigator appears here.</p> : (
        <div className="space-y-2">
          {cases.map((c) => (
            <div key={c.id} className="rounded-xl border p-3 hairline" style={{ background: 'var(--panel)' }}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="mono font-medium">{c.id}</span><ScoreChip score={c.score} band={c.band} /><span className="t2 text-[13px]">{actionLabel(c.pending!.action)} · {gbp(p.caseValue(c))}</span>
                <span className="t3 ml-auto text-[12px]">{userById(c.pending!.by)?.name} · {ago(c.pending!.at)}</span>
              </div>
              <p className="t2 mt-1.5 text-[12.5px]">{c.pending!.reasonCode}{c.pending!.note ? `. ${c.pending!.note}` : ''}</p>
              <div className="mt-2.5 flex gap-2">
                <button className="btn btn-primary btn-sm" onClick={() => act({ type: 'approve', caseId: c.id }, `${c.id} approved and closed`)}><LuCheck /> Approve</button>
                <button className="btn btn-sm" onClick={() => act({ type: 'reject', caseId: c.id, note: 'Needs more evidence' }, `${c.id} returned to ${userById(c.pending!.by)?.name}`)}><LuX /> Return</button>
                <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/cases/${c.id}`)}>Open case</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function Sars() {
  const p = usePlatform();
  const drafts = [...p.cases.values()].filter((c) => c.sar?.status === 'draft');
  const amlDrafts = p.policyChecks.filter((x) => x.sar?.status === 'draft');
  return (
    <Card>
      <SectionTitle title="SARs waiting for the nominated officer" sub="Drafted from case evidence and AML incidents by investigators" right={<span className="mono t3 text-[12px]">{drafts.length + amlDrafts.length}</span>} />
      {amlDrafts.map((x) => (
        <div key={x.id} className="flex flex-wrap items-center gap-3 border-b py-2.5 text-[13px] hairline">
          <span className="mono font-medium">{x.id}</span><span className="t2">AML incident · {x.customer}</span><span className="t3">by {userById(x.sar!.draftedBy)?.name}</span>
          <span className="ml-auto flex gap-2"><button className="btn btn-sm" onClick={() => navigate(`/policy?check=${x.id}`)}>Read</button><button className="btn btn-primary btn-sm" onClick={() => act({ type: 'policy_sar_approve', checkId: x.id }, 'SAR approved')}>Approve</button></span>
        </div>
      ))}
      {drafts.length + amlDrafts.length === 0 ? <p className="t3 text-[13px]">No drafts waiting. When an investigator drafts a SAR it appears here.</p> : drafts.map((c) => (
        <div key={c.id} className="flex flex-wrap items-center gap-3 border-b py-2.5 text-[13px] hairline">
          <span className="mono font-medium">{c.id}</span><span className="t2">{TYPOLOGY_LABEL[c.typology]}</span><span className="t3">by {userById(c.sar!.draftedBy)?.name}</span>
          <span className="ml-auto flex gap-2"><button className="btn btn-sm" onClick={() => navigate(`/reports?case=${c.id}`)}>Read</button><button className="btn btn-primary btn-sm" onClick={() => act({ type: 'sar_approve', caseId: c.id }, 'SAR approved')}>Approve</button></span>
        </div>
      ))}
    </Card>
  );
}

function Governance() {
  const p = usePlatform();
  const fx = fairness(p.labelled(), p.config, p.engine.store.customers, 'ageBand', liveScores(p));
  const warn = fx.rows.filter((r) => r.warn);
  return (
    <Card>
      <SectionTitle title="Model governance" sub={`Rule set v${p.config.version}, published by ${p.config.publishedBy}`} right={<button className="btn btn-sm" onClick={() => navigate('/rules')}>Rules studio</button>} />
      <div className={cx('rounded-xl border p-3 text-[13px] leading-5 hairline')} style={{ background: warn.length ? 'color-mix(in srgb, var(--med) 8%, transparent)' : 'color-mix(in srgb, var(--low) 6%, transparent)' }}>
        {warn.length ? <>Fairness check: <b>{warn.map((w) => w.group).join(', ')}</b> interrupted above 1.25 times the overall rate. <button className="c-accent hover:underline" onClick={() => navigate('/fairness')}>Review</button></> : 'Fairness check: no age band above 1.25 times the overall interruption rate.'}
      </div>
    </Card>
  );
}

function Team() {
  const p = usePlatform();
  const now = useNow(30000);
  const team = workload(p, now);
  return (
    <Card>
      <SectionTitle title="Team" sub="Open cases on each desk" />
      <div className="grid gap-3 sm:grid-cols-2">
        {team.map((t) => (
          <div key={t.user.id} className="flex items-center gap-3">
            <Avatar initials={t.user.initials} size={30} tone={t.user.id === p.user.id ? 'accent' : 'muted'} />
            <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-medium">{t.user.name}{t.user.id === p.user.id && <span className="role-text"> (you)</span>}</div><div className="t3 text-[11.5px]">{ROLE_LABEL[t.user.role]}</div></div>
            <span className={cx('mono text-[13px]', t.open > 3 && 'c-med')}>{t.open}</span>
          </div>
        ))}
      </div>
      <p className="t3 mt-3 text-[11.5px]">{TEAM.length} people on the Larkfield fraud desk.</p>
    </Card>
  );
}
