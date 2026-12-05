import { useMemo, useRef, useState } from 'react';
import { LuFileSearch, LuUpload, LuPlay, LuPrinter, LuCheck, LuPencil, LuQuote, LuTriangleAlert, LuExternalLink, LuBuilding2, LuFileText, LuCopy } from 'react-icons/lu';
import { AREA_LABEL, declaredProfile, OBLIGATIONS, scorePolicy, STATUS_LABEL, topGaps, type ObligationResult, type PolicyStatus } from '../../engine/policy';
import { userById, type PolicyCheck } from '../platform';
import { act, toast, usePath, usePlatform } from '../store';
import { Card, cx, Empty, fmtDateTime, gbp, Modal, PageHeader, SectionTitle } from '../ui/kit';
import { amlSarNarrative, DEMO_CUSTOMER, DEMO_DOC_NAME, DEMO_POLICY, firstBreachWeek, INCIDENT_RULES, OBSERVED_WEEKS, profileDrift } from '../policyDemo';
import { readDocument } from '../docText';

const OB = new Map(OBLIGATIONS.map((o) => [o.id, o]));
const statusChip = (s: PolicyStatus) => (s === 'met' ? 'chip-low' : s === 'partial' ? 'chip-med' : 'chip-high');
const ragColor = (r: 'green' | 'amber' | 'red') => (r === 'green' ? 'var(--low)' : r === 'amber' ? 'var(--med)' : 'var(--high)');
const ragLabel = (r: 'green' | 'amber' | 'red') => (r === 'green' ? 'Green' : r === 'amber' ? 'Amber' : 'Red');

/** Final status of one obligation: the reviewer's decision if there is one, else the engine's. */
const finalStatus = (chk: PolicyCheck, r: ObligationResult) => chk.reviews.get(r.id)?.status ?? r.status;

