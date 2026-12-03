import { useEffect, useRef, useState } from 'react';
import { LuPlay, LuArrowRight, LuCheck, LuLoader, LuFlaskConical } from 'react-icons/lu';
import { RULE_BY_ID } from '../../engine/rules';
import { Platform, type LabKind } from '../platform';
import { act, navigate, usePlatform } from '../store';
import { Card, cx, fmtDateTime, maskName, PageHeader, ScoreChip, SectionTitle, bandChip } from '../ui/kit';

const SCEN: { kind: LabKind; title: string; desc: string; expect: string }[] = [
  { kind: 'safe_account', title: 'Safe account scam', desc: 'A caller posing as the bank persuades an older customer to move savings to a "safe account".', expect: 'High, held' },
  { kind: 'account_takeover', title: 'Account takeover', desc: 'Criminals port the phone number, reset the password and drain the account from a new device.', expect: 'High, held' },
  { kind: 'mule', title: 'Money mule', desc: 'A young account collects money from five strangers, then forwards it to a crypto exchange.', expect: 'High, mule' },
  { kind: 'romance_investment', title: 'Investment scam', desc: 'A customer adds a trading platform and sends ever larger deposits over nine days.', expect: 'Rises over time' },
  { kind: 'invoice_redirection', title: 'Invoice redirection', desc: 'A business is told its supplier changed bank details, then pays the next invoice.', expect: 'Medium' },
  { kind: 'genuine_unusual', title: 'Genuine house deposit', desc: 'A long standing customer pays a solicitor a large deposit from a trusted phone.', expect: 'Low, not blocked' },
];

export function LabPage() {
  const p = usePlatform();
  const [kind, setKind] = useState<LabKind>('safe_account');
  const [runId, setRunId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const run = runId ? p.labRuns.get(runId) : undefined;
  const steps = Platform.LAB_STEPS[kind];

  const start = () => {
    const id = `LAB${Date.now().toString(36).toUpperCase()}`;
    setRunId(id);
    setRunning(true);
    steps.forEach((_, i) => {
      timers.current.push(window.setTimeout(() => {
        act({ type: 'lab_step', runId: id, kind, step: i });
        if (i === steps.length - 1) setRunning(false);
      }, 700 + i * 1300));
    });
  };

  const done = run?.steps ?? [];
  const lastAlert = [...done].reverse().find((s) => s.alertId);
  const caseId = lastAlert ? p.alerts.get(lastAlert.alertId!)?.caseId : undefined;
  const pastRuns = [...p.labRuns.values()].reverse();

  return (
    <div>
      <PageHeader eyebrow="Test" title="Scenario lab" sub="Play a real fraud pattern into the live bank, one event at a time. Each event is ingested by the engine exactly like live traffic, and payments are scored as they happen. The engine never sees which scenario it is." />
      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <div className="space-y-2">
          {SCEN.map((s) => (
            <button key={s.kind} disabled={running} onClick={() => { setKind(s.kind); setRunId(null); }} className={cx('card card-hover w-full p-4 text-left', kind === s.kind && 'border-[var(--accent)]')} style={kind === s.kind ? { background: 'color-mix(in srgb, var(--accent) 8%, transparent)' } : undefined}>
              <div className="flex items-center justify-between"><span className="text-[14px] font-semibold">{s.title}</span><span className="chip h-[20px]">{s.expect}</span></div>
              <p className="t2 mt-1 text-[12.5px] leading-5">{s.desc}</p>
            </button>
          ))}
        </div>
        <Card>
          <SectionTitle title={SCEN.find((s) => s.kind === kind)!.title} sub={run ? `Customer ${maskName(p.customer(run.customerId).name)} · run ${run.id}` : `${steps.length} events, played in order on a realistic timeline`} right={
            <button className="btn btn-primary" onClick={start} disabled={running}>{running ? <><LuLoader className="animate-spin" /> Running</> : <><LuPlay /> {run ? 'Run again' : 'Run scenario'}</>}</button>
          } />
          <ol className="space-y-3">
            {steps.map((label, i) => {
              const s = done.find((d) => d.step === i);
              const active = running && !s && done.length === i;
              return (
                <li key={i} className={cx('rounded-xl border p-4 transition-all hairline', s ? 'fade-up' : 'opacity-60')} style={{ background: s?.band === 'high' ? 'color-mix(in srgb, var(--high) 6%, transparent)' : 'var(--panel)' }}>
                  <div className="flex items-center gap-3">
                    <span className={cx('grid h-7 w-7 flex-none place-items-center rounded-full text-[12px] font-semibold', s ? 'c-low' : 't3')} style={{ background: 'var(--panel-hover)' }}>{s ? <LuCheck /> : active ? <LuLoader className="animate-spin" /> : i + 1}</span>
                    <span className="flex-1 text-[13.5px] font-medium">{label}</span>
                    {s && <span className="mono t3 text-[11.5px]">{fmtDateTime(s.at)}</span>}
                    {s?.score !== undefined && <ScoreChip score={s.score} band={s.band!} />}
                  </div>
                  {s?.fired && (
                    <div className="mt-3 flex flex-wrap gap-1.5 pl-10">
                      {s.fired.map((f) => <span key={f} className={cx('chip h-[21px]', bandChip(s.band!))} title={RULE_BY_ID.get(f)?.description}>{f} {RULE_BY_ID.get(f)?.name}</span>)}
                      {!s.fired.length && <span className="t3 text-[12px]">No rules fired</span>}
                      <span className="t3 w-full pt-1 text-[12px]">{s.alertId ? `Alert ${s.alertId} raised; ${s.band === 'high' ? 'payment held' : 'customer shown a scam check'}.` : 'Below the alert threshold; payment sent without friction.'}</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {!running && run && done.length === steps.length && (
            <div className="fade-up mt-4 flex flex-wrap items-center gap-3 rounded-xl border p-4 hairline" style={{ background: 'color-mix(in srgb, var(--accent) 7%, transparent)' }}>
              <LuFlaskConical className="c-accent" />
              <span className="flex-1 text-[13px]">{caseId ? `Scenario complete. The engine raised case ${caseId}, now in the live queue.` : 'Scenario complete. Nothing reached the alert threshold, so the customer was never interrupted.'}</span>
              {caseId && <button className="btn btn-primary btn-sm" onClick={() => navigate(`/cases/${caseId}`)}>Open case <LuArrowRight /></button>}
            </div>
          )}
        </Card>
      </div>
      {pastRuns.length > 0 && (
        <Card className="mt-4">
          <SectionTitle title="Runs this session" />
          <div className="flex flex-wrap gap-2">
            {pastRuns.map((r) => {
              const last = [...r.steps].reverse().find((s) => s.score !== undefined);
              return <button key={r.id} className="btn btn-sm" onClick={() => { setKind(r.kind); setRunId(r.id); }}><span className="mono">{r.id}</span> {SCEN.find((s) => s.kind === r.kind)?.title} {last && <ScoreChip score={last.score!} band={last.band!} />}</button>;
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
