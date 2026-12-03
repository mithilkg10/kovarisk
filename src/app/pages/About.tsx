import { LuArrowRight, LuGithub } from 'react-icons/lu';
import { RULES } from '../../engine/rules';
import { navigate, usePlatform } from '../store';
import { Card, PageHeader, SectionTitle } from '../ui/kit';

import { FEATURE_COUNT } from '../../engine/features';

const BRIEF: [string, string, string][] = [
  ['Unified triage dashboard for fraud investigators', 'Command centre and alert queue with SLA timers, saved views, bulk assignment and keyboard navigation', '/queue'],
  ['Pulls together multi source transaction and interaction signals', 'Case timeline merges payments, money in, app sessions, device and SIM events, payee changes and contact centre notes', '/queue'],
  ['Flags high risk anomalies', `${RULES.length} weighted rules over point in time features, scored 0 to 100 and banded`, '/rules'],
  ['Explainable reasoning', 'Every alert shows each fired rule, its weight, its share of the score, the plain English reason and the raw evidence', '/queue'],
  ['Routes edge cases for human judgement', 'Medium band goes to a human after an in app check; high band is held; four eyes approval above £10,000', '/queue'],
  ['Keeps genuine customer journeys smooth', 'Trust credits for established payees and devices; customer app shows the three outcomes', '/simulator'],
  ['Watch out: privacy', 'Personal data masked by default, reveal needs a reason and is audited, synthetic data only', '/audit'],
  ['Watch out: false positives', 'Threshold studio plots fraud caught against genuine payments disturbed before publishing', '/rules'],
  ['Watch out: bias', 'Interruption rate by age band, region and tenure with a 1.25x warning; protected traits never used as inputs', '/fairness'],
  ['Watch out: decisions that need human judgement', 'The engine never closes a case. Copilot drafts text only. Every decision needs a reason code', '/audit'],
  ['Beyond the brief: AML compliance', 'Checks a business customer\'s AML policy against MLR 2017, compares declared activity with the account, and shows which rules were missed and the fix', '/policy'],
];

const LAYERS: [string, string][] = [
  ['DataSource adapter', 'Maps your tables into the BankSnapshot shape. Synthetic generator here; JSON or API adapter in production.'],
  ['Feature store', `Indexes records and computes ${FEATURE_COUNT} point in time features per payment, using only data from before it.`],
  ['Rules and scoring', 'Pure functions of features and config. Weights, switches and thresholds are data, so tuning needs no deploy.'],
  ['Platform', 'Alerts, cases, decisions, watchlist, four eyes and the hash chained audit log. Role checks live here.'],
  ['Interface', 'Reads only through selectors. Swap the DataSource and every screen shows the new bank, consistently.'],
];

