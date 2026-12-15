import TournivalUpdateComposer from './TournivalUpdateComposer.jsx';
import React,{useEffect,useState} from 'react';
import {base44} from '@/api/base44Client';
import {useAuth} from '@/lib/AuthContext';
export default function TournivalAudiencePanel({lockedEvent=null}={}){
 const {user}=useAuth();
 const rehearsal=!!lockedEvent?.rehearsalEventId;
 const invoke=async payload=>{
  if(!rehearsal)return base44.functions.invoke('communicationsEngine',payload);
  if(payload.action==='tournival_update_preview')return base44.functions.invoke('communicationsEngine',{...payload,action:'rehearsal_tournival_update_preview',eventId:lockedEvent.rehearsalEventId});
  const {action:operation,playerIds,operationId,sourceRecordId,attemptId,channel,confirmQueue,confirmDispatch,confirmHandoff,confirmManualSend}=payload;
  return base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_communications',tournamentId:lockedEvent.rehearsalEventId,operation,playerIds,operationId,sourceRecordId,attemptId,channel,confirmQueue,confirmDispatch,confirmHandoff,confirmManualSend});
 };
 const [events,setEvents]=useState([]),[eventId,setEventId]=useState(lockedEvent?.id||'');
 const [audience,setAudience]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [notice,setNotice]=useState(''),[warnings,setWarnings]=useState([]),[handoff,setHandoff]=useState(null);
 const [queueAudit,setQueueAudit]=useState(null);
 const [composeItem,setComposeItem]=useState(null);
 const [selectedKeys,setSelectedKeys]=useState([]),[statusFilter,setStatusFilter]=useState('all');
 const clubId=user?.active_club_id||'';
 useEffect(()=>{if(lockedEvent||!user?.active_tenant_id)return;let alive=true;
  base44.entities.Tournament.filter({tenant_id:user.active_tenant_id,format:'Tournival'},'-created_date',100)
   .then(rows=>{if(alive)setEvents(rows||[])}).catch(e=>{if(alive)setError(e.message)});
  return()=>{alive=false};
 },[user?.active_tenant_id]);
 const refresh=async(id=eventId)=>{
  if(!id||!clubId)return;
  setBusy(true);setError('');setNotice('');
  try{
   const r=await invoke({
    action:'tournival_audience',ownerScope:'tenant',tenantId:user.active_tenant_id,
    clubId,eventId:id,purpose:'tournival_results'
   });
   if(!r.data?.success)throw Error(r.data?.error||'Audience not available');
   setAudience(r.data.audience||[]);setWarnings(r.data.warnings||[]);setSelectedKeys([]);
   const audit=await invoke({
    action:'audit_tournival_queue',ownerScope:'tenant',tenantId:user.active_tenant_id,
    clubId,eventId:id,purpose:'tournival_results'
   });
   setQueueAudit(audit.data?.success?audit.data:null);
  }catch(e){setError(e?.response?.data?.error||e.message)}finally{setBusy(false)}
 };
 useEffect(()=>{if(lockedEvent?.id&&clubId&&user?.active_tenant_id)refresh(lockedEvent.id)},[lockedEvent?.id,clubId,user?.active_tenant_id]);
 const filteredAudience=audience.filter(a=>statusFilter==='all'||a.deliveryStatus===statusFilter);
 const toggleSelected=(id)=>setSelectedKeys(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
 const queueSelected=async()=>{
  const selected=filteredAudience.filter(a=>selectedKeys.includes(a.deliveryId||a.recipientId)&&a.eligibility==='eligible'&&!['suppressed','queued','sending'].includes(a.deliveryStatus));
  if(!selected.length)return;
  const reason=window.prompt('Audit reason for resending to the selected Tournival audience (at least 8 characters):','');
  if(!reason||reason.trim().length<8)return;
  if(!window.confirm('Queue '+selected.length+' selected recipient(s) for a new approved-template attempt? No messages will be sent yet.'))return;
  setBusy(true);setError('');setNotice('');let queued=0,skipped=0;
  try{for(const item of selected){
   const r=await invoke({
    action:'resend_tournival',ownerScope:'tenant',tenantId:user.active_tenant_id,
    clubId,eventId,purpose:item.purpose,sourceRecordId:item.sourceRecordId,
    deliveryVersion:Number(item.attemptNumber||1)+1,resendReason:reason,
    operationId:crypto.randomUUID(),channel:item.channel,
    recipient:{id:item.sourceRecordId,name:item.name,email:item.email,mobile:item.mobile},fields:item.fields
   });
   if(r.data?.queued)queued++;else skipped++;
  }
   await refresh();
   setNotice(queued+' queued, '+skipped+' previously queued or skipped. No messages sent.');
  }catch(e){setError('Stopped after '+queued+' queued: '+(e?.response?.data?.error||e.message)+'; reload audience before retrying.')}
  finally{setBusy(false)}
 };
 const [holdReview,setHoldReview]=useState(null);
 const reviewHeldAttempt=async()=>{
  if(rehearsal||busy||!holdReview?.attemptId||!holdReview.evidence.length)return;
  if(!window.confirm('Record this investigation and keep the original email on hold? No retry or email will be sent.'))return;
  setBusy(true);setError('');setNotice('');
  try{
   const r=await invoke({action:'record_uncertain_tournival_review',ownerScope:'tenant',tenantId:user.active_tenant_id,
    clubId,eventId,purpose:'tournival_results',attemptId:holdReview.attemptId,evidence:holdReview.evidence,
    confirmKeepHeld:true,reviewId:holdReview.reviewId});
   if(!r.data?.success||r.data.retryEligible!==false)throw Error('Investigation review not confirmed');
   setHoldReview(null);await refresh();
   setNotice('Investigation recorded. Delivery is still unverified; the original email remains on hold. Nothing sent.');
  }catch(e){setError(e?.response?.data?.error||e.message);}
  finally{setBusy(false);}
 };
 const reconcile=async(row)=>{
  if(row.action!=='quarantine'||row.state!=='incomplete'||!row.attemptId)return;
  const reason=window.prompt('Reason for quarantining this incomplete, unsent attempt (minimum 8 characters):','');
  if(!reason||reason.trim().length<8)return;
  if(!window.confirm('Quarantine this incomplete attempt? Its duplicate-prevention key will remain reserved and no message will be sent.'))return;
  setBusy(true);setError('');setNotice('');
  try{
   const r=await invoke({
    action:'reconcile_tournival_queue',ownerScope:'tenant',tenantId:user.active_tenant_id,
    clubId,eventId,purpose:'tournival_results',attemptId:row.attemptId,
    reason,confirmReconcile:true
   });
   if(!r.data?.success)throw Error(r.data?.error||'Recovery was not confirmed');
   await refresh();setNotice('Incomplete attempt quarantined and audited. No message sent.');
  }catch(e){setError(e?.response?.data?.error||e.message)}
  finally{setBusy(false)}
 };
 const dispatch=async(item)=>{
  if(item.channel!=='email'||item.deliveryStatus!=='queued'||!item.deliveryId)return;
  if(!window.confirm(rehearsal?'Simulate this email? Nothing will be sent.':'Send the selected queued email using the tenant Communications Centre sender? This will contact '+(item.email||item.name)+'.'))return;
  setBusy(true);setError('');setNotice('');
  try{
   const r=await invoke({
    action:'dispatch_tournival',ownerScope:'tenant',tenantId:user.active_tenant_id,
    clubId,purpose:item.purpose,attemptId:item.deliveryId,confirmDispatch:true
   });
   if(!r.data?.success)throw Error(r.data?.error||'Dispatch was not confirmed');
   await refresh();
   setNotice(rehearsal?'Email simulated. Nothing sent.':'Email handed to the configured tenant sender and recorded as sent.');
  }catch(e){setError(e?.response?.data?.error||e.message)}
  finally{setBusy(false)}
 };
 const whatsappHandoff=async(item)=>{
  if(item.channel!=='whatsapp'||item.deliveryStatus!=='queued')return;
  if(!window.confirm(rehearsal?'Simulate preparing this WhatsApp message? Nothing will open or be sent.':'Open the approved WhatsApp message for '+item.name+'? You must press Send in WhatsApp and then confirm the outcome here.'))return;
  setBusy(true);setError('');setNotice('');
  try{
   const r=await invoke({
    action:'handoff_tournival_whatsapp',ownerScope:'tenant',tenantId:user.active_tenant_id,
    clubId,purpose:item.purpose,attemptId:item.deliveryId,confirmHandoff:true
   });
   if(!r.data?.success)throw Error(r.data?.error||'Handoff rejected');
   setHandoff({url:r.data.handoffUrl,name:item.name,attemptId:item.deliveryId});
   await refresh();
   setNotice(rehearsal?'WhatsApp prepared as a simulation only. Confirm the simulation in history.':'WhatsApp message prepared. Open the link below, press Send in WhatsApp, then confirm it here.');
  }catch(e){setError(e?.response?.data?.error||e.message)}finally{setBusy(false)}
 };
 const confirmWhatsapp=async(item)=>{
  if(item.channel!=='whatsapp'||item.deliveryStatus!=='sending')return;
  if(!window.confirm(rehearsal?'Confirm the simulated WhatsApp send? Nothing will be sent.':'Confirm that YOU pressed Send in WhatsApp for '+item.name+'?'))return;
  setBusy(true);setError('');setNotice('');
  try{
   const r=await invoke({
    action:'confirm_tournival_whatsapp',ownerScope:'tenant',tenantId:user.active_tenant_id,
    clubId,purpose:item.purpose,attemptId:item.deliveryId,confirmManualSend:true
   });
   if(!r.data?.success)throw Error(r.data?.error||'Confirmation rejected');
   await refresh();setHandoff(null);setNotice(rehearsal?'WhatsApp simulation confirmed. Nothing sent.':'Manual WhatsApp send confirmed in the Communications Centre audit.');
  }catch(e){setError(e?.response?.data?.error||e.message)}finally{setBusy(false)}
 };
 const resend=async(item)=>{
  if(item.eligibility!=='eligible'||['suppressed','queued','sending'].includes(item.deliveryStatus))return;
  const reason=window.prompt('Reason for this controlled resend (recorded in the audit):','');
  if(!reason||reason.trim().length<8)return;
  const version=Number(item.attemptNumber||1)+1;
  if(!window.confirm('Queue a new attempt for '+item.name+'? No message is sent automatically.'))return;
  setBusy(true);setError('');setNotice('');
  try{
   const r=await invoke({
    action:'resend_tournival',ownerScope:'tenant',tenantId:user.active_tenant_id,
    clubId,eventId,purpose:item.purpose,sourceRecordId:item.sourceRecordId,
    deliveryVersion:version,resendReason:reason,operationId:crypto.randomUUID(),
    channel:item.channel,recipient:{id:item.sourceRecordId,name:item.name,email:item.email,mobile:item.mobile},
    fields:item.fields
   });
   if(!r.data?.success)throw Error(r.data?.error||'Cannot queue resend');
   await refresh();
   setNotice(r.data.duplicate?'This resend is already in the queue.':'Resend queued for authorised review; no message sent.');
  }catch(e){setError(e?.response?.data?.error||e.message)}finally{setBusy(false)}
 };
 return <section className="rounded-xl border p-4 space-y-3">
  <h3 className="font-bold">Tournival player communications</h3>{rehearsal&&<p role="status">Rehearsal: previews use the approved brand. Queues and sends are simulated, and no contact details are used.</p>}
  <p className="text-sm text-muted-foreground">Select players in the composer above. Previous messages are kept separately in delivery history.</p>
  <div className="flex flex-wrap gap-2 items-center">
   {lockedEvent?<strong>{lockedEvent.name}</strong>:<select aria-label="Tournival event" className="border rounded p-2" value={eventId} onChange={e=>{setEventId(e.target.value);setAudience([]);setHandoff(null);setComposeItem(null)}}><option value="">Select Tournival</option>{events.map(e=><option value={e.id} key={e.id}>{e.name}</option>)}</select>}
   <button type="button" className="rounded border px-3 py-2" disabled={!eventId||busy||!clubId} onClick={()=>refresh()}>{busy?'Working…':'Load audience'}</button>
  </div>
  {eventId&&clubId&&<TournivalUpdateComposer key={eventId} eventId={eventId} user={user} onQueued={()=>refresh()} invoke={invoke} rehearsal={rehearsal}/>}
  {!clubId&&<p className="text-sm text-amber-700">Choose a tenant club before reviewing its audience.</p>}
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {handoff?.url&&<div className="border rounded-lg p-3 text-sm"><b>Prepared WhatsApp for {handoff.name}</b><p className="mt-1">This does not send a message automatically.</p><a className="underline" href={handoff.url} target="_blank" rel="noopener noreferrer">Open approved message in WhatsApp</a></div>}
  {notice&&<p role="status" className="text-sm text-slate-700">{notice}</p>}
  <details className="border rounded p-3"><summary className="cursor-pointer font-semibold">Communication history and delivery controls</summary>
  <div className="flex flex-wrap items-center gap-2 text-sm"><label>Delivery status <select className="border rounded p-1" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">All statuses</option>{['queued','sent','sending','failed','delivered','cancelled','suppressed'].map(v=><option key={v}>{v}</option>)}</select></label><button type="button" className="rounded border px-3 py-2" disabled={busy||selectedKeys.length===0} onClick={queueSelected}>Queue selected resends ({selectedKeys.length})</button></div>
  {warnings.length>0&&<div role="status" className="border rounded-lg p-3 text-sm">
   <div className="font-bold">Communications requiring attention ({warnings.length})</div>
   <ul className="mt-2 space-y-1">{warnings.map((w,i)=><li key={i}>{w.purpose||w.type}: {w.reason}</li>)}</ul>
   <p className="mt-2 text-xs text-muted-foreground">Approve the required template or reconcile the queue before attempting to resend; no fallback message was sent.</p>
  </div>}
  {queueAudit&&<details className="border rounded-lg p-3 text-sm">
   <summary className="cursor-pointer font-semibold">Queue integrity audit · {queueAudit.counts?.incomplete||0} incomplete · {queueAudit.counts?.unsafe||0} require provider investigation</summary>
   <p className="text-xs text-muted-foreground mt-2">Recovery never automatically resends or frees duplicate-protection keys. Sending/unknown provider outcomes require manual investigation.</p>
   <div className="mt-2 space-y-2">{(queueAudit.rows||[]).filter(x=>x.action!=='none').map(row=><div className="flex gap-2 items-center justify-between border-t py-2" key={row.key}>
    <span>{row.state} · {row.action} · {row.status||'no attempt'}</span>
    {!rehearsal&&row.state==='sending'&&row.errorCode==='unverified_provider_outcome'&&row.attemptId&&
     <button type="button" disabled={busy} onClick={()=>setHoldReview({attemptId:row.attemptId,evidence:[],reviewId:crypto.randomUUID()})} className="border rounded px-2 py-1">Review and keep on hold</button>}
    {row.action==='quarantine'&&<button type="button" disabled={busy} onClick={()=>reconcile(row)} className="border rounded px-2 py-1">Quarantine unsent attempt</button>}
   </div>)}</div>
   {holdReview&&<div className="border rounded-lg p-3 mt-2 space-y-2" role="group" aria-label="Review uncertain delivery">
     <strong>Evidence reviewed</strong>
     <p>These observations do not prove a specific email was never accepted. Record the review without changing the original attempt.</p>
     {[[ 'provider_execution_uncorrelated','Provider cancellation or error without a matching delivery ID'],
       [ 'sent_search_no_match','No exact copy found in the sender’s Sent mail'],
       [ 'provider_or_mailbox_incomplete','Provider or mailbox evidence incomplete']].map(([value,label])=><label key={value} className="flex items-center gap-2">
       <input type="checkbox" checked={holdReview.evidence.includes(value)} onChange={event=>setHoldReview({...holdReview,evidence:event.target.checked?[...holdReview.evidence,value]:holdReview.evidence.filter(x=>x!==value)})}/>{label}</label>)}
     <button type="button" disabled={busy||!holdReview.evidence.length} className="border rounded px-2 py-1" onClick={reviewHeldAttempt}>Record review and keep held</button>
     <button type="button" disabled={busy} className="underline px-2" onClick={()=>setHoldReview(null)}>Cancel</button>
   </div>}
  </details>}
  {composeItem&&<section className="border rounded-lg p-3 space-y-2" aria-label="Shared Communications Centre composer">
   <div className="flex justify-between gap-2"><h4 className="font-semibold">Review approved Tournival communication</h4><button className="underline" type="button" onClick={()=>setComposeItem(null)}>Close</button></div>
   <p className="text-sm">Recipient: {composeItem.name} · {composeItem.email||composeItem.mobile}</p>
   <p className="text-sm">Standard approved template: {composeItem.purpose}</p>
   <p className="text-xs text-muted-foreground">This communication uses the central Communications Engine. Recipient eligibility, payment state, consent, suppression and duplicate-send checks are enforced by the existing backend. Templates are managed in the Communications Centre.</p>
   <div className="flex flex-wrap gap-2"><button className="border rounded px-3 py-2" type="button" disabled={busy||composeItem.eligibility!=='eligible'} onClick={async()=>{await resend(composeItem);setComposeItem(null)}}>Queue controlled resend</button>{composeItem.channel==='email'&&composeItem.deliveryStatus==='queued'&&<button className="border rounded px-3 py-2" type="button" disabled={busy} onClick={async()=>{await dispatch(composeItem);setComposeItem(null)}}>Review and send queued email</button>}{composeItem.channel==='whatsapp'&&composeItem.deliveryStatus==='queued'&&<button className="border rounded px-3 py-2" type="button" disabled={busy} onClick={async()=>{await whatsappHandoff(composeItem);setComposeItem(null)}}>Prepare WhatsApp</button>}</div>
  </section>}
  <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="text-left p-2">Select</th><th className="text-left p-2">Audience</th><th className="text-left p-2">Message</th><th className="text-left p-2">Delivery</th><th className="text-left p-2">Action</th></tr></thead><tbody>
  {filteredAudience.map(a=><tr key={a.deliveryId||a.recipientId} className="border-t"><td className="p-2"><input type="checkbox" aria-label={'Select '+a.name} disabled={busy||a.eligibility!=='eligible'||['suppressed','queued','sending'].includes(a.deliveryStatus)} checked={selectedKeys.includes(a.deliveryId||a.recipientId)} onChange={()=>toggleSelected(a.deliveryId||a.recipientId)}/></td><td className="p-2">{a.name}<div className="text-xs text-muted-foreground">{a.email||a.mobile}</div></td><td className="p-2">{a.purpose}</td><td className="p-2">{a.deliveryStatus} · attempt {a.attemptNumber}</td><td className="p-2"><button className="underline" type="button" disabled={busy} onClick={()=>setComposeItem(a)}>Review previous message</button>{a.channel==='email'&&a.deliveryStatus==='queued'&&<button className="underline ml-3" type="button" disabled={busy} onClick={()=>dispatch(a)}>Send queued email</button>}{a.channel==='whatsapp'&&a.deliveryStatus==='queued'&&<button className="underline ml-3" type="button" disabled={busy} onClick={()=>whatsappHandoff(a)}>Prepare WhatsApp</button>}{a.channel==='whatsapp'&&a.deliveryStatus==='sending'&&<button className="underline ml-3" type="button" disabled={busy} onClick={()=>confirmWhatsapp(a)}>Confirm WhatsApp sent</button>}</td></tr>)}
  {!audience.length&&<tr><td colSpan={5} className="p-3 text-muted-foreground">No queued Tournival recipients loaded.</td></tr>}
  </tbody></table></div></details>
 </section>;
}
