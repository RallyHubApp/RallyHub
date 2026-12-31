import React,{useRef,useState} from 'react';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import {Link} from 'react-router-dom';
/** Private UAT only. The server independently checks event scope, roles and consent. */
export default function DuprFormatUatPanel({kind,eventId,tenantId,clubId}){
 const [status,S]=useState(null),[review,R]=useState(null),[error,E]=useState(''),[notice,N]=useState('');
 const [enabled,Enable]=useState(false),[matchType,Type]=useState('RALLY'),[sourceKind,Source]=useState('PARTNER');
 const [legacyRule,LegacyRule]=useState(''),[legacyBestOf,LegacyBestOf]=useState(1);
 const [confirmed,Confirm]=useState(false),[selected,Select]=useState([]),[busy,B]=useState(false);
 const [managementChoice,Choose]=useState(null),[managementConfirm,ConfirmManagement]=useState(false);
 const lock=useRef(false);
 const ref={kind,eventId,tenantId,clubId};
 async function call(action,extra={}){
  const res=await base44.functions.invoke('duprIntegration',{action,...ref,...extra});
  if(!res?.data?.success)throw Error(res?.data?.error||'DUPR UAT unavailable');
  return res.data;
 }
 async function run(fn){
  if(lock.current)return;lock.current=true;B(true);E('');N('');
  try{await fn();}catch(e){E(e?.response?.data?.error||e.message||'DUPR UAT unavailable');}
  finally{lock.current=false;B(false);}
 }
 async function load(){
  const s=await call('uat_format_status');S(s);Enable(s.enabled);Type(s.matchType||'RALLY');Source(s.sourceKind||'PARTNER');LegacyRule(s.legacyRule||'');LegacyBestOf(s.legacyBestOf||1);
 }
 const opened=e=>{if(e.currentTarget.open&&!status&&!busy)run(load);};
 const save=()=>run(async()=>{
  await call('uat_format_config',{enabled,matchType,sourceKind,...(kind==='LEGACY'?{legacyRule,legacyBestOf}:{}),confirmUatTest:true});
  R(null);Select([]);Confirm(false);await load();N('Private UAT settings saved. Previous consents must be renewed if settings changed.');
 });
 const consent=accepted=>run(async()=>{
  await call('uat_format_consent',{accepted});R(null);Select([]);Confirm(false);await load();
  N(accepted?'Your UAT consent was recorded.':'Your UAT consent was withdrawn.');
 });
 const preview=()=>run(async()=>{
  const r=await call('uat_format_preview');R(r);Select([]);Confirm(false);Choose(null);ConfirmManagement(false);
 });
 const submit=()=>run(async()=>{
  const r=await call('uat_format_submit',{reviewDigest:review.reviewDigest,identifiers:selected,confirmUatTest:true});
  N(r.acknowledged?'DUPR UAT acknowledged the selected results.':'Provider outcome needs review; do not retry automatically.');
  R(null);Select([]);Confirm(false);
 });
 const unlock=()=>run(async()=>{
  await call('uat_format_unlock',{confirmUatTest:true});await load();N('Aged UAT lock released. Review any uncertain provider records before retrying.');
 });
 const manage=()=>run(async()=>{
  const {identifier,operation,digest}=managementChoice;
  const r=await call('uat_format_manage',{identifier,operation,managementDigest:digest,confirmUatTest:true});
  N(r.acknowledged?'DUPR UAT '+operation+' acknowledged.':'Outcome requires reconciliation.');
  R(null);Choose(null);ConfirmManagement(false);
 });
 return <details className="rounded-xl border border-border p-3 space-y-3" onToggle={opened}>
  <summary className="cursor-pointer font-semibold min-h-10">DUPR · private UAT</summary>
  <p className="text-xs text-muted-foreground">Test environment only. Sporting scores are saved independently. No production rating is submitted here.</p>
  {!status&&!busy&&<Button variant="outline" onClick={()=>run(load)}>Check access</Button>}
  {status?.participant&&<div className="space-y-2 border-t pt-3">
   <p className="font-medium">Your event consent</p>
   <p className="text-xs">Connect your own DUPR account in <Link className="underline" to="/app/my-profile">your profile</Link>. If you agree, this event’s eligible scores and verified DUPR identity may be shared with DUPR UAT for rating testing.</p>
   <p className="text-sm">{status.accepted?'Consent recorded':'Consent not recorded'}</p>
   {status.enabled&&<Button variant="outline" disabled={busy} onClick={()=>consent(!status.accepted)}>{status.accepted?'Withdraw consent':'I consent to this UAT test'}</Button>}
  </div>}
  {status?.manager&&<div className="space-y-3 border-t pt-3">
   {status.locked&&<div className="space-y-2"><p role="status" className="text-sm">A UAT action is locked. Review provider records before retrying.</p>
    {status.lockAt&&Date.now()-Date.parse(status.lockAt)>=300000&&<Button variant="outline" disabled={busy} onClick={unlock}>Release aged lock after review</Button>}</div>}
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={e=>{Enable(e.target.checked);Confirm(false);}}/> Enable DUPR UAT for this event</label>
   <label className="block text-sm">Scoring method <select className="rounded border bg-background p-2" value={matchType} onChange={e=>Type(e.target.value)}>
    <option value="RALLY">Rally</option><option value="SIDEOUT">Side-out</option></select></label>
   {kind!=='TOURNIVAL'&&<label className="block text-sm">Submission source <select className="rounded border bg-background p-2" value={sourceKind} onChange={e=>Source(e.target.value)}>
    <option value="PARTNER">Partner</option><option value="CLUB">Verified UAT club</option></select></label>}
   {kind==='LEGACY'&&<>
    <label className="block text-sm">Confirmed points rule <select className="rounded border bg-background p-2" value={legacyRule} onChange={e=>LegacyRule(e.target.value)}>
     <option value="">Select the actual rule</option>{['first_11_by1','first_11_by2','first_15_by1','first_15_by2','first_21_by1','first_21_by2'].map(r=><option key={r} value={r}>{r.replaceAll('_',' ')}</option>)}</select></label>
    <label className="block text-sm">Best of <select className="rounded border bg-background p-2" value={legacyBestOf} onChange={e=>LegacyBestOf(Number(e.target.value))}>
     {[1,3,5].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    <p className="text-xs text-muted-foreground">Legacy score records do not specify the scoring rule. Confirm the rule actually used; timed matches are not eligible.</p>
   </>}
   <Button variant="outline" disabled={busy||kind==='LEGACY'&&!legacyRule} onClick={save}>Save UAT settings</Button>
   <Button variant="outline" disabled={busy} onClick={preview}>Review saved eligible matches</Button>
   {review&&<div className="space-y-2">
    <p className="text-sm">{review.matches.length} eligible · {review.excluded.length} excluded</p>
    {review.excluded.slice(0,30).map((m,i)=><p key={i} className="text-xs text-muted-foreground">{m.matchId}: {m.reason}</p>)}
    {review.matches.map(m=><label key={m.identifier} className="flex gap-2 items-start text-sm">
     <input type="checkbox" disabled={busy||m.status!=='not_submitted'} checked={selected.includes(m.identifier)}
      onChange={e=>{Select(v=>e.target.checked?[...v,m.identifier]:v.filter(id=>id!==m.identifier));Confirm(false);}}/>
     <span>{m.teamA.join(' / ')} vs {m.teamB.join(' / ')} · {(m.games||[{a:m.scoreA,b:m.scoreB}]).map(g=>`${g.a}–${g.b}`).join(', ')} · {m.matchDate} · {m.matchType} · {m.matchSource} · {m.status}</span>
    </label>)}
    {status.canSubmit&&review.management?.length>0&&<div className="space-y-2 border-t pt-3">
     <p className="font-medium">Manage acknowledged UAT results</p>
     {review.management.map(m=><div key={m.identifier} className="space-y-1 rounded border p-2">
      <p className="text-xs break-all">{m.identifier} · {m.status}</p>
      {['update','delete'].map(operation=>m[operation+'Digest']&&<Button key={operation} type="button" variant="outline" className="mr-2" disabled={busy}
       onClick={()=>{Choose({identifier:m.identifier,operation,digest:m[operation+'Digest']});ConfirmManagement(false);}}>
       {operation==='update'?'Review update':'Review deletion'}</Button>)}
     </div>)}
     {managementChoice&&<><p className="text-sm break-all">Confirm {managementChoice.operation} for {managementChoice.identifier} in DUPR UAT only.</p>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={managementConfirm} onChange={e=>ConfirmManagement(e.target.checked)}/> I approve this UAT action</label>
      <Button disabled={busy||!managementConfirm} onClick={manage}>Confirm {managementChoice.operation}</Button>
      <Button variant="outline" onClick={()=>Choose(null)}>Cancel</Button></>}
    </div>}
    {status.canSubmit&&<><label className="flex gap-2 text-xs"><input type="checkbox" checked={confirmed} onChange={e=>Confirm(e.target.checked)}/> I approve these selected results for DUPR UAT only.</label>
     <Button disabled={busy||!confirmed||!selected.length||!review.reviewDigest} onClick={submit}>Submit selected to DUPR UAT</Button></>}
   </div>}
  </div>}
  {busy&&<p role="status" className="text-sm">Checking…</p>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {notice&&<p role="status" className="text-sm">{notice}</p>}
 </details>;
}