export function PolicyPage() {
  const p = usePlatform();
  const path = usePath();
  const fromUrl = new URLSearchParams(path.split('?')[1] ?? '').get('check');
  const [selId, setSelId] = useState<string | null>(fromUrl);
  const checks = p.policyChecks;
  const sel = checks.find((c) => c.id === selId) ?? checks[checks.length - 1];
  return (
    <div>
      <PageHeader eyebrow="Govern" title="AML compliance check"
        sub="Regulated business customers, such as gold dealers and crypto firms, must have their own anti money laundering controls. Upload a customer's AML policy and KovaRisk checks it against the Money Laundering Regulations 2017, sentence by sentence, and compares the activity it declared with what the account shows."
        right={sel && <button className="btn btn-primary no-print" onClick={() => window.print()}><LuPrinter /> Evidence pack (print or PDF)</button>} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[380px_minmax(0,1fr)]">
        <div className="no-print min-w-0 space-y-4">
          <NewCheck onDone={(id) => setSelId(id)} />
          <Card>
            <SectionTitle title="Checks this session" sub="Every check and sign off is written to the audit chain" />
            {checks.length === 0 ? <p className="t3 text-[13px]">No checks yet. Load the demo customer and run a check.</p> : (
              <div className="space-y-1.5">
                {[...checks].reverse().map((c) => (
                  <button key={c.id} onClick={() => setSelId(c.id)} className={cx('flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left hairline hover:bg-[var(--panel-hover)]', sel?.id === c.id && 'bg-[var(--panel-hover)]')}>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{c.customer}</span><span className="t3 block truncate text-[11.5px]">{c.id} · {c.docName} · {fmtDateTime(c.at)}</span></span>
                    <span className="mono text-[13px] font-semibold" style={{ color: ragColor(c.output.score.rag) }}>{c.output.score.score}</span>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>
        <div className="min-w-0">{sel ? <Result chk={sel} /> : <Card><Empty icon={<LuFileSearch />} title="Nothing checked yet" sub="Load the demo customer, Ashby Bullion Ltd, and press Run check. Or upload any AML policy as a PDF, Word or text file." /></Card>}</div>
      </div>
    </div>
  );
}

function NewCheck({ onDone }: { onDone: (id: string) => void }) {
  const p = usePlatform();
  const [customer, setCustomer] = useState('');
  const [docName, setDocName] = useState('');
  const [text, setText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const loadDemo = () => { setCustomer(DEMO_CUSTOMER); setDocName(DEMO_DOC_NAME); setText(DEMO_POLICY); };
  const [reading, setReading] = useState(false);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) { toast('The file is larger than 20 MB.', 'error'); return; }
    setReading(true);
    try {
      const t = await readDocument(f);
      setDocName(f.name); setText(t);
      toast(`Read ${t.split(/\s+/).length.toLocaleString('en-GB')} words from ${f.name}. Check the text below, then run the check.`, 'ok');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not read this file.', 'error');
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const run = () => {
    // Account data exists only for the demo customer, so only it gets the declared against actual comparison.
    const out = customer.trim() === DEMO_CUSTOMER ? profileDrift(declaredProfile(text)) : null;
    const drift = out?.flagged ? out.text : undefined;
    const err = act({ type: 'policy_check', customer, docName: docName || 'pasted_text.txt', text, drift }, 'Policy checked');
    if (!err) onDone(p.policyChecks[p.policyChecks.length - 1].id);
  };
  return (
    <Card>
      <SectionTitle title="New check" sub="PDF, Word (.docx), text, or pasted text. The file is read in this browser tab and never uploaded." />
      <button className="btn btn-sm mb-3 w-full" onClick={loadDemo}><LuBuilding2 /> Load demo customer: {DEMO_CUSTOMER}</button>
      <label className="label mb-1 block" htmlFor="pc-cust">Business customer</label>
      <input id="pc-cust" className="input mb-3" placeholder="Customer name" value={customer} onChange={(e) => setCustomer(e.target.value)} />
      <div className="mb-1 flex items-center justify-between"><label className="label" htmlFor="pc-text">AML policy</label><span className="t3 text-[11.5px]">{docName || 'no file'}</span></div>
      <textarea id="pc-text" className="textarea mono h-[180px] w-full text-[11.5px] leading-[17px]" placeholder="Paste the customer's AML policy here, or upload a PDF, Word or text file" value={text} onChange={(e) => { setText(e.target.value); if (!docName) setDocName('pasted_text.txt'); }} />
      <input ref={fileRef} type="file" accept=".pdf,.docx,.txt,.md,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn min-w-[150px] flex-1" disabled={reading} onClick={() => fileRef.current?.click()}><LuUpload /> {reading ? 'Reading…' : <><span className="sm:hidden">Upload file</span><span className="hidden sm:inline">Upload PDF, Word or text</span></>}</button>
        <button className="btn btn-primary min-w-[120px] flex-1" onClick={run} disabled={!text.trim()}><LuPlay /> Run check</button>
      </div>
      <p className="t3 mt-3 text-[11.5px] leading-[17px]">Checks {OBLIGATIONS.length} obligations across six areas. Evidence engine in the browser: each rule needs specific elements in the firm's own words, negated statements do not count, and the same document always gives the same result. Readiness support, not legal advice.</p>
    </Card>
  );
}

function Result({ chk }: { chk: PolicyCheck }) {
  const p = usePlatform();
  const results = chk.output.results;
  const finals = results.map((r) => ({ id: r.id, status: finalStatus(chk, r) }));
  const signed = scorePolicy(finals);
  const engine = chk.output.score;
  const reviewed = chk.reviews.size;
  const counts = (['met', 'partial', 'missing'] as PolicyStatus[]).map((s) => [s, finals.filter((f) => f.status === s).length] as const);
  const gaps = topGaps(results.map((r) => ({ ...r, status: finalStatus(chk, r) })));
  const drift = chk.customer === DEMO_CUSTOMER ? profileDrift(chk.output.profile) : null;
  const [area, setArea] = useState<string>('all');
  const rows = useMemo(() => results.filter((r) => area === 'all' || OB.get(r.id)!.area === area), [chk.id, area, p.version]);
  return (
    <div className="space-y-4">
      <div className="print-only hidden">
        <h1 className="text-[20px] font-semibold">Evidence pack: {chk.customer}</h1>
        <p className="text-[12px]">Check {chk.id} · {chk.docName} · run by {userById(chk.by)?.name} on {fmtDateTime(chk.at)} · Larkfield Bank (fictional), KovaRisk AML compliance check</p>
      </div>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="t3 text-[12px]">{chk.id} · {chk.docName} · {chk.output.sentenceCount} sentences read · run by {userById(chk.by)?.name}</div>
            <h2 className="mt-1 text-[20px] font-semibold tracking-tight">{chk.customer}</h2>
          </div>
          <div className="flex items-center gap-6">
            <ScoreBlock label="Engine score" score={engine.score} rag={engine.rag} />
            <ScoreBlock label={`After review (${reviewed}/${results.length} reviewed)`} score={signed.score} rag={signed.rag} />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {counts.map(([s, n]) => <span key={s} className={cx('chip', statusChip(s))}>{STATUS_LABEL[s]} {n}</span>)}
          <span className="t3 ml-auto self-center text-[11.5px]">Score = sum of (severity weight × result) ÷ sum of weights × 100. High 3, medium 2, low 1. Met 1, Partial 0.5, Missing 0. Green from 80, amber 50 to 79.</span>
        </div>
      </Card>

      {drift && (
        <Card className={cx(drift.flagged && 'border-[color-mix(in_srgb,var(--high)_45%,transparent)]')}>
          <SectionTitle title="Declared profile against the account" sub="What the customer's policy says it expects, against 12 weeks of deposits on its Larkfield Bank account (synthetic)" />
          <div className="grid gap-4 md:grid-cols-3">
            <div><div className="t3 text-[11.5px]">Declared, 12 weeks</div><div className="mono text-[20px] font-semibold">{gbp(drift.declaredTwelveWeeks)}</div><div className="t3 text-[11.5px]">{drift.cashDeclaredNone ? 'No cash declared' : 'Cash not stated'}</div></div>
            <div><div className="t3 text-[11.5px]">Seen on the account, 12 weeks</div><div className="mono c-high text-[20px] font-semibold">{gbp(drift.observedTwelveWeeks)}</div><div className="t3 text-[11.5px]">{drift.ratio.toFixed(1)} times the declared level</div></div>
            <div><div className="t3 text-[11.5px]">Of which cash</div><div className="mono c-high text-[20px] font-semibold">{gbp(drift.cash)}</div><div className="t3 text-[11.5px]">Rising every week since week 4</div></div>
          </div>
          <CashBars />
          {drift.flagged && <p className="mt-3 flex gap-2 text-[13px] leading-5"><LuTriangleAlert className="c-high mt-0.5 flex-none" /><span><b>Review required.</b> {drift.text.replace(/^Activity outside declared profile: /, 'The account shows ').replace(/\. Review required.*$/, '.')} Obligation PC07 asks whether the customer's own policy would catch this. It does not.</span></p>}
        </Card>
      )}

      {drift?.flagged && <IncidentReview chk={chk} />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        {signed.byArea.map((a) => (
          <button key={a.area} onClick={() => setArea(area === a.area ? 'all' : a.area)} className={cx('card card-hover p-3 text-left', area === a.area && 'ring-1 ring-[var(--accent)]')}>
            <div className="t3 text-[11.5px]">{AREA_LABEL[a.area]}</div>
            <div className="mt-1 flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: ragColor(a.rag) }} /><span className="mono text-[18px] font-semibold">{a.score}</span><span className="t3 text-[11.5px]">{ragLabel(a.rag)}</span></div>
          </button>
        ))}
      </div>

      <Card>
        <SectionTitle title="Top gaps" sub="Missing before Partial, then by severity" />
        {gaps.length === 0 ? <p className="t3 text-[13px]">No gaps left.</p> : (
          <ol className="space-y-2">
            {gaps.map((g, i) => { const o = OB.get(g.id)!; return (
              <li key={g.id} className="flex gap-3 text-[13px] leading-5"><span className="mono t3 w-4 flex-none">{i + 1}</span><span className={cx('chip h-[20px] flex-none text-[10.5px]', statusChip(g.status))}>{STATUS_LABEL[g.status]}</span><span><b>{o.title}.</b> <span className="t2">{o.fix}</span></span></li>
            ); })}
          </ol>
        )}
      </Card>

      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 px-5 pt-5">
          <SectionTitle title={`Obligations${area === 'all' ? '' : ': ' + AREA_LABEL[area as keyof typeof AREA_LABEL]}`} sub="No quote, no pass: Met and Partial always point to a sentence that is really in the document" />
          {area !== 'all' && <button className="btn btn-sm no-print ml-auto mb-4" onClick={() => setArea('all')}>Show all</button>}
        </div>
        <div className="divide-y hairline">
          {rows.map((r) => <ObligationRow key={r.id} chk={chk} r={r} />)}
        </div>
      </Card>
      <p className="t3 text-[11.5px]">Readiness support, not legal advice. Fictional customer and synthetic account data. Sources link to legislation.gov.uk and GOV.UK.</p>
    </div>
  );
}

/** When the account shows an AML pattern: which of the customer's own rules were missed, and the fix for each. */
function IncidentReview({ chk }: { chk: PolicyCheck }) {
  const p = usePlatform();
  const [open, setOpen] = useState(false);
  const byId = new Map(chk.output.results.map((r) => [r.id, r]));
  const week = firstBreachWeek(chk.output.profile.annualTurnover);
  const missed = INCIDENT_RULES.filter((x) => finalStatus(chk, byId.get(x.id)!) !== 'met').length;
  return (
    <Card>
      <SectionTitle title="AML incident review: which rules were missed, and the fix" sub={`Cash outside the declared profile from week ${week ?? 'n/a'}. ${missed} of ${INCIDENT_RULES.length} controls that should have caught it are missing or incomplete in the customer's policy.`} />
      <div className="overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <thead><tr className="t3 text-left text-[11px] uppercase tracking-wide"><th className="py-2 pr-3">Rule</th><th className="py-2 pr-3">What should have happened</th><th className="py-2 pr-3">In the policy</th><th className="py-2">Fix</th></tr></thead>
          <tbody className="divide-y hairline">
            {INCIDENT_RULES.map((x) => { const o = OB.get(x.id)!; const r = byId.get(x.id)!; const st = finalStatus(chk, r); return (
              <tr key={x.id} className="align-top">
                <td className="py-2.5 pr-3"><div className="font-medium">{o.title}</div><a href={o.url} target="_blank" rel="noreferrer" className="t3 text-[11px] hover:underline">{o.id} · {o.source}</a></td>
                <td className="t2 py-2.5 pr-3">{x.should}</td>
                <td className="py-2.5 pr-3"><span className={cx('chip h-[20px] text-[10.5px]', statusChip(st))}>{STATUS_LABEL[st]}</span>{r.quote && <div className="t3 mt-1 text-[11.5px] italic">"{r.quote}"</div>}</td>
                <td className="py-2.5">{st === 'met' ? <span className="t3">Rule in place. It was not applied to the account.</span> : o.fix}</td>
              </tr>
            ); })}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border p-3 hairline">
        <span className="text-[13px] font-medium">Suspicious Activity Report</span>
        {chk.sar ? <span className={cx('chip', chk.sar.status === 'approved' ? 'chip-low' : 'chip-med')}>{chk.sar.status === 'approved' ? 'Approved' : 'Draft'}</span> : <span className="chip">None</span>}
        <span className="t3 text-[12px]">{chk.sar ? (chk.sar.status === 'approved' ? `Approved by ${userById(chk.sar.approvedBy)?.name}` : 'Waiting for the nominated officer (Financial Crime Lead)') : 'Drafted from this incident: declared profile, account activity and the rules missed'}</span>
        <span className="no-print ml-auto flex gap-2">
          {!chk.sar && <button className="btn btn-sm btn-primary" onClick={() => {
            const d = profileDrift(chk.output.profile)!;
            const missedRules = INCIDENT_RULES.filter((x) => finalStatus(chk, byId.get(x.id)!) !== 'met').map((x) => { const o = OB.get(x.id)!; return { id: o.id, title: o.title, source: o.source }; });
            const text = amlSarNarrative({ customer: chk.customer, checkId: chk.id, docName: chk.docName, declaredAnnual: chk.output.profile.annualTurnover, cashDeclaredNone: d.cashDeclaredNone, observed: d.observedTwelveWeeks, cash: d.cash, ratio: d.ratio, breachWeek: week, missed: missedRules });
            if (!act({ type: 'policy_sar_draft', checkId: chk.id, text }, 'SAR draft created from the AML incident')) setOpen(true);
          }}><LuFileText /> Draft SAR</button>}
          {chk.sar && <button className="btn btn-sm" onClick={() => setOpen(true)}><LuFileText /> View SAR</button>}
          {chk.sar?.status === 'draft' && p.user.role === 'LEAD' && <button className="btn btn-sm btn-primary" onClick={() => act({ type: 'policy_sar_approve', checkId: chk.id }, 'SAR approved')}>Approve SAR</button>}
        </span>
      </div>
      {chk.sar && <pre className="print-only prose-pre mt-3 hidden">{chk.sar.text}</pre>}
      <Modal open={open} onClose={() => setOpen(false)} title={`SAR draft: ${chk.customer}`} width={680}>
        <pre className="prose-pre max-h-[55vh] overflow-auto">{chk.sar?.text}</pre>
        <div className="t3 mt-3 text-[12px]">Drafted by {userById(chk.sar?.draftedBy)?.name}{chk.sar?.approvedBy && ` · approved by ${userById(chk.sar.approvedBy)?.name}`}. A draft only: the nominated officer decides whether to submit it to the National Crime Agency.</div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn" onClick={() => { navigator.clipboard?.writeText(chk.sar?.text ?? ''); toast('Copied', 'ok'); }}><LuCopy /> Copy</button>
          {chk.sar?.status === 'draft' && p.user.role === 'LEAD' && <button className="btn btn-primary" onClick={() => { if (!act({ type: 'policy_sar_approve', checkId: chk.id }, 'SAR approved')) setOpen(false); }}>Approve SAR</button>}
        </div>
      </Modal>
    </Card>
  );
}

function ScoreBlock({ label, score, rag }: { label: string; score: number; rag: 'green' | 'amber' | 'red' }) {
  return (
    <div className="text-right">
      <div className="t3 text-[11.5px]">{label}</div>
      <div className="flex items-baseline justify-end gap-2"><span className="mono text-[30px] font-semibold" style={{ color: ragColor(rag) }}>{score}</span><span className="text-[12px] font-medium" style={{ color: ragColor(rag) }}>{ragLabel(rag)}</span></div>
    </div>
  );
}

function CashBars() {
  const max = Math.max(...OBSERVED_WEEKS.map((w) => w.cash + w.other));
  return (
    <div className="mt-4" aria-label="Weekly deposits, cash and other, last 12 weeks">
      <div className="flex h-[90px] items-end gap-1.5">
        {OBSERVED_WEEKS.map((w) => (
          <div key={w.week} className="flex flex-1 flex-col justify-end" title={`Week ${w.week}: cash ${gbp(w.cash)}, other ${gbp(w.other)}`}>
            <div style={{ height: `${(w.cash / max) * 90}px`, background: 'var(--high)', opacity: 0.85, borderRadius: '3px 3px 0 0' }} />
            <div style={{ height: `${(w.other / max) * 90}px`, background: 'var(--border-strong)' }} />
          </div>
        ))}
      </div>
      <div className="t3 mt-1 flex justify-between text-[10.5px]"><span>Week 1</span><span><span className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: 'var(--high)' }} />Cash <span className="ml-2 mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: 'var(--border-strong)' }} />Other</span><span>Week 12</span></div>
    </div>
  );
}

function ObligationRow({ chk, r }: { chk: PolicyCheck; r: ObligationResult }) {
  const p = usePlatform();
  const o = OB.get(r.id)!;
  const rev = chk.reviews.get(r.id);
  const final = rev?.status ?? r.status;
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<PolicyStatus>(r.status);
  const [note, setNote] = useState('');
  const canSign = p.user.role !== 'L1';
  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-start gap-3">
        <span className="mono t3 w-[38px] flex-none pt-0.5 text-[12px]">{o.id}</span>
        <div className="min-w-[200px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13.5px] font-medium">{o.title}</span>
            <span className="chip h-[19px] text-[10.5px]">{o.severity}</span>
            <a href={o.url} target="_blank" rel="noreferrer" className="t3 inline-flex items-center gap-1 text-[11.5px] hover:underline">{o.source} <LuExternalLink /></a>
          </div>
          {r.quote ? (
            <blockquote className="mt-2 flex gap-2 rounded-lg border px-3 py-2 text-[12.5px] leading-5 hairline" style={{ background: 'var(--panel-hover)' }}><LuQuote className="t3 mt-0.5 flex-none" /><span>"{r.quote}"</span></blockquote>
          ) : <div className="t3 mt-2 text-[12.5px] italic">No matching text found in the document.</div>}
          <div className="t2 mt-2 text-[12.5px] leading-5">{r.reason}</div>
          {final !== 'met' && <div className="mt-1 text-[12.5px] leading-5"><span className="c-accent font-medium">Suggested fix: </span>{o.fix}</div>}
          {rev && <div className="t3 mt-2 text-[11.5px]">{rev.decision === 'approved' ? 'Confirmed' : 'Overridden'} by {userById(rev.by)?.name}, {fmtDateTime(rev.at)}{rev.note ? `: "${rev.note}"` : ''}</div>}
        </div>
        <div className="flex w-full flex-none flex-row flex-wrap items-center justify-between gap-2 pl-[50px] sm:w-auto sm:flex-col sm:items-end sm:pl-0">
          <span className={cx('chip', statusChip(final))}>{STATUS_LABEL[final]}{rev?.decision === 'overridden' ? ' (override)' : ''}</span>
          {!rev && (
            <div className="no-print flex gap-1.5">
              <button className="btn btn-sm" disabled={!canSign} title={canSign ? 'Confirm the engine result' : 'Sign in as a Senior Analyst or the Crime Lead to sign off'} onClick={() => act({ type: 'policy_review', checkId: chk.id, obligationId: r.id, decision: 'approved', status: r.status, note: '' }, `${o.id} confirmed`)}><LuCheck /> Approve</button>
              <button className="btn btn-sm" disabled={!canSign} title={canSign ? 'Change the result, with a reason' : 'Sign in as a Senior Analyst or the Crime Lead to sign off'} onClick={() => setOpen(true)}><LuPencil /> Override</button>
            </div>
          )}
        </div>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={`Override ${o.id}`} width={460}>
        <p className="t2 mb-3 text-[13px]">Engine result: <b>{STATUS_LABEL[r.status]}</b>. {r.quote ? '' : 'There is no quote, so this can only stay Missing.'}</p>
        <label className="label mb-1 block" htmlFor={`st-${o.id}`}>New result</label>
        <select id={`st-${o.id}`} className="select mb-3" value={status} onChange={(e) => setStatus(e.target.value as PolicyStatus)}>
          {(['met', 'partial', 'missing'] as PolicyStatus[]).map((s) => <option key={s} value={s} disabled={!r.quote && s !== 'missing'}>{STATUS_LABEL[s]}</option>)}
        </select>
        <label className="label mb-1 block" htmlFor={`nt-${o.id}`}>Reason (written to the audit chain)</label>
        <textarea id={`nt-${o.id}`} className="textarea h-[80px] w-full text-[13px]" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn btn-primary" onClick={() => { if (!act({ type: 'policy_review', checkId: chk.id, obligationId: r.id, decision: 'overridden', status, note }, `${o.id} overridden`)) setOpen(false); }}>Save override</button>
        </div>
      </Modal>
    </div>
  );
}
