import { useMemo, useState } from 'react';
import { LuShieldCheck, LuShieldAlert, LuDownload, LuHash, LuSkull } from 'react-icons/lu';
import type { AuditEntry } from '../platform';
import { navigate, usePlatform } from '../store';
import { Card, cx, downloadFile, fmtDateTime, PageHeader, SectionTitle } from '../ui/kit';

const PAGE = 60;

export function AuditPage() {
  const p = usePlatform();
  const [action, setAction] = useState('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [result, setResult] = useState<null | { ok: boolean; brokenAt?: number; checked: number; tamper?: { seq: number; field: string; from: string; to: string } }>(null);
  const actions = useMemo(() => [...new Set(p.audit.map((a) => a.action))].sort(), [p.audit.length]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return [...p.audit].reverse().filter((a) => (action === 'all' || a.action === action) && (!s || `${a.actor} ${a.entity} ${a.detail}`.toLowerCase().includes(s)));
  }, [p.audit.length, action, q]);

  const verify = () => setResult(p.verifyAudit());
  const tamper = () => {
    const copy: AuditEntry[] = p.audit.map((a) => ({ ...a }));
    const candidates = copy.filter((a) => a.action === 'CASE_CLOSED');
    const target = candidates[Math.floor(candidates.length / 2)] ?? copy[Math.floor(copy.length / 2)];
    const from = target.detail;
    target.detail = from.startsWith('Fraud') ? from.replace(/^Fraud confirmed/, 'Genuine') : from.replace(/^Genuine/, 'Fraud confirmed');
    if (target.detail === from) target.detail = from + ' (edited)';
    const r = p.verifyAudit(copy);
    setResult({ ...r, tamper: { seq: target.seq, field: 'detail', from, to: target.detail } });
  };

  return (
    <div>
      <PageHeader eyebrow="Govern" title="Audit log" sub="Append only. Each entry stores the SHA256 hash of the one before it, so changing any past entry breaks every hash after it." right={<>
        <button className="btn" onClick={() => downloadFile('kovarisk_audit.json', JSON.stringify(p.audit, null, 2), 'application/json')}><LuDownload /> Export JSON</button>
        <button className="btn btn-danger" onClick={tamper}><LuSkull /> Try to tamper</button>
        <button className="btn btn-primary" onClick={verify}><LuShieldCheck /> Verify chain</button></>} />
      {result && (
        <div className={cx('card fade-up mb-4 flex items-start gap-3 p-4')} style={{ borderColor: result.ok ? 'color-mix(in srgb, var(--low) 40%, transparent)' : 'color-mix(in srgb, var(--high) 45%, transparent)', background: result.ok ? 'color-mix(in srgb, var(--low) 7%, transparent)' : 'color-mix(in srgb, var(--high) 7%, transparent)' }}>
          <span className={cx('text-[22px]', result.ok ? 'c-low' : 'c-high')}>{result.ok ? <LuShieldCheck /> : <LuShieldAlert />}</span>
          <div className="text-[13.5px] leading-6">
            {result.ok ? (
              <><b>Chain intact.</b> All {result.checked.toLocaleString('en-GB')} entries recomputed and matched. Latest hash <span className="mono">{p.audit[p.audit.length - 1].hash.slice(0, 16)}</span></>
            ) : (
              <>
                <b>Tampering detected at entry #{result.brokenAt}.</b> {result.tamper ? <>On a copy of the log, entry #{result.tamper.seq} was changed from <span className="mono">"{result.tamper.from}"</span> to <span className="mono">"{result.tamper.to}"</span>. Its recomputed hash no longer matches, so verification fails at that point. The live log was not changed.</> : 'Recomputed hash does not match the stored one.'}
              </>
            )}
          </div>
        </div>
      )}
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 px-5 pt-5">
          <SectionTitle title={`${p.audit.length.toLocaleString('en-GB')} entries`} sub="Newest first" />
          <div className="ml-auto flex w-full flex-wrap gap-2 pb-4 sm:w-auto">
            <input className="input h-9 w-full sm:w-[220px]" placeholder="Search actor, case, detail" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} aria-label="Search audit" />
            <select className="select h-9 w-full sm:w-[200px]" value={action} onChange={(e) => { setAction(e.target.value); setLimit(PAGE); }} aria-label="Filter by action">
              <option value="all">All actions</option>{actions.map((a) => <option key={a}>{a}</option>)}
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>#</th><th>Time</th><th>Actor</th><th>Action</th><th>Entity</th><th>Detail</th><th>Hash</th></tr></thead>
            <tbody>
              {rows.slice(0, limit).map((a) => (
                <tr key={a.seq} className={cx(result?.brokenAt === a.seq && 'sel')}>
                  <td className="mono t3">{a.seq}</td>
                  <td className="mono t2 whitespace-nowrap text-[12px]">{fmtDateTime(a.ts)}</td>
                  <td className="whitespace-nowrap"><div className="text-[12.5px]">{a.actor}</div><div className="t3 text-[11px]">{a.role}</div></td>
                  <td><span className={cx('chip mono h-[20px] text-[10.5px]', /CLOSED|APPROVED/.test(a.action) ? 'chip-accent' : /ALERT|BLOCK/.test(a.action) ? 'chip-high' : /PII|CONFIG|TAMPER/.test(a.action) ? 'chip-med' : '')}>{a.action}</span></td>
                  <td className="mono text-[12px]">{a.entity.startsWith('VT') ? <button className="c-accent hover:underline" onClick={() => navigate(`/cases/${a.entity}`)}>{a.entity}</button> : a.entity}</td>
                  <td className="t2 max-w-[380px] text-[12.5px]">{a.detail}</td>
                  <td className="mono t3 whitespace-nowrap text-[11px]" title={`hash ${a.hash}\nprev ${a.prevHash}`}><LuHash className="mr-1 inline" />{a.hash.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length > limit && <div className="p-4 text-center"><button className="btn" onClick={() => setLimit(limit + PAGE * 2)}>Show more ({rows.length - limit} remaining)</button></div>}
      </Card>
    </div>
  );
}
