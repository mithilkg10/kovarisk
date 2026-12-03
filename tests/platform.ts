import { Platform } from '../src/app/platform';
const t0 = Date.now();
const p = new Platform(2026, Date.UTC(2026, 11, 1, 17, 0));
console.log('boot ms', Date.now()-t0);
const cases = [...p.cases.values()];
const open = cases.filter(c=>c.status!=='closed');
console.log('cases', cases.length, 'open', open.length, 'by status', open.reduce((m:any,c)=>(m[c.status]=(m[c.status]??0)+1,m),{}));
console.log('open bands', open.reduce((m:any,c)=>(m[c.band]=(m[c.band]??0)+1,m),{}));
console.log('closed outcomes', cases.filter(c=>c.status==='closed').reduce((m:any,c)=>(m[c.outcome!]=(m[c.outcome!]??0)+1,m),{}));
console.log('alerts', p.alerts.size, 'records', p.records.length, 'audit', p.audit.length, 'verify', p.verifyAudit());
console.log('watchlist', p.watchlist.size);
const rescored = p.audit.filter(a=>a.action==='ALERT_RESCORED').length; console.log('rescored', rescored);
// actions
const c = open.find(c=>c.band==='high')!;
p.dispatch({type:'login', at: p.sessionStart+1000, role:'L1'});
p.dispatch({type:'hold', at: p.sessionStart+2000, caseId:c.id, reasonCode:'Scam indicators present', note:''});
p.dispatch({type:'close', at: p.sessionStart+3000, caseId:c.id, action:'confirm_fraud', reasonCode:'Customer confirmed they were deceived', note:'x'});
console.log('case after', c.status, c.pending?.action, p.caseValue(c));
try { p.dispatch({type:'approve', at: p.sessionStart+4000, caseId:c.id}); } catch(e:any){ console.log('perm ok:', e.message); }
p.dispatch({type:'switch_role', at: p.sessionStart+5000, role:'L2'});
if (c.pending) p.dispatch({type:'approve', at: p.sessionStart+6000, caseId:c.id});
console.log('case final', c.status, c.outcome);
for (let n=0;n<30;n++) p.dispatch({type:'tick', at: p.sessionStart+10000+n*5000, n});
p.dispatch({type:'sim_pay', at: p.sessionStart+200000, spec:{customerId: open[0].customerId, payeeMode:'new', newPayeeName:'J Smith', amount: 4800, reference:'SAFE', onCall:true, remoteAccess:false, newDevice:false, simSwap:false, cop:'no_match', newAccount:true}});
console.log([...p.sims.values()].map(s=>[s.score,s.band,s.stage,s.fired.map(f=>f.id).join(',')]));
for (const kind of ['safe_account','account_takeover','mule','romance_investment','invoice_redirection','genuine_unusual'] as const) {
  const steps = (Platform as any).LAB_STEPS[kind].length;
  for (let s=0;s<steps;s++) p.dispatch({type:'lab_step', at: p.sessionStart+300000+s*60000, runId:'LAB'+kind, kind, step:s});
  const run = p.labRuns.get('LAB'+kind)!;
  console.log(kind, run.steps.filter(x=>x.score!==undefined).map(x=>`${x.score}:${x.band}:${x.fired!.join('+')}`).join(' | '));
}
console.log('verify', p.verifyAudit());
