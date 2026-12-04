import { LuPrinter, LuFileText, LuArrowRight, LuArrowLeft } from 'react-icons/lu';
import { RULE_BY_ID } from '../../engine/rules';
import { TYPOLOGY_LABEL, type Typology } from '../../engine/types';
import { DAY } from '../../engine/rng';
import { OUTCOME_LABEL, STATUS_LABEL, userById } from '../platform';
import { caseAlerts, caseTimeline, kpis } from '../selectors';
import { navigate, useNow, usePath, usePlatform } from '../store';
import { Card, cx, Empty, fmtDateTime, gbp, Link, PageHeader, pct, SectionTitle } from '../ui/kit';
import { privacyText } from './Case';

export function ReportsPage() {
  const path = usePath();
  const caseId = new URLSearchParams(path.split('?')[1] ?? '').get('case');
  return caseId ? <CasePack id={caseId} /> : <ReportsHome />;
}

function ReportsHome() {
  const p = usePlatform();
  const now = useNow(30000);
  const k = kpis(p, now);
  const day = [...p.alerts.values()].filter((a) => a.ts >= now - DAY);
  const closed24 = [...p.cases.values()].filter((c) => c.closedAt && c.closedAt >= now - DAY);
  const ruleCounts = new Map<string, number>();
  day.forEach((a) => a.fired.forEach((f) => ruleCounts.set(f.id, (ruleCounts.get(f.id) ?? 0) + 1)));
  const topRules = [...ruleCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const typ = new Map<Typology, number>();
  day.forEach((a) => typ.set(a.typology, (typ.get(a.typology) ?? 0) + 1));
  const sars = [...p.cases.values()].filter((c) => c.sar).sort((a, b) => (b.sar!.draftedAt) - (a.sar!.draftedAt));
  const amlSars = p.policyChecks.filter((x) => x.sar).sort((a, b) => b.sar!.draftedAt - a.sar!.draftedAt);
  return (
    <div>
      <PageHeader eyebrow="Govern" title="Reports and SARs" sub="Daily operations summary for the fraud committee, the SAR register, and printable case packs." right={<button className="btn btn-primary no-print" onClick={() => window.print()}><LuPrinter /> Print or save PDF</button>} />
      <Card className="mb-4">
        <SectionTitle title={`Daily operations summary · ${new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`} sub="Last 24 hours, generated from live case data" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {([
            ['Payments scored', k.paymentsScored24h.toLocaleString('en-GB')], ['Alerts raised', String(day.length)], ['Cases closed', String(closed24.length)], ['Open now', String(k.open)],
            ['Money held now', gbp(k.heldNow)], ['Protected, 30 days', gbp(k.protected30)], ['Median decision', `${Math.round(k.medianDecisionMin)} min`], ['Genuine disturbed, 7 days', `${k.disturbed7.toFixed(0)} in 10k`],
          ] as [string, string][]).map(([l, v]) => <div key={l}><div className="t3 text-[11.5px]">{l}</div><div className="mono mt-0.5 text-[18px] font-semibold">{v}</div></div>)}
        </div>
        <div className="mt-6 grid gap-6 md:grid-cols-3">
          <div>
            <div className="label mb-2">Outcomes, 24 hours</div>
            {(['fraud_confirmed', 'mule_restricted', 'genuine'] as const).map((o) => <div key={o} className="flex justify-between border-b py-1.5 text-[13px] hairline"><span className="t2">{OUTCOME_LABEL[o]}</span><span className="mono">{closed24.filter((c) => c.outcome === o).length}</span></div>)}
          </div>
          <div>
            <div className="label mb-2">Alerts by typology</div>
            {[...typ.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => <div key={t} className="flex justify-between border-b py-1.5 text-[13px] hairline"><span className="t2">{TYPOLOGY_LABEL[t]}</span><span className="mono">{n}</span></div>)}
            {!typ.size && <p className="t3 text-[13px]">No alerts in 24 hours.</p>}
          </div>
          <div>
            <div className="label mb-2">Rules firing most</div>
            {topRules.map(([id, n]) => <div key={id} className="flex justify-between gap-3 border-b py-1.5 text-[13px] hairline"><span className="t2 truncate"><span className="mono">{id}</span> {RULE_BY_ID.get(id)?.name}</span><span className="mono">{n}</span></div>)}
          </div>
        </div>
        <p className="t3 mt-5 text-[12px]">Detection on the labelled set over 30 days: {pct(k.recall30, 0)} of fraud payments and {pct(k.valueRecall30, 0)} of fraud value flagged. Rule set v{p.config.version}.</p>
      </Card>
      <Card pad={false}>
        <div className="px-5 pt-5"><SectionTitle title="SAR register" sub={`${sars.length + amlSars.length} reports · ${sars.filter((s) => s.sar!.status === 'draft').length + amlSars.filter((s) => s.sar!.status === 'draft').length} drafts awaiting the nominated officer`} /></div>
        {amlSars.length > 0 && (
          <div className="overflow-x-auto"><table className="table">
            <thead><tr><th>AML check</th><th>Business customer</th><th>Source</th><th>Status</th><th>Drafted</th><th /></tr></thead>
            <tbody>
              {amlSars.map((x) => (
                <tr key={x.id} className="row" onClick={() => navigate(`/policy?check=${x.id}`)}>
                  <td className="mono">{x.id}</td><td>{x.customer}</td><td className="t2">AML incident review</td>
                  <td><span className={cx('chip', x.sar!.status === 'approved' ? 'chip-low' : 'chip-med')}>{x.sar!.status}</span></td>
                  <td className="t2 text-[12px]">{fmtDateTime(x.sar!.draftedAt)} · {userById(x.sar!.draftedBy)?.name}</td>
                  <td className="text-right"><LuArrowRight className="t3 inline" /></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {sars.length + amlSars.length === 0 ? <Empty icon={<LuFileText />} title="No SARs yet" sub="Confirm fraud on a case, then draft a SAR from its decision panel." /> : (
          <div className="overflow-x-auto"><table className="table">
            <thead><tr><th>Case</th><th>Customer</th><th>Typology</th><th>Outcome</th><th>Status</th><th>Drafted</th><th /></tr></thead>
            <tbody>
              {sars.slice(0, 30).map((c) => (
                <tr key={c.id} className="row" onClick={() => navigate(`/reports?case=${c.id}`)}>
                  <td className="mono">{c.id}</td><td>{p.customer(c.customerId).name.split(' ')[0]} {p.customer(c.customerId).name.split(' ')[1]?.[0]}.</td>
                  <td className="t2">{TYPOLOGY_LABEL[c.typology]}</td><td className="t2">{OUTCOME_LABEL[c.outcome!]}</td>
                  <td><span className={cx('chip', c.sar!.status === 'approved' ? 'chip-low' : 'chip-med')}>{c.sar!.status}</span></td>
                  <td className="t2 text-[12px]">{fmtDateTime(c.sar!.draftedAt)} · {userById(c.sar!.draftedBy)?.name}</td>
                  <td className="text-right"><LuArrowRight className="t3 inline" /></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Card>
    </div>
  );
}

function CasePack({ id }: { id: string }) {
  const p = usePlatform();
  const c = p.cases.get(id);
  if (!c) return <Card><Empty icon={<LuFileText />} title={`Case ${id} not found`} /></Card>;
  const alerts = caseAlerts(p, c);
  const cust = p.customer(c.customerId);
  const tl = caseTimeline(p, c).slice(0, 18);
  const copilot = p.copilot(c);
  return (
    <div className="mx-auto max-w-[900px]">
      <div className="no-print mb-4 flex items-center justify-between">
        <Link to="/reports" className="t2 flex items-center gap-1.5 text-[13px] hover:underline"><LuArrowLeft /> Reports</Link>
        <div className="flex gap-2"><button className="btn" onClick={() => navigate(`/cases/${c.id}`)}>Open case</button><button className="btn btn-primary" onClick={() => window.print()}><LuPrinter /> Print or save PDF</button></div>
      </div>
      <Card className="space-y-6">
        <div className="flex items-start justify-between border-b pb-4 hairline">
          <div><div className="c-accent text-[11px] font-semibold uppercase tracking-[.14em]">KovaRisk case pack · Confidential</div><h1 className="mono mt-1 text-[26px] font-semibold">{c.id}</h1><div className="t2 text-[13px]">{TYPOLOGY_LABEL[c.typology]} · {c.status === 'closed' ? OUTCOME_LABEL[c.outcome!] : STATUS_LABEL[c.status]} · score {c.score}</div></div>
          <div className="t3 text-right text-[12px] leading-5">Generated {fmtDateTime(Date.now())}<br />Larkfield Bank (fictional)<br />Rule set v{p.config.version}</div>
        </div>
        <section>
          <h2 className="label mb-2">Customer</h2>
          <p className="text-[13.5px]">{cust.name} · {cust.segment === 'business' ? 'Business' : cust.ageBand} · {cust.city} · customer since {new Date(cust.joinedAt).getFullYear()} · ID {cust.id}</p>
        </section>
        <section>
          <h2 className="label mb-2">Payments</h2>
          <div className="overflow-x-auto"><table className="table"><thead><tr><th>Alert</th><th>Time</th><th>Payee</th><th className="text-right">Amount</th><th>Score</th><th>Status</th></tr></thead>
            <tbody>{alerts.map((a) => <tr key={a.id}><td className="mono">{a.id}</td><td className="text-[12px]">{fmtDateTime(a.ts)}</td><td>{a.payeeName}</td><td className="mono text-right">{gbp(a.amount, 2)}</td><td className="mono">{a.score}</td><td>{a.status}</td></tr>)}</tbody></table></div>
        </section>
        <section>
          <h2 className="label mb-2">Grounds</h2>
          <ul className="list-disc space-y-1 pl-5 text-[13px] leading-6">{[...new Map(alerts.flatMap((a) => a.fired).map((f) => [f.id, f])).values()].map((f) => <li key={f.id}><span className="mono">{f.id}</span> {f.reason}</li>)}</ul>
        </section>
        <section>
          <h2 className="label mb-2">Investigator summary (copilot draft)</h2>
          <pre className="prose-pre">{privacyText(p, c, copilot.summary)}</pre>
        </section>
        <section>
          <h2 className="label mb-2">Timeline (latest 18 events)</h2>
          <div className="overflow-x-auto"><table className="table"><tbody>{tl.map((t, i) => <tr key={i}><td className="mono whitespace-nowrap text-[12px]">{fmtDateTime(t.ts)}</td><td className="text-[12.5px]">{t.title}{t.detail && <span className="t3"> · {t.detail}</span>}</td></tr>)}</tbody></table></div>
        </section>
        {c.sar && <section><h2 className="label mb-2">SAR narrative ({c.sar.status})</h2><pre className="prose-pre">{privacyText(p, c, c.sar.text)}</pre></section>}
        <p className="t3 border-t pt-3 text-[11px] hairline">Synthetic research data. Generated by KovaRisk. © 2026 KovaRisk Global. All rights reserved. Every decision referenced here is recorded in the hash chained audit log.</p>
      </Card>
    </div>
  );
}