export function AboutPage() {
  const p = usePlatform();
  const s = p.gen.snapshot;
  const counts: [string, number][] = [['Customers', s.customers.length], ['Accounts', s.accounts.length], ['Payees', s.payees.length], ['Transactions', s.transactions.length], ['App sessions', s.sessions.length], ['Security events', s.events.length], ['Contact notes', s.contacts.length], ['Scored payments', p.records.length]];
  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader eyebrow="How it works" title="One engine, every screen" sub="KovaRisk is a financial crime triage and AML compliance platform. It scores each outbound payment with rules an investigator can read, holds or questions only when the evidence says so, checks business customers' AML policies against the Money Laundering Regulations 2017, and leaves every decision to a person." right={p.loggedIn ? undefined : <button className="btn btn-primary" onClick={() => navigate('/login')}>Open the demo <LuArrowRight /></button>} />

      <Card className="mb-4">
        <SectionTitle title="Architecture" sub="Data flows one way; each layer only talks to the one below" />
        <div className="grid gap-3 md:grid-cols-5">
          {LAYERS.map(([t, d], i) => (
            <div key={t} className="relative rounded-xl border p-4 hairline" style={{ background: i === 2 ? 'color-mix(in srgb, var(--accent) 10%, transparent)' : 'var(--panel)', borderColor: i === 2 ? 'color-mix(in srgb, var(--accent) 40%, transparent)' : undefined }}>
              <div className="mono t3 text-[11px]">0{i + 1}</div>
              <div className="mt-1 text-[14px] font-semibold">{t}</div>
              <p className="t2 mt-1.5 text-[12.5px] leading-5">{d}</p>
              {i < LAYERS.length - 1 && <LuArrowRight className="t3 absolute -right-[13px] top-1/2 z-10 hidden -translate-y-1/2 md:block" />}
            </div>
          ))}
        </div>
      </Card>

      <div className="mb-4 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <SectionTitle title="Plugging it into a real bank" sub="The interface never touches data directly; it goes through this contract" />
          <pre className="mono overflow-x-auto rounded-xl border p-4 text-[12px] leading-6 hairline" style={{ background: 'var(--bg)' }}>{`interface DataSource {
  name: string;
  load(): BankSnapshot | Promise<BankSnapshot>;
}

const snapshot = await new JsonDataSource('/api/snapshot').load();
const engine = createEngine(snapshot, publishedConfig);

// for each new record from your event stream
engine.ingest({ transactions: [tx], sessions: [s] });

// before releasing an outbound payment
const { features, result } = engine.evaluate(tx, watchlist);
if (result.band === 'high') holdPayment(tx);`}</pre>
          <p className="t3 mt-3 text-[12.5px] leading-5">Ground truth labels sit in a separate map that only the measurement code reads, so the scores on screen cannot leak the answer.</p>
        </Card>
        <Card>
          <SectionTitle title="Live data in this tab" sub="Generated from a fixed seed, so every visitor sees the same bank" />
          <div className="grid grid-cols-2 gap-3">
            {counts.map(([k, v]) => <div key={k} className="rounded-xl border p-3 hairline"><div className="mono text-[18px] font-semibold">{v.toLocaleString('en-GB')}</div><div className="t3 text-[11.5px]">{k}</div></div>)}
          </div>
        </Card>
      </div>

      <Card pad={false} className="mb-4">
        <div className="px-5 pt-5"><SectionTitle title="NatWest Venture Banking challenge 10, line by line" sub="Fighting financial crime without disrupting customers" /></div>
        <div className="overflow-x-auto"><table className="table">
          <thead><tr><th>The brief asks for</th><th>KovaRisk</th><th /></tr></thead>
          <tbody>
            {BRIEF.map(([a, b, to]) => (
              <tr key={a} className="row" onClick={() => p.loggedIn && navigate(to)}>
                <td className="w-[34%] font-medium">{a}</td><td className="t2">{b}</td><td className="text-right">{p.loggedIn && <LuArrowRight className="t3 inline" />}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <SectionTitle title="Honest limits" />
          <ul className="t2 list-disc space-y-1.5 pl-5 text-[13px] leading-6">
            <li>All data is synthetic. Rule weights were tuned on it and would need recalibration on real data.</li>
            <li>The engine runs in the browser for the demo. In production it sits behind the payment API with a persistent store.</li>
            <li>The copilot uses templates built from case evidence, not a language model, so it cannot invent facts.</li>
            <li>Slow romance and investment scams are caught late; the first small payment usually scores low.</li>
          </ul>
        </Card>
        <Card>
          <SectionTitle title="Built by KovaRisk Global" sub="Team Hexura, University of Warwick" />
          <ul className="space-y-2 text-[13px]">
            <li><span className="font-semibold">Vaibhav Umraval</span> <span className="t3">· Founder and CEO</span></li>
            <li><span className="font-semibold">Mithil K Gowda</span> <span className="t3">· Cofounder and CTO</span></li>
            <li><span className="font-semibold">Akshat</span> <span className="t3">· Head of Research and Testing</span></li>
            <li><span className="font-semibold">Prathamesh Vivekanand Apsingekar</span> <span className="t3">· Customer Research Lead</span></li>
          </ul>
          <p className="t3 mt-4 flex items-center gap-1.5 text-[12px]"><LuGithub /> TypeScript, React 19, Tailwind 4, esbuild. No backend required for the demo.</p>
          <p className="t3 mt-2 text-[12px]">© 2026 KovaRisk Global. All rights reserved.</p>
        </Card>
      </div>
    </div>
  );
}
