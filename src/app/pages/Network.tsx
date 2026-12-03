import { useMemo, useState } from 'react';
import { LuArrowRight } from 'react-icons/lu';
import { network, networkHeight, type NetNode } from '../selectors';
import { navigate, usePlatform } from '../store';
import { Card, cx, gbp, maskName, PageHeader, SectionTitle } from '../ui/kit';

const KIND: Record<NetNode['kind'], { label: string; color: string }> = {
  customer: { label: 'Larkfield customer who paid', color: 'var(--accent-2)' },
  mule: { label: 'Larkfield account receiving from many', color: '#f59e0b' },
  external: { label: 'External account', color: 'var(--text-3)' },
  cashout: { label: 'Cash out (exchange or EMI)', color: 'var(--high)' },
};

export function NetworkPage() {
  const p = usePlatform();
  const g = network(p);
  const [sel, setSel] = useState<NetNode | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const idx = useMemo(() => new Map(g.nodes.map((n) => [n.id, n])), [g]);
  const neighbours = useMemo(() => {
    const id = hover ?? sel?.id;
    if (!id) return null;
    const s = new Set([id]);
    for (const e of g.edges) { if (e.from === id) s.add(e.to); if (e.to === id) s.add(e.from); }
    return s;
  }, [hover, sel, g]);
  const selEdges = sel ? g.edges.filter((e) => e.from === sel.id || e.to === sel.id) : [];
  const muleCount = g.nodes.filter((n) => n.kind === 'mule').length;
  const victims = g.nodes.filter((n) => n.kind === 'customer').length;
  const H = networkHeight(g.nodes, g.edges);
  return (
    <div>
      <PageHeader eyebrow="Operate" title="Mule network" sub="Money flows around every alert in this session. Accounts that receive from several unrelated people and forward the money fast show up as hubs." />
      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <Card pad={false} className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b px-5 py-3 hairline">
            {Object.entries(KIND).map(([k, v]) => <span key={k} className="t2 flex items-center gap-2 text-[12px]"><span className="h-2.5 w-2.5 rounded-full" style={{ background: v.color }} />{v.label}</span>)}
            <span className="t2 flex items-center gap-2 text-[12px]"><span className="h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: 'var(--high)' }} />Watchlisted or restricted</span>
          </div>
          <svg viewBox={`0 0 1000 ${H}`} className="w-full" style={{ background: 'radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--accent) 6%, transparent), transparent 70%)' }} role="img" aria-label="Money mule network graph">
            <defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--text-3)" /></marker></defs>
            {g.edges.map((e) => {
              const a = idx.get(e.from)!, b = idx.get(e.to)!;
              const dim = neighbours && !(neighbours.has(e.from) && neighbours.has(e.to));
              const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, rb = 6 + Math.min(10, b.value * 1.4);
              return <line key={`${e.from}${e.to}`} x1={a.x} y1={a.y} x2={b.x - (dx / d) * rb} y2={b.y - (dy / d) * rb} stroke={e.fraud ? 'var(--high)' : 'var(--text-3)'} strokeOpacity={dim ? 0.08 : 0.45} strokeWidth={Math.min(4, 0.8 + e.amount / 6000)} markerEnd="url(#arr)" />;
            })}
            {g.nodes.map((n) => {
              const r = 6 + Math.min(10, n.value * 1.4);
              const dim = neighbours && !neighbours.has(n.id);
              return (
                <g key={n.id} style={{ cursor: 'pointer', opacity: dim ? 0.2 : 1, transition: 'opacity .15s' }} onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)} onClick={() => setSel(n)}>
                  <circle cx={n.x} cy={n.y} r={r + 4} fill="transparent" />
                  <circle cx={n.x} cy={n.y} r={r} fill={KIND[n.kind].color} fillOpacity={n.kind === 'external' ? 0.35 : 0.85} stroke={n.flagged && n.kind !== 'customer' ? 'var(--high)' : sel?.id === n.id ? 'var(--text)' : 'transparent'} strokeWidth="2.5" />
                  {(n.kind === 'mule' || hover === n.id || sel?.id === n.id) && <text x={n.x} y={n.kind === 'mule' ? n.y + r + 14 : n.y - r - 6} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--text)">{n.kind === 'customer' || n.kind === 'mule' ? maskName(n.label) : n.label.slice(0, 22)}</text>}
                </g>
              );
            })}
          </svg>
        </Card>
        <div className="space-y-4">
          <Card>
            <SectionTitle title="At a glance" />
            <div className="grid grid-cols-3 gap-3 text-center">
              <div><div className="mono text-[20px] font-semibold">{g.nodes.length}</div><div className="t3 text-[11px]">accounts</div></div>
              <div><div className="mono c-med text-[20px] font-semibold">{muleCount}</div><div className="t3 text-[11px]">mule hubs</div></div>
              <div><div className="mono c-high text-[20px] font-semibold">{victims}</div><div className="t3 text-[11px]">customers who paid in</div></div>
            </div>
          </Card>
          <Card>
            {!sel ? (
              <p className="t2 text-[13px] leading-6">Hover to highlight a node's links. Click a node to see who it paid, who paid it, and open its case.</p>
            ) : (
              <div>
                <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: KIND[sel.kind].color }} /><span className="t3 text-[12px]">{KIND[sel.kind].label}</span></div>
                <div className="mt-1 text-[16px] font-semibold">{sel.kind === 'customer' || sel.kind === 'mule' ? maskName(sel.label) : sel.label}</div>
                {sel.flagged && sel.kind !== 'customer' && <span className="chip chip-high mt-2">Watchlisted or restricted</span>}
                <div className="mt-4 space-y-2">
                  {selEdges.map((e) => {
                    const other = idx.get(e.from === sel.id ? e.to : e.from)!;
                    const outbound = e.from === sel.id;
                    return (
                      <div key={e.from + e.to} className="flex items-center gap-2 text-[12.5px]">
                        <span className={cx('chip h-[19px]', outbound ? 'chip-high' : 'chip-info')}>{outbound ? 'sent' : 'received'}</span>
                        <span className="flex-1 truncate">{other.kind === 'customer' || other.kind === 'mule' ? maskName(other.label) : other.label}</span>
                        <span className="mono t2">{gbp(e.amount)}</span>
                      </div>
                    );
                  })}
                </div>
                {sel.caseId && <button className="btn btn-primary mt-4 w-full" onClick={() => navigate(`/cases/${sel.caseId}`)}>Open {sel.caseId} <LuArrowRight /></button>}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
