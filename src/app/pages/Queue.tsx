import { useEffect, useMemo, useState } from 'react';
import { LuDownload, LuInbox, LuUserCheck } from 'react-icons/lu';
import { TYPOLOGY_LABEL, type Typology } from '../../engine/types';
import { STATUS_LABEL, TEAM, userById, type Case } from '../platform';
import { caseAlerts } from '../selectors';
import { act, navigate, useNow, usePlatform } from '../store';
import { ago, Avatar, cx, Empty, fmtDateTime, gbp, displayName, PageHeader, ScoreChip, SlaTimer, Tabs, downloadFile } from '../ui/kit';

type View = 'open' | 'mine' | 'unassigned' | 'sla' | 'big' | 'approval' | 'closed';
type Sort = 'sla' | 'score' | 'value' | 'newest';

export function QueuePage() {
  const p = usePlatform();
  const now = useNow(10000);
  const [view, setView] = useState<View>('open');
  const [typ, setTyp] = useState<Typology | 'all'>('all');
  const [band, setBand] = useState<'all' | 'high' | 'medium'>('all');
  const [sort, setSort] = useState<Sort>('sla');
  const [sel, setSel] = useState(0);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [bulkTo, setBulkTo] = useState(TEAM[0].id);
  const canAssignOthers = p.user.role !== 'L1';

  const all = [...p.cases.values()];
  const counts: Record<View, number> = {
    open: 0, mine: 0, unassigned: 0, sla: 0, big: 0, approval: 0, closed: 0,
  };
  const inView = (c: Case, v: View) => {
    const open = c.status !== 'closed';
    switch (v) {
      case 'open': return open;
      case 'mine': return open && c.assignee === p.user.id;
      case 'unassigned': return open && !c.assignee;
      case 'sla': return open && c.slaDueAt < now;
      case 'big': return open && p.caseValue(c) >= p.config.fourEyesAmount;
      case 'approval': return c.status === 'awaiting_approval';
      case 'closed': return !open && (c.closedAt ?? 0) >= now - 7 * 86400000;
    }
  };
  for (const c of all) for (const v of Object.keys(counts) as View[]) if (inView(c, v)) counts[v]++;

  const rows = useMemo(() => {
    const list = all.filter((c) => inView(c, view) && (typ === 'all' || c.typology === typ) && (band === 'all' || c.band === band));
    const cmp: Record<Sort, (a: Case, b: Case) => number> = {
      sla: (a, b) => a.slaDueAt - b.slaDueAt,
      score: (a, b) => b.score - a.score,
      value: (a, b) => p.caseValue(b) - p.caseValue(a),
      newest: (a, b) => b.createdAt - a.createdAt,
    };
    return list.sort(view === 'closed' ? (a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0) : cmp[sort]);
  }, [p.version, view, typ, band, sort, now]);

  useEffect(() => { setSel(0); setChecked(new Set()); }, [view, typ, band, sort]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'j') setSel((s) => Math.min(rows.length - 1, s + 1));
      if (e.key === 'k') setSel((s) => Math.max(0, s - 1));
      if (e.key === 'Enter' && rows[sel]) navigate(`/cases/${rows[sel].id}`);
      if (e.key === 'a' && rows[sel]) act({ type: 'assign', caseId: rows[sel].id, userId: p.user.id }, `${rows[sel].id} assigned to you`);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [rows, sel, p.user.id]);

  const exportCsv = () => {
    const head = ['case', 'created', 'customer_id', 'typology', 'score', 'band', 'value_gbp', 'status', 'owner', 'sla_due'];
    const lines = rows.map((c) => [c.id, new Date(c.createdAt).toISOString(), c.customerId, c.typology, c.score, c.band, p.caseValue(c).toFixed(2), c.status, userById(c.assignee)?.name ?? '', new Date(c.slaDueAt).toISOString()].join(','));
    downloadFile(`kovarisk_queue_${view}.csv`, [head.join(','), ...lines].join('\n'), 'text/csv');
  };

  const bulkAssign = () => {
    for (const id of checked) act({ type: 'assign', caseId: id, userId: canAssignOthers ? bulkTo : p.user.id });
    setChecked(new Set());
  };

  return (
    <div>
      <PageHeader eyebrow="Operate" title="Alert queue" sub="Cases group every alert for one customer. High risk payments are held until someone decides; medium risk customers saw an in app scam check." right={<button className="btn" onClick={exportCsv}><LuDownload /> Export CSV</button>} />
      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3">
        <Tabs<View> value={view} onChange={setView} tabs={[
          { id: 'open', label: 'All open', count: counts.open }, { id: 'mine', label: 'My cases', count: counts.mine },
          { id: 'unassigned', label: 'Unassigned', count: counts.unassigned }, { id: 'sla', label: 'Past SLA', count: counts.sla },
          { id: 'big', label: 'Above £10k', count: counts.big }, { id: 'approval', label: 'Awaiting approval', count: counts.approval },
          { id: 'closed', label: 'Closed, 7 days', count: counts.closed },
        ]} />
        <div className="ml-auto flex flex-wrap gap-2">
          <select className="select h-9 w-[190px]" value={typ} onChange={(e) => setTyp(e.target.value as Typology | 'all')} aria-label="Filter by typology">
            <option value="all">All typologies</option>
            {(Object.keys(TYPOLOGY_LABEL) as Typology[]).map((t) => <option key={t} value={t}>{TYPOLOGY_LABEL[t]}</option>)}
          </select>
          <select className="select h-9 w-[130px]" value={band} onChange={(e) => setBand(e.target.value as typeof band)} aria-label="Filter by band">
            <option value="all">All bands</option><option value="high">High</option><option value="medium">Medium</option>
          </select>
          <select className="select h-9 w-[150px]" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
            <option value="sla">Sort by SLA</option><option value="score">Sort by score</option><option value="value">Sort by value</option><option value="newest">Newest first</option>
          </select>
        </div>
      </div>

      {checked.size > 0 && (
        <div className="card slide-in mb-3 flex flex-wrap items-center gap-3 p-3 text-[13px]">
          <span className="font-medium">{checked.size} selected</span>
          {canAssignOthers ? (
            <select className="select h-8 w-[200px]" value={bulkTo} onChange={(e) => setBulkTo(e.target.value)} aria-label="Assign to">
              {TEAM.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          ) : <span className="t3">Investigators can assign cases to themselves only</span>}
          <button className="btn btn-primary btn-sm" onClick={bulkAssign}><LuUserCheck /> {canAssignOthers ? 'Assign' : 'Assign to me'}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setChecked(new Set())}>Clear</button>
        </div>
      )}

      <div className="card overflow-hidden">
        {rows.length === 0 ? (
          <Empty icon={<LuInbox />} title="Nothing in this view" sub="Try another view, or run a scenario in the lab to create fresh alerts." />
        ) : (
          <div className="max-h-[calc(100dvh-300px)] overflow-auto">
            <table className="table">
              <thead><tr>
                <th className="w-8"><input type="checkbox" aria-label="Select all" checked={checked.size === rows.length} onChange={(e) => setChecked(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th>
                <th>Case</th><th>Raised</th><th>Customer</th><th>Typology</th><th>Score</th><th className="text-right">Value</th><th>Payments</th><th>Status</th><th>Owner</th><th className="text-right">{view === 'closed' ? 'Outcome' : 'SLA'}</th>
              </tr></thead>
              <tbody>
                {rows.map((c, i) => {
                  const al = caseAlerts(p, c);
                  const held = al.filter((a) => a.status === 'held').length, blocked = al.filter((a) => a.status === 'blocked').length;
                  const owner = userById(c.assignee);
                  return (
                    <tr key={c.id} className={cx('row', i === sel && 'sel')} onClick={() => navigate(`/cases/${c.id}`)} onMouseEnter={() => setSel(i)}>
                      <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${c.id}`} checked={checked.has(c.id)} onChange={(e) => { const n = new Set(checked); if (e.target.checked) n.add(c.id); else n.delete(c.id); setChecked(n); }} /></td>
                      <td className="mono font-medium">{c.id}</td>
                      <td className="t2 whitespace-nowrap text-[12px]" title={fmtDateTime(c.createdAt)}>{ago(c.createdAt, now)}</td>
                      <td className="max-w-[170px] truncate">{displayName(p.customer(c.customerId))}</td>
                      <td className="t2 whitespace-nowrap">{TYPOLOGY_LABEL[c.typology]}</td>
                      <td><ScoreChip score={c.score} band={c.band} /></td>
                      <td className="mono tnum text-right">{gbp(p.caseValue(c))}</td>
                      <td className="whitespace-nowrap text-[12px]">
                        <span className="t2">{al.length}</span>
                        {held > 0 && <span className="chip chip-med ml-2 h-[19px]">{held} held</span>}
                        {blocked > 0 && <span className="chip chip-high ml-2 h-[19px]">{blocked} blocked</span>}
                      </td>
                      <td className="t2 whitespace-nowrap">{STATUS_LABEL[c.status]}</td>
                      <td>{owner ? <span className="flex items-center gap-2 whitespace-nowrap"><Avatar initials={owner.initials} size={22} tone={owner.id === p.user.id ? 'accent' : 'muted'} /><span className="t2 text-[12px]">{owner.name}</span></span> : <span className="t3">Unassigned</span>}</td>
                      <td className="text-right">{view === 'closed' ? <span className={cx('chip', c.outcome === 'genuine' ? 'chip-low' : 'chip-high')}>{c.outcome === 'genuine' ? 'Genuine' : c.outcome === 'mule_restricted' ? 'Mule' : 'Fraud'}</span> : <SlaTimer due={c.slaDueAt} />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="t3 mt-3 text-[12px]">Keyboard: <span className="kbd">J</span> <span className="kbd">K</span> to move, <span className="kbd">Enter</span> to open, <span className="kbd">A</span> to assign to yourself.</p>
    </div>
  );
}
