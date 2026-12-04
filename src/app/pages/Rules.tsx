import { useMemo, useState } from 'react';
import { LuRotateCcw, LuUpload, LuLock } from 'react-icons/lu';
import { confusionAt, ruleStats, scoreAll, thresholdCurve } from '../../engine/metrics';
import { RULES, type RuleCategory } from '../../engine/rules';
import type { EngineConfig } from '../../engine/scoring';
import { act, usePlatform } from '../store';
import { TradeoffChart } from '../ui/charts';
import { Card, cx, fmtDateTime, gbp, Modal, PageHeader, pct, SectionTitle, Switch } from '../ui/kit';

const CATS: RuleCategory[] = ['Payment', 'Payee', 'Session', 'Behaviour', 'Contact', 'Network', 'Trust'];

export function RulesPage() {
  const p = usePlatform();
  const [draft, setDraft] = useState<EngineConfig>(() => structuredClone(p.config));
  const [cat, setCat] = useState<RuleCategory | 'all'>('all');
  const records = p.labelled();
  const [ask, setAsk] = useState<null | { kind: 'publish' } | { kind: 'rollback'; version: number }>(null);
  const [reason, setReason] = useState('');
  const key = JSON.stringify([draft.weights, draft.enabled, draft.mediumAt, draft.highAt, p.version]);

  const { cur, nxt, curve, stats, perDayCur, perDayNxt } = useMemo(() => {
    const days = Math.max(1, (p.now() - p.evalStart) / 86400000);
    const sNow = scoreAll(records, p.config);
    const sDraft = scoreAll(records, draft);
    const cur = confusionAt(records, p.config, p.config.mediumAt, sNow);
    const nxt = confusionAt(records, draft, draft.mediumAt, sDraft);
    return {
      cur, nxt,
      curve: thresholdCurve(records, draft),
      stats: new Map(ruleStats(records, draft).map((r) => [r.id, r])),
      perDayCur: (cur.tp + cur.fp) / days,
      perDayNxt: (nxt.tp + nxt.fp) / days,
    };
  }, [key]);

  const changes = RULES.filter((r) => draft.weights[r.id] !== p.config.weights[r.id] || draft.enabled[r.id] !== p.config.enabled[r.id]);
  const thresholdChanged = draft.mediumAt !== p.config.mediumAt || draft.highAt !== p.config.highAt;
  const dirty = changes.length > 0 || thresholdChanged;
  const summary = [
    thresholdChanged && `thresholds ${draft.mediumAt}/${draft.highAt}`,
    ...changes.map((r) => (draft.enabled[r.id] !== p.config.enabled[r.id] ? `${r.id} ${draft.enabled[r.id] ? 'on' : 'off'}` : `${r.id} weight ${p.config.weights[r.id]} to ${draft.weights[r.id]}`)),
  ].filter(Boolean).join(', ');
  const isLead = p.user.role === 'LEAD';
  const delta = (a: number, b: number, goodUp: boolean, fmt: (n: number) => string) => {
    const d = b - a;
    if (Math.abs(d) < 1e-9) return <span className="t3">no change</span>;
    const good = goodUp ? d > 0 : d < 0;
    return <span className={good ? 'c-low' : 'c-high'}>{d > 0 ? '+' : ''}{fmt(d)}</span>;
  };
  const metricRows: [string, number, number, boolean, (n: number) => string][] = [
    ['Fraud payments flagged', cur.recall, nxt.recall, true, (n) => pct(n, 1)],
    ['Fraud value flagged', cur.valueRecall, nxt.valueRecall, true, (n) => pct(n, 1)],
    ['Alert precision', cur.precision, nxt.precision, true, (n) => pct(n, 1)],
    ['Genuine disturbed per 10k', cur.disturbedPer10k, nxt.disturbedPer10k, false, (n) => n.toFixed(1)],
    ['Alerts per day', perDayCur, perDayNxt, false, (n) => n.toFixed(1)],
  ];
  const shown = RULES.filter((r) => cat === 'all' || r.category === cat);

  return (
    <div>
      <PageHeader eyebrow="Govern" title="Rules studio" sub={`Tune weights and thresholds, see the effect on ${records.length.toLocaleString('en-GB')} labelled payments from the last 30 days before anything goes live. Publishing scores every open alert again and is logged.`}
        right={<><button className="btn" disabled={!dirty} onClick={() => setDraft(structuredClone(p.config))}><LuRotateCcw /> Reset draft</button>
          <button className="btn btn-primary" disabled={!dirty} onClick={() => { setReason(''); setAsk({ kind: 'publish' }); }}>{isLead ? <LuUpload /> : <LuLock />} Publish v{p.config.version + 1}</button></>} />
      {!isLead && <div className="card mb-4 flex items-center gap-3 p-3 text-[13px]"><LuLock className="c-med" /><span className="t2">You can explore a draft freely. Publishing needs the Financial Crime Lead role (switch in the top right). The check runs in the platform, not just this button.</span></div>}

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card>
          <SectionTitle title="Fraud caught against customers disturbed" sub="Draft rule set across every threshold. Click the chart to move the medium threshold." right={<div className="flex gap-4 text-[12px]"><span className="flex items-center gap-1.5"><span className="h-0.5 w-4" style={{ background: 'var(--accent-2)' }} />Fraud flagged</span><span className="flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dashed" style={{ borderColor: 'var(--med)' }} />Genuine per 10k</span></div>} />
          <TradeoffChart points={curve} current={draft.mediumAt} onPick={(t) => setDraft({ ...draft, mediumAt: t, highAt: Math.max(t + 5, draft.highAt) })} />
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <Slider label="Medium threshold" sub="Customer sees a scam check; alert goes to a human" value={draft.mediumAt} min={15} max={85} onChange={(v) => setDraft({ ...draft, mediumAt: v, highAt: Math.max(v + 5, draft.highAt) })} />
            <Slider label="High threshold" sub="Payment is held before it leaves" value={draft.highAt} min={Math.max(30, draft.mediumAt + 5)} max={98} onChange={(v) => setDraft({ ...draft, highAt: v })} />
          </div>
        </Card>
        <Card>
          <SectionTitle title="Impact of this draft" sub="Measured against ground truth labels" />
          <table className="w-full text-[13px]">
            <thead><tr className="t3 text-left text-[11px] uppercase tracking-wider"><th className="pb-2 font-semibold">Metric</th><th className="pb-2 text-right font-semibold">Live v{p.config.version}</th><th className="pb-2 text-right font-semibold">Draft</th><th className="pb-2 text-right font-semibold">Change</th></tr></thead>
            <tbody>
              {metricRows.map(([l, a, b, up, f]) => (
                <tr key={l} className="border-t hairline"><td className="t2 py-2.5">{l}</td><td className="mono py-2.5 text-right">{f(a)}</td><td className="mono py-2.5 text-right font-semibold">{f(b)}</td><td className="mono py-2.5 text-right text-[12px]">{delta(a, b, up, f)}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="t3 mt-3 text-[12px] leading-5">Fraud value flagged under draft: {gbp(nxt.caughtValue)} of {gbp(nxt.fraudValue)}. {nxt.fn} fraud payments would still go through.</div>
          {dirty && <div className="mono t2 mt-3 rounded-lg border p-2.5 text-[11.5px] leading-5 hairline">{summary}</div>}
        </Card>
      </div>

      <Card pad={false} className="mt-4">
        <div className="flex flex-wrap items-center gap-2 px-5 pt-5">
          <SectionTitle title={`${RULES.length} rules`} sub="Fires, precision and lift are measured on the labelled set with the draft weights" />
          <div className="ml-auto flex flex-wrap gap-1 pb-4">
            {(['all', ...CATS] as const).map((c) => <button key={c} className={cx('tab h-8', cat === c && 'on')} onClick={() => setCat(c)}>{c === 'all' ? 'All' : c}</button>)}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>Rule</th><th>What it checks</th><th className="text-right">Fires</th><th className="text-right">Precision</th><th className="text-right">Lift</th><th className="w-[220px]">Weight</th><th>On</th></tr></thead>
            <tbody>
              {shown.map((r) => {
                const st = stats.get(r.id)!;
                const w = draft.weights[r.id];
                const changed = w !== p.config.weights[r.id] || draft.enabled[r.id] !== p.config.enabled[r.id];
                const trust = r.category === 'Trust';
                return (
                  <tr key={r.id} className={cx(!draft.enabled[r.id] && 'opacity-45')}>
                    <td className="whitespace-nowrap"><span className="mono chip mr-2 h-[20px] px-1.5">{r.id}</span><span className="font-medium">{r.name}</span>{changed && <span className="chip chip-accent ml-2 h-[18px] text-[10px]">edited</span>}</td>
                    <td className="t2 max-w-[340px] text-[12.5px]">{r.description}</td>
                    <td className="mono tnum text-right">{st.fires}</td>
                    <td className="mono tnum text-right">{trust ? <span className="t3">{pct(1 - st.precision, 0)} genuine</span> : pct(st.precision, 0)}</td>
                    <td className={cx('mono tnum text-right', !trust && st.lift > 10 && 'c-accent')}>{trust ? '' : `${st.lift.toFixed(1)}x`}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <input type="range" className="flex-1" min={trust ? -40 : 0} max={trust ? 0 : 40} value={w} aria-label={`${r.id} weight`} onChange={(e) => setDraft({ ...draft, weights: { ...draft.weights, [r.id]: Number(e.target.value) } })} />
                        <span className={cx('mono w-9 text-right text-[12.5px]', trust ? 'c-low' : 'c-high')}>{w > 0 ? `+${w}` : w}</span>
                      </div>
                    </td>
                    <td><Switch label={`${r.id} enabled`} on={draft.enabled[r.id]} onChange={(v) => setDraft({ ...draft, enabled: { ...draft.enabled, [r.id]: v } })} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mt-4">
        <SectionTitle title="Version history" sub="Every published rule set, newest first" />
        <div className="space-y-2">
          {[...p.configHistory].reverse().map((h) => (
            <div key={h.config.version} className="flex flex-wrap items-center gap-3 border-b pb-2 text-[13px] hairline">
              <span className="mono chip chip-accent">v{h.config.version}</span>
              <span className="flex-1">{h.summary}</span>
              <span className="t3 text-[12px]">{h.config.publishedBy} · {fmtDateTime(h.config.publishedAt)}{h.reason ? ` · ${h.reason}` : ''}</span>
              {h.config.version !== p.config.version && isLead && <button className="btn btn-sm" onClick={() => { setReason(''); setAsk({ kind: 'rollback', version: h.config.version }); }}><LuRotateCcw /> Roll back to v{h.config.version}</button>}
              {h.config.version === p.config.version && <span className="chip chip-low">Live</span>}
            </div>
          ))}
        </div>
      </Card>
      <Modal open={!!ask} onClose={() => setAsk(null)} title={ask?.kind === 'rollback' ? `Roll back to v${ask.version}` : `Publish rule set v${p.config.version + 1}`} width={480}>
        <p className="t2 mb-3 text-[13px] leading-5">{ask?.kind === 'rollback' ? `This publishes v${p.config.version + 1} with the settings of v${ask.version}. History is kept; nothing is deleted.` : `${summary || 'No changes'}. Every open alert is scored again with the new rules.`}</p>
        <label className="label mb-1 block" htmlFor="rule-reason">Reason for the change (written to the audit log)</label>
        <textarea id="rule-reason" className="textarea h-[80px] w-full text-[13px]" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: too many genuine house purchases interrupted last week" />
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn" onClick={() => setAsk(null)}>Cancel</button>
          <button className="btn btn-primary" disabled={reason.trim().length < 10} onClick={() => {
            const err = ask?.kind === 'rollback'
              ? act({ type: 'rollback_config', toVersion: ask.version, reason }, `Rolled back to the settings of v${ask.version}`)
              : act({ type: 'publish_config', config: draft, summary: summary || 'No changes', reason }, `Rule set v${p.config.version + 1} published`);
            if (err === null) { setAsk(null); setDraft(structuredClone(p.config)); }
          }}>{ask?.kind === 'rollback' ? 'Roll back' : 'Publish'}</button>
        </div>
      </Modal>
    </div>
  );
}

function Slider({ label, sub, value, min, max, onChange }: { label: string; sub: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="flex items-baseline justify-between"><span className="text-[13px] font-medium">{label}</span><span className="mono c-accent text-[18px] font-semibold">{value}</span></div>
      <input type="range" className="mt-2 w-full" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
      <div className="t3 mt-1 text-[11.5px]">{sub}</div>
    </div>
  );
}
