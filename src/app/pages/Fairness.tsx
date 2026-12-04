import { useMemo, useState } from 'react';
import { LuTriangleAlert, LuCircleCheck } from 'react-icons/lu';
import { confusionAt, fairness, type FairnessDimension } from '../../engine/metrics';
import { RULES } from '../../engine/rules';
import type { TruthLabel } from '../../engine/types';
import { liveScores } from '../selectors';
import { usePlatform } from '../store';
import { HBar } from '../ui/charts';
import { Card, cx, PageHeader, pct, SectionTitle, Tabs } from '../ui/kit';

const SCEN_LABEL: Record<TruthLabel['scenario'], string> = {
  safe_account: 'Safe account impersonation', account_takeover: 'Account takeover', mule: 'Mule pass through',
  romance_investment: 'Romance or investment', invoice_redirection: 'Invoice redirection', genuine_unusual: 'Genuine but unusual', background: 'Everyday payments',
};

const MIN_FLAGGED = 10;

export function FairnessPage() {
  const p = usePlatform();
  const [dim, setDim] = useState<FairnessDimension>('ageBand');
  const records = p.labelled();
  const scores = liveScores(p);
  const fx = useMemo(() => fairness(records, p.config, p.engine.store.customers, dim, scores), [p.version, dim]);
  const c = useMemo(() => confusionAt(records, p.config, p.config.mediumAt, scores), [p.version]);
  const byScenario = useMemo(() => {
    const m = new Map<TruthLabel['scenario'], { n: number; flagged: number; held: number }>();
    for (const r of records) {
      const k = r.truth!.scenario;
      const row = m.get(k) ?? { n: 0, flagged: 0, held: 0 };
      row.n++;
      const s = scores.get(r.txId) ?? 0;
      if (s >= p.config.mediumAt) row.flagged++;
      if (s >= p.config.highAt) row.held++;
      m.set(k, row);
    }
    return [...m.entries()].sort((a, b) => (a[0] === 'background' ? 1 : b[0] === 'background' ? -1 : 0));
  }, [p.version]);
  const maxFpr = Math.max(...fx.rows.map((r) => r.fpr), fx.overallFpr * 1.3, 0.001);
  // A group is only flagged when at least MIN_FLAGGED genuine payments were interrupted; smaller counts move too much by chance.
  const warnings = fx.rows.filter((r) => r.warn && r.flaggedGenuine >= MIN_FLAGGED);

  return (
    <div>
      <PageHeader eyebrow="Govern" title="Fairness and quality" sub={`Measured live on ${records.length.toLocaleString('en-GB')} labelled payments with rule set v${p.config.version}. Age, region and tenure are never used as inputs; they are only used here to check outcomes.`} />
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <Card>
          <SectionTitle title="Who gets interrupted" sub="Share of genuine payments that triggered a scam check or hold, by group" right={<Tabs<FairnessDimension> value={dim} onChange={setDim} tabs={[{ id: 'ageBand', label: 'Age band' }, { id: 'region', label: 'Region' }, { id: 'tenure', label: 'Tenure' }]} />} />
          <div className={cx('mb-4 flex items-start gap-3 rounded-xl border p-3 text-[13px] leading-5', warnings.length ? '' : 'hairline')} style={{ borderColor: warnings.length ? 'color-mix(in srgb, var(--med) 40%, transparent)' : undefined, background: warnings.length ? 'color-mix(in srgb, var(--med) 8%, transparent)' : 'color-mix(in srgb, var(--low) 6%, transparent)' }}>
            {warnings.length ? <LuTriangleAlert className="c-med mt-0.5 flex-none" /> : <LuCircleCheck className="c-low mt-0.5 flex-none" />}
            <span>{warnings.length ? <><b>{warnings.map((w) => w.group).join(', ')}</b> {warnings.length > 1 ? 'are' : 'is'} interrupted more than 1.25 times the overall rate. Review which rules drive it before the next publish.</> : 'No group is interrupted more than 1.25 times the overall rate (groups with at least 40 genuine payments).'}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Group</th><th className="text-right">Genuine payments</th><th className="text-right">Interrupted</th><th className="w-[30%]">Rate</th><th className="text-right">vs overall</th><th className="text-right">Fraud flagged</th></tr></thead>
              <tbody>
                {fx.rows.map((r) => (
                  <tr key={r.group}>
                    <td className="font-medium">{r.group}{r.warn && r.flaggedGenuine >= MIN_FLAGGED && <span className="chip chip-med ml-2 h-[18px] text-[10px]">review</span>}{r.warn && r.flaggedGenuine < MIN_FLAGGED && <span className="chip ml-2 h-[18px] text-[10px]" title={`Only ${r.flaggedGenuine} interruptions: too few to judge`}>small sample</span>}</td>
                    <td className="mono tnum text-right">{r.genuine}</td>
                    <td className="mono tnum text-right">{r.flaggedGenuine}</td>
                    <td><HBar value={r.fpr} max={maxFpr} color={r.warn ? 'var(--med)' : 'var(--accent)'} label={pct(r.fpr, 2)} /></td>
                    <td className={cx('mono tnum text-right', r.ratioToOverall > 1.25 ? 'c-med' : 't2')}>{r.ratioToOverall.toFixed(2)}x</td>
                    <td className="mono tnum text-right">{r.fraud ? `${pct(r.recall, 0)} of ${r.fraud}` : <span className="t3">none</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="t3 mt-3 text-[12px]">Overall genuine interruption rate {pct(fx.overallFpr, 2)}, last 30 days. Groups are flagged only with {MIN_FLAGGED} or more interruptions.{dim === 'ageBand' ? ' Older customers are targeted more by impersonation scams, so some difference is expected; the point is to see it and decide, not to hide it.' : ''}</p>
        </Card>
        <div className="space-y-4">
          <Card>
            <SectionTitle title="Confusion matrix" sub={`At the medium threshold of ${p.config.mediumAt}`} />
            <div className="grid grid-cols-2 gap-2 text-center">
              <Cell label="Fraud flagged" value={c.tp} tone="low" />
              <Cell label="Fraud missed" value={c.fn} tone="high" />
              <Cell label="Genuine flagged" value={c.fp} tone="med" />
              <Cell label="Genuine passed" value={c.tn} />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[12px]">
              <div><div className="mono text-[16px] font-semibold">{pct(c.recall, 0)}</div><div className="t3">recall</div></div>
              <div><div className="mono text-[16px] font-semibold">{pct(c.precision, 0)}</div><div className="t3">precision</div></div>
              <div><div className="mono text-[16px] font-semibold">{pct(c.fpr, 2)}</div><div className="t3">false positive</div></div>
            </div>
          </Card>
          <Card>
            <SectionTitle title="Model card" />
            <dl className="space-y-2 text-[12.5px] leading-5">
              {[
                ['Purpose', 'Triage outbound Faster Payments for scam, takeover and mule risk before release.'],
                ['Method', `${RULES.length} weighted, explainable rules on point in time features; saturating score 0 to 100.`],
                ['Inputs not used', 'Age, gender, ethnicity, region, nationality. Monitored only.'],
                ['Human oversight', 'Engine holds or asks; only a person can close a case. Four eyes above the limit.'],
                ['Known limits', 'Early payments in slow romance scams score low. Synthetic data; real calibration needed.'],
                ['Owner', `Eleanor Price, Financial Crime Lead · v${p.config.version}`],
              ].map(([k, v]) => <div key={k}><dt className="t3 text-[11px] font-semibold uppercase tracking-wider">{k}</dt><dd className="t2">{v}</dd></div>)}
            </dl>
          </Card>
        </div>
      </div>
      <Card className="mt-4">
        <SectionTitle title="Detection by scenario" sub="Ground truth scenario against what the engine did, last 30 days" />
        <div className="grid gap-x-8 gap-y-3 md:grid-cols-2">
          {byScenario.map(([k, r]) => {
            const fraud = k !== 'genuine_unusual' && k !== 'background';
            return (
              <div key={k}>
                <div className="mb-1 flex items-baseline justify-between text-[13px]"><span className="font-medium">{SCEN_LABEL[k]}</span><span className="mono t2 text-[12px]">{r.flagged} of {r.n} flagged · {r.held} held</span></div>
                <HBar value={r.flagged} max={r.n} color={fraud ? 'var(--accent)' : 'var(--med)'} label={pct(r.flagged / r.n, 0)} />
              </div>
            );
          })}
        </div>
        <p className="t3 mt-4 text-[12px]">For fraud scenarios a higher bar is better. For genuine and everyday payments a lower bar is better: it is the friction customers feel.</p>
      </Card>
    </div>
  );
}

function Cell({ label, value, tone }: { label: string; value: number; tone?: 'low' | 'high' | 'med' }) {
  return (
    <div className="rounded-xl border p-3 hairline" style={{ background: tone ? `color-mix(in srgb, var(--${tone}) 8%, transparent)` : 'var(--panel)' }}>
      <div className={cx('mono text-[22px] font-semibold', tone && `c-${tone}`)}>{value.toLocaleString('en-GB')}</div>
      <div className="t3 text-[11.5px]">{label}</div>
    </div>
  );
}
