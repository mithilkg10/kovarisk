import { useMemo, useState } from 'react';
import { LuArrowRight, LuCheck, LuHand, LuPhone, LuMonitor, LuSmartphone, LuSignal, LuBuilding2, LuShieldCheck, LuTriangleAlert, LuChevronLeft } from 'react-icons/lu';
import { RULE_BY_ID } from '../../engine/rules';
import type { SimSpec } from '../platform';
import { act, navigate, usePlatform } from '../store';
import { Card, cx, gbp, PageHeader, RiskGauge, SectionTitle, Switch, bandChip } from '../ui/kit';

type Preset = { name: string; desc: string; apply: (s: SimSpec) => SimSpec };

export function SimulatorPage() {
  const p = usePlatform();
  const personas = useMemo(() => {
    const used = new Set(p.gen.scenarios.flatMap((s) => s.customerIds));
    const s = p.engine.store;
    const pool = [...p.b.profiles.keys()].map((id) => p.customer(id)).filter((c) => c.segment === 'personal' && !used.has(c.id) && p.b.savings(c.id) && (s.outFpsByCustomer.get(c.id)?.length ?? 0) >= 4);
    const want = ['75 plus', '65 to 74', '50 to 64', '35 to 49', '25 to 34'];
    return want.map((band) => pool.find((c) => c.ageBand === band)).filter(Boolean).map((c) => c!);
  }, [p]);
  const [custId, setCustId] = useState(personas[0]?.id ?? '');
  const cust = p.customer(custId);
  const known = useMemo(() => [...p.engine.store.payees.values()].filter((x) => x.customerId === custId && x.addedAt < p.sessionStart), [custId, p.version]);
  const base: SimSpec = { customerId: custId, payeeMode: 'known', knownPayeeId: known[0]?.id, newPayeeName: '', amount: 60, reference: 'DINNER', onCall: false, remoteAccess: false, newDevice: false, simSwap: false, cop: 'match', newAccount: false };
  const [spec, setSpec] = useState<SimSpec>(base);
  const [simId, setSimId] = useState<string | null>(null);
  const set = (patch: Partial<SimSpec>) => setSpec((s) => ({ ...s, ...patch, customerId: custId }));
  const cur = p.b.current(custId);
  const sav = p.b.savings(custId);
  // The ledger records a payment when it is made. Held or questioned payments have not left the account, so they are added back and shown as on hold.
  const onHold = [...p.sims.values()].filter((x) => x.spec.customerId === custId && (x.stage === 'held' || x.stage === 'question')).reduce((a, x) => a + x.spec.amount, 0);
  const ledger = p.engine.store.balanceBefore(cur.id, Date.now() + 1);
  const bal = Math.max(0, ledger);
  const savBal = sav ? p.engine.store.balanceBefore(sav.id, Date.now() + 1) : 0;
  const sim = simId ? p.sims.get(simId) : undefined;

  const presets: Preset[] = [
    { name: 'Pay a friend', desc: 'Known payee, normal amount', apply: (s) => ({ ...s, payeeMode: 'known', knownPayeeId: known[0]?.id, amount: 45, reference: 'DINNER', onCall: false, remoteAccess: false, newDevice: false, simSwap: false, cop: 'match', newAccount: false }) },
    { name: '"Bank" calls about fraud', desc: 'On a call, new payee, no name match', apply: (s) => ({ ...s, payeeMode: 'new', newPayeeName: 'Secure Holding Acc', amount: Math.round(Math.min(bal * 0.9, Math.max(800, bal * 0.85))), reference: 'SAFE ACCOUNT', onCall: true, remoteAccess: false, newDevice: false, simSwap: false, cop: 'no_match', newAccount: true }) },
    { name: 'Remote access "refund"', desc: 'Screen sharing app running', apply: (s) => ({ ...s, payeeMode: 'new', newPayeeName: 'R Patel', amount: Math.min(2400, Math.round(bal * 0.8)), reference: 'REFUND', onCall: true, remoteAccess: true, newDevice: false, simSwap: false, cop: 'close', newAccount: true }) },
    { name: 'Stolen phone number', desc: 'SIM swap and a new device', apply: (s) => ({ ...s, payeeMode: 'new', newPayeeName: 'K Mensah', amount: Math.round(Math.min(bal * 0.95, Math.max(600, bal * 0.95))), reference: 'X', onCall: false, remoteAccess: false, newDevice: true, simSwap: true, cop: 'no_match', newAccount: true }) },
    { name: 'Paying a builder', desc: 'New but legitimate payee', apply: (s) => ({ ...s, payeeMode: 'new', newPayeeName: 'Elmstead Builders', amount: Math.min(1800, Math.round(bal * 0.6)), reference: 'KITCHEN', onCall: false, remoteAccess: false, newDevice: false, simSwap: false, cop: 'match', newAccount: false }) },
  ];

  const send = () => {
    if (spec.amount <= 0) return;
    const before = new Set(p.sims.keys());
    act({ type: 'sim_pay', spec: { ...spec, customerId: custId } });
    const created = [...p.sims.keys()].find((k) => !before.has(k));
    if (created) setSimId(created);
  };
  const history = [...p.sims.values()].filter((s) => s.spec.customerId === custId).reverse();

  return (
    <div>
      <PageHeader eyebrow="Test" title="Customer app" sub="Make a payment as a Larkfield customer. The same engine that scores the bank's live traffic decides whether it goes straight through, asks one question, or is held for a human." />
      <div className="grid gap-5 xl:grid-cols-[1fr_380px_1fr]">
        <div className="space-y-4">
          <Card>
            <SectionTitle title="1. Choose a customer" sub="Real customers from the synthetic bank, with 90 days of history" />
            <div className="space-y-2">
              {personas.map((c) => (
                <button key={c.id} onClick={() => { setCustId(c.id); setSimId(null); setSpec({ ...base, customerId: c.id, knownPayeeId: [...p.engine.store.payees.values()].find((x) => x.customerId === c.id && x.addedAt < p.sessionStart)?.id }); }} className={cx('card card-hover flex w-full items-center gap-3 p-3 text-left', c.id === custId && 'border-[var(--accent)]')}>
                  <span className="grid h-9 w-9 place-items-center rounded-full text-[12px] font-semibold" style={{ background: 'var(--panel-hover)' }}>{c.name.split(' ').map((x) => x[0]).join('')}</span>
                  <span className="flex-1"><span className="block text-[13.5px] font-medium">{c.name}</span><span className="t3 block text-[12px]">{c.ageBand} · {c.city} · since {new Date(c.joinedAt).getFullYear()}</span></span>
                  {c.id === custId && <LuCheck className="c-accent" />}
                </button>
              ))}
            </div>
          </Card>
          <Card>
            <SectionTitle title="2. Set the situation" sub="These are the signals a bank actually receives" />
            <div className="mb-4 flex flex-wrap gap-2">
              {presets.map((pr) => <button key={pr.name} className="btn btn-sm" title={pr.desc} onClick={() => { setSpec(pr.apply(spec)); setSimId(null); }}>{pr.name}</button>)}
            </div>
            <div className="space-y-3">
              {([
                ['onCall', <LuPhone key="a" />, 'On a phone call while paying', 'Handset reports an active voice call'],
                ['remoteAccess', <LuMonitor key="b" />, 'Remote access app running', 'Screen sharing detected by the app'],
                ['newDevice', <LuSmartphone key="c" />, 'Using a brand new phone', 'Device first seen 15 minutes ago'],
                ['simSwap', <LuSignal key="d" />, 'SIM swapped 6 hours ago', 'Carrier signal on the mobile number'],
              ] as const).map(([k, icon, label, sub]) => (
                <div key={k} className="flex items-center gap-3">
                  <span className="t2">{icon}</span>
                  <span className="flex-1"><span className="block text-[13px]">{label}</span><span className="t3 block text-[11.5px]">{sub}</span></span>
                  <Switch label={label} on={spec[k]} onChange={(v) => set({ [k]: v } as Partial<SimSpec>)} />
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="flex flex-col items-center">
          <Phone>
            {!sim ? (
              <div className="flex h-full flex-col">
                <div className="flex items-center justify-between"><span className="text-[13px] font-semibold">Larkfield</span><span className="text-[11px] opacity-60">Hi {cust.name.split(' ')[0]}</span></div>
                <div className="mt-4 rounded-2xl p-4" style={{ background: 'linear-gradient(135deg, #312e81, #6d28d9)' }}>
                  <div className="text-[11px] text-white/70">Current account</div>
                  <div className="mono mt-1 text-[22px] font-semibold text-white">{gbp(bal + onHold, 2)}</div>
                  {onHold > 0 && <div className="mt-0.5 text-[11px] text-white/80">{gbp(onHold, 2)} on hold, not sent</div>}
                  {sav && <div className="mt-1 text-[11px] text-white/70">Savings {gbp(savBal, 2)}</div>}
                </div>
                <div className="mt-4 text-[12px] font-semibold">Send money</div>
                <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl p-1" style={{ background: 'rgba(127,127,127,.15)' }}>
                  {(['known', 'new'] as const).map((m) => <button key={m} className={cx('rounded-lg py-1.5 text-[12px]', spec.payeeMode === m && 'bg-white/90 font-semibold text-black')} onClick={() => set({ payeeMode: m })}>{m === 'known' ? 'Saved payee' : 'New payee'}</button>)}
                </div>
                {spec.payeeMode === 'known' ? (
                  <select className="select mt-2 h-9 text-[12.5px]" value={spec.knownPayeeId} onChange={(e) => set({ knownPayeeId: e.target.value })} aria-label="Saved payee">
                    {known.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                  </select>
                ) : (
                  <div className="mt-2 space-y-2">
                    <input className="input h-9 text-[12.5px]" placeholder="Name on the account" value={spec.newPayeeName} onChange={(e) => set({ newPayeeName: e.target.value })} />
                    <div className="grid grid-cols-3 gap-1 text-[10.5px]">
                      {(['match', 'close', 'no_match'] as const).map((c) => <button key={c} className={cx('rounded-lg border py-1.5', spec.cop === c ? 'border-[var(--accent)] font-semibold' : 'hairline opacity-70')} onClick={() => set({ cop: c })}>{c === 'match' ? 'Name matches' : c === 'close' ? 'Close match' : 'No match'}</button>)}
                    </div>
                    <label className="flex items-center gap-2 text-[11.5px] opacity-80"><input type="checkbox" checked={spec.newAccount} onChange={(e) => set({ newAccount: e.target.checked })} /> Receiving account opened this month</label>
                  </div>
                )}
                <div className="mt-3 flex items-center gap-2">
                  <span className="mono text-[20px]">£</span>
                  <input className="input mono h-11 text-[20px]" type="number" min={1} max={1000000} value={spec.amount} onChange={(e) => set({ amount: Math.max(0, Number(e.target.value)) })} aria-label="Amount" />
                </div>
                <input className="input mt-2 h-9 text-[12.5px]" placeholder="Reference" value={spec.reference} onChange={(e) => set({ reference: e.target.value.toUpperCase().slice(0, 18) })} />
                <button className="btn btn-primary btn-lg mt-auto w-full" onClick={send} disabled={!(spec.amount > 0 && spec.amount <= 1_000_000) || spec.amount > bal || (spec.payeeMode === 'known' && !spec.knownPayeeId)}>Send {gbp(spec.amount)} <LuArrowRight /></button>
                {spec.amount > bal && <div className="mt-1.5 text-center text-[11px] text-[var(--high)]">More than the available balance</div>}
              </div>
            ) : (
              <PhoneResult simId={sim.id} onBack={() => setSimId(null)} />
            )}
          </Phone>
          <p className="t3 mt-3 max-w-[300px] text-center text-[11.5px]">Fictional bank. The payment is scored with this customer's real 90 day history.</p>
        </div>

        <div className="space-y-4">
          <Card>
            <SectionTitle title="What the bank sees" sub="Live engine output for the last payment" />
            {!sim ? <p className="t3 py-8 text-center text-[13px]">Send a payment to see the decision.</p> : (
              <div>
                <div className="flex items-center gap-4">
                  <RiskGauge score={sim.score} band={sim.band} size={130} />
                  <div className="text-[13px] leading-6">
                    <div className="font-semibold">{sim.stage === 'done' ? 'Sent instantly' : sim.stage === 'question' ? 'One question first' : sim.stage === 'held' ? 'Held for a human' : 'Released after check'}</div>
                    <div className="t2">{sim.fired.length} rules fired</div>
                    {sim.caseId && <button className="btn btn-sm mt-2" onClick={() => navigate(`/cases/${sim.caseId}`)}>Open case {sim.caseId} <LuArrowRight /></button>}
                  </div>
                </div>
                <div className="mt-4 space-y-1.5">
                  {sim.fired.map((f) => <div key={f.id} className="flex items-start gap-2 text-[12.5px]"><span className="mono chip chip-high h-[19px] px-1.5">+{f.weight}</span><span className="t2 leading-5">{RULE_BY_ID.get(f.id)!.name}: {f.reason}</span></div>)}
                  {sim.trust.map((f) => <div key={f.id} className="flex items-start gap-2 text-[12.5px]"><span className="mono chip chip-low h-[19px] px-1.5">{f.weight}</span><span className="t2 leading-5">{RULE_BY_ID.get(f.id)!.name}</span></div>)}
                </div>
              </div>
            )}
          </Card>
          <Card>
            <SectionTitle title="This session" sub={`${history.length} payments by ${cust.name.split(' ')[0]}`} />
            <div className="space-y-2">
              {history.slice(0, 6).map((h) => (
                <button key={h.id} className="flex w-full items-center gap-3 text-left text-[12.5px]" onClick={() => setSimId(h.id)}>
                  <span className={cx('chip mono', bandChip(h.band))}>{h.score}</span>
                  <span className="flex-1 truncate">{gbp(h.spec.amount)} · {h.spec.payeeMode === 'new' ? h.spec.newPayeeName || 'New payee' : 'Saved payee'}</span>
                  <span className="t3">{h.stage}</span>
                </button>
              ))}
              {!history.length && <p className="t3 text-[12.5px]">No payments yet.</p>}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Phone({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative w-[340px] rounded-[46px] border-[10px] p-0 shadow-2xl" style={{ borderColor: '#1c1b24', background: '#0e0d14', boxShadow: 'var(--shadow)' }}>
      <div className="absolute left-1/2 top-2 z-10 h-6 w-28 -translate-x-1/2 rounded-full bg-black" />
      <div className="flex h-[640px] flex-col rounded-[36px] p-5 pt-12 text-[#f4f3fb]" style={{ background: 'linear-gradient(180deg, #17152a, #0e0d14)' }}>{children}</div>
    </div>
  );
}

function PhoneResult({ simId, onBack }: { simId: string; onBack: () => void }) {
  const p = usePlatform();
  const sim = p.sims.get(simId)!;
  const amount = gbp(sim.spec.amount);
  return (
    <div className="flex h-full flex-col">
      <button className="flex items-center gap-1 text-[12px] opacity-70" onClick={onBack}><LuChevronLeft /> New payment</button>
      {sim.stage === 'done' && (
        <Center icon={<LuCheck />} tone="#34d399" title="Payment sent" text={`${amount} is on its way. Most payments arrive within seconds.`} />
      )}
      {sim.stage === 'released' && (
        <Center icon={<LuCheck />} tone="#34d399" title="Thanks, payment sent" text={`${amount} has been sent. We have kept a note in case you need to talk to us about it.`} />
      )}
      {sim.stage === 'held' && (
        <Center icon={<LuHand />} tone="#fb7185" title="We have paused this payment" text={`To protect you, ${amount} has not been sent. Our fraud team will call you within 15 minutes on the number we already hold. We will never ask you to move money to a "safe account".`} />
      )}
      {sim.stage === 'question' && (
        <div className="mt-6 flex flex-1 flex-col">
          <div className="grid h-12 w-12 place-items-center rounded-2xl text-[22px]" style={{ background: 'rgba(251,191,36,.15)', color: '#fbbf24' }}><LuTriangleAlert /></div>
          <div className="mt-4 text-[18px] font-semibold leading-6">Before we send {amount}</div>
          <p className="mt-2 text-[13px] leading-5 opacity-80">Has anyone asked you to move money to keep it safe, or told you what to say to us about this payment?</p>
          <p className="mt-2 text-[12px] leading-5 opacity-60">Banks and the police will never ask you to do this. Your answer helps us protect you.</p>
          <div className="mt-auto grid gap-2">
            <button className="btn btn-lg w-full" style={{ background: '#fb7185', color: '#fff', borderColor: 'transparent' }} onClick={() => act({ type: 'sim_answer', simId, answer: 'yes' })}>Yes, someone asked me to</button>
            <button className="btn btn-lg w-full" onClick={() => act({ type: 'sim_answer', simId, answer: 'no' })}>No, this is my own decision</button>
          </div>
        </div>
      )}
      <div className="mt-auto flex items-center gap-2 pt-4 text-[10.5px] opacity-50"><LuShieldCheck /> Protected by Larkfield fraud checks<LuBuilding2 className="ml-auto" /></div>
    </div>
  );
}

function Center({ icon, tone, title, text }: { icon: React.ReactNode; tone: string; title: string; text: string }) {
  return (
    <div className="fade-up my-auto text-center">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-full text-[28px]" style={{ background: `${tone}22`, color: tone }}>{icon}</div>
      <div className="mt-5 text-[19px] font-semibold">{title}</div>
      <p className="mt-2 text-[13px] leading-5 opacity-80">{text}</p>
    </div>
  );
}
