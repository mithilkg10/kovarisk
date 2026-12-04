import { useMemo, useState } from 'react';
import { LuDownload, LuFolderOpen, LuShieldCheck } from 'react-icons/lu';
import { TYPOLOGY_LABEL } from '../../engine/types';
import { OUTCOME_LABEL, STATUS_LABEL, userById } from '../platform';
import { navigate, usePlatform } from '../store';
import { Card, cx, downloadFile, fmtDateTime, gbp, PageHeader, ScoreChip, Tabs } from '../ui/kit';
import { caseFileJson } from './Case';

type F = 'all' | 'open' | 'closed' | 'escalated';

export function RegistryPage() {
  const p = usePlatform();
  const [f, setF] = useState<F>('all');
  const [q, setQ] = useState('');
  const verified = useMemo(() => p.verifyAudit().ok, [p.audit.length]);
  const byCase = useMemo(() => {
    const m = new Map<string, { n: number; last: number; lastAction: string; lastActor: string }>();
    const alertCase = new Map([...p.alerts.values()].map((a) => [a.id, a.caseId]));
    for (const e of p.audit) {
      const cid = p.cases.has(e.entity) ? e.entity : alertCase.get(e.entity);
      if (!cid) continue;
      const r = m.get(cid) ?? { n: 0, last: 0, lastAction: '', lastActor: '' };
      r.n++; r.last = e.ts; r.lastAction = e.action; r.lastActor = e.actor;
      m.set(cid, r);
    }
    return m;
  }, [p.audit.length]);
  const rows = [...p.cases.values()]
    .filter((c) => f === 'all' || (f === 'open' ? c.status !== 'closed' : f === 'closed' ? c.status === 'closed' : p.audit.some((e) => e.entity === c.id && e.action === 'ESCALATED')))
    .filter((c) => !q.trim() || c.id.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.createdAt - a.createdAt);
  return (
    <div>
      <PageHeader eyebrow="Govern" title="Case registry" sub="Every case is registered the moment the engine raises it, and its file grows with each action. Files are read back from the audit chain, so nothing in them can be changed quietly." right={
        <button className="btn" onClick={() => downloadFile('kovarisk_case_registry.json', `[${rows.map((c) => caseFileJson(p, c)).join(',\n')}]`, 'application/json')}><LuDownload /> Export all files</button>} />
      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3">
        <Tabs<F> value={f} onChange={setF} tabs={[{ id: 'all', label: 'All files', count: p.cases.size }, { id: 'open', label: 'Open' }, { id: 'escalated', label: 'Escalated' }, { id: 'closed', label: 'Closed' }]} />
        <input className="input ml-auto h-9 w-[200px]" placeholder="Case number" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find case number" />
        <span className={cx('flex items-center gap-1.5 text-[12.5px]', verified ? 'c-low' : 'c-high')}><LuShieldCheck /> {verified ? 'All files sealed' : 'Chain broken'}</span>
      </div>
      <Card pad={false}>
        <div className="max-h-[calc(100dvh-280px)] overflow-auto">
          <table className="table">
            <thead><tr><th>Case file</th><th>Registered</th><th>Typology</th><th>Score</th><th className="text-right">Value</th><th>Custodian</th><th>Status</th><th>Entries</th><th>Last recorded</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={10} className="t3 py-10 text-center text-[13px]">{f === 'escalated' ? 'No escalated cases right now. Cases escalated to a Senior Analyst appear here.' : q ? `No case file matches "${q}".` : 'No case files in this view.'}</td></tr>}
              {rows.map((c) => {
                const r = byCase.get(c.id);
                return (
                  <tr key={c.id} className="row" onClick={() => navigate(`/cases/${c.id}`)}>
                    <td><span className="flex items-center gap-2"><LuFolderOpen className="role-text" /><span className="mono font-medium">{c.id}</span></span></td>
                    <td className="mono t2 whitespace-nowrap text-[12px]">{fmtDateTime(c.createdAt)}</td>
                    <td className="t2 whitespace-nowrap">{TYPOLOGY_LABEL[c.typology]}</td>
                    <td><ScoreChip score={c.score} band={c.band} /></td>
                    <td className="mono tnum text-right">{gbp(p.caseValue(c))}</td>
                    <td className="whitespace-nowrap text-[12.5px]">{userById(c.status === 'closed' ? c.closedBy : c.assignee)?.name ?? <span className="t3">Unassigned</span>}</td>
                    <td><span className={cx('chip', c.status === 'closed' ? (c.outcome === 'genuine' ? 'chip-low' : 'chip-high') : 'chip-accent')}>{c.status === 'closed' ? OUTCOME_LABEL[c.outcome!] : STATUS_LABEL[c.status]}</span></td>
                    <td className="mono tnum">{r?.n ?? 0}</td>
                    <td className="t2 max-w-[240px] truncate text-[12px]">{r ? `${r.lastAction.toLowerCase().replace(/_/g, ' ')} by ${r.lastActor}` : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
