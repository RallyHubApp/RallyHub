import {makeTournivalDeliveryKey,queueTournivalCommunication} from './tournivalDelivery.ts';
import {loadApprovedTournivalTemplate,renderApprovedTournivalTemplate} from './tournivalTemplates.ts';
import {dispatchNewTournivalNotice} from './tournivalAutoDispatch.ts';
import {reasonForTournivalDelivery} from './tournivalEligibility.ts';
import {resolveEmailTransport} from './emailRouter.ts';
import {decodeSportState} from './sportStorage.ts';

const purpose='tournival_results';
const maxAutoRecipients=32, chunkSize=4, maxRoster=500, freshnessMs=30*60*1000, workBudgetMs=42000;
const canonicalEmail=(value:any)=>String(value??'').trim().toLowerCase();
const hasValidEmail=(email:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const countTypes=['accepted','alreadyAccepted','queued','review','missingEmail','ineligible','suppressed','failed','notQueued'] as const;
type CountKey=typeof countTypes[number];

export class TournivalResultsReadError extends Error {
 rateLimited:boolean;
 constructor(rateLimited:boolean){super(rateLimited?'Results email read was rate limited':'Results email read did not complete');this.rateLimited=rateLimited;}
}
function rateLimited(error:any){
 return Number(error?.status||error?.response?.status)===429||/rate.?limit|too many requests/i.test(String(error?.message||''));
}
function retryDelay(error:any){
 const retryAfter=error?.response?.headers?.get?.('retry-after')??error?.response?.headers?.['retry-after'];
 const hint=Number(retryAfter||String(error?.message||'').match(/retry after (\d+(?:\.\d+)?)s/i)?.[1]);
 return Number.isFinite(hint)&&hint>=0?Math.max(250,Math.ceil(hint*1000)):300;
}
export async function readTournivalResults<T>(read:()=>Promise<T>,wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms))):Promise<T>{
 try{return await read();}catch(e:any){
  const limited=rateLimited(e),delay=retryDelay(e);
  // Respect long Retry-After hints; return control to the organiser instead of
  // retrying early or tying up the sporting request. Only retry this exact read.
  if(!limited||delay>2400)throw new TournivalResultsReadError(limited);
  await wait(delay);
  try{return await read();}catch(retryError){throw new TournivalResultsReadError(rateLimited(retryError));}
 }
}
export function hasFreshTournivalResultsTrigger(state:any,requestedRevision:any,at:number){
 const trigger=state?.resultsNoticeTrigger, time=Date.parse(trigger?.at??'');
 return state?.status==='Completed'&&Number.isSafeInteger(requestedRevision)&&requestedRevision>0&&
  trigger?.revision===requestedRevision&&requestedRevision<=state.revision&&Number.isFinite(time)&&at>=time&&at-time<=freshnessMs;
}
export function initialiseTournivalResultsTrigger(current:any,next:any,at:string){
 // Never trust a trigger from the full state supplied by the UI. Retain the
 // original completion proof on subsequent authorised score/projection saves.
 const pending=next?.status==='Completed'&&current?.status!=='Completed';
 if(pending)next.resultsNoticeTrigger={revision:next.revision,at};
 else if(current?.resultsNoticeTrigger)next.resultsNoticeTrigger=current.resultsNoticeTrigger;
 else delete next.resultsNoticeTrigger;
 return pending;
}
function existingDisposition(rows:any[]):CountKey{
 if(rows.length!==1)return 'review';
 const row=rows[0];
 if(['sent','delivered','opened','clicked','action_completed'].includes(row.status))return 'alreadyAccepted';
 if(row.status==='suppressed')return 'suppressed';
 if(row.status==='failed'&&row.error_code==='email_daily_quota_exceeded')return 'failed';
 if(row.status==='queued'&&row.provider==='none'&&row.campaign_id&&row.campaign_id!=='pending'&&row.message_id&&row.recipient_id&&!row.error_code)
  return 'queued'; // Centre can reconcile this; no opportunistic auto-resend.
 return 'review';
}

export async function runTournivalResultsNotice(base44:any,tournament:any,requestedRevision:any,{
 clock=Date.now,wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms))
}={}){
 const fail=(status:number,error:string)=>({status,body:{success:false,error}});
 if(String(tournament?.format||'').toLowerCase()!=='tournival')return fail(400,'Not Tournival');
 const tenantId=String(tournament.tenant_id||''),clubId=String(tournament.host_club_id||''),eventId=String(tournament.id||'');
 if(!tenantId||!clubId||!eventId||tournament.status!=='Completed')return fail(409,'Finalise competition first');
 const entities=base44.asServiceRole.entities;
 const read=<T>(fn:()=>Promise<T>)=>readTournivalResults(fn,wait);
 try{
 const sessions:any=await read(()=>entities.TournivalSession.filter({tournament_id:eventId,tenant_id:tenantId,club_id:clubId},'-created_at',2));
 if(sessions?.length!==1||sessions[0].rehearsal)return fail(409,'Official session required');
 const state=await decodeSportState(sessions[0].state_json);
 if(!hasFreshTournivalResultsTrigger(state,requestedRevision,clock()))
  return fail(409,'Results email automation is only available after a fresh official finalisation. Review past attempts in Communications Centre.');
 const deadline=clock()+workBudgetMs;
 const counts=Object.fromEntries(countTypes.map(k=>[k,0])) as Record<CountKey,number>;
 const scope={tenant_id:tenantId,club_id:clubId,tournament_id:eventId,registration_status:'confirmed'};
 const sameScope=(r:any)=>r?.tournament_id===eventId&&r.tenant_id===tenantId&&r.club_id===clubId&&r.registration_status==='confirmed';
 const loadRoster=async()=>{
  const roster:any=await read(()=>entities.TournivalRegistration.filter(scope,'-registered_at',maxRoster));
  if(!Array.isArray(roster)||roster.length>=maxRoster||roster.some(r=>!sameScope(r)))throw new TournivalResultsReadError(false);
  return roster;
 };
 const roster=await loadRoster(),hasCheckIns=roster.some(r=>!!r.checked_in_at);
 const preparation=()=>({tenantId,clubId,purpose});
 const confirmed=new Map<string,any>(),ambiguousIds=new Set<string>();
 for(const r of roster){if(!r.id||confirmed.has(r.id)){if(r.id)ambiguousIds.add(r.id);else counts.review++;continue;}confirmed.set(r.id,r);}
 const candidates=[];
 for(const r of confirmed.values()){
  if(ambiguousIds.has(r.id)){counts.review++;continue;}
  const email=canonicalEmail(r.email);
  if(r.rehearsal||reasonForTournivalDelivery(purpose,r,null,hasCheckIns)){counts.ineligible++;continue;}
  if(!hasValidEmail(email)){counts.missingEmail++;continue;}
  const sourceRecordId='results:'+r.id;
  const key=makeTournivalDeliveryKey({tenantId,eventId,purpose,recipientId:sourceRecordId,channel:'email',version:'1'});
  candidates.push({r,email,key,sourceRecordId});
 }
 // Read the existing delivery ledger only; old accepted/ambiguous attempts
 // are never sent. The existing conditional event reservation still decides
 // ownership if another controller races after this batched read.
 const fresh=[];let quotaStopped=false;
 for(let i=0;i<candidates.length;i+=maxAutoRecipients){
  const window=candidates.slice(i,i+maxAutoRecipients),keys=window.map(c=>c.key),keySet=new Set(keys);
  let entries:any;
  try{entries=await read(()=>entities.CommunicationDeliveryAttempt.filter({tenant_id:tenantId,channel:'email',idempotency_key:{$in:keys}},'-created_date',keys.length*2));}
  catch{counts.notQueued+=window.length;continue;}
  if(!Array.isArray(entries)||entries.length>=keys.length*2||entries.some((x:any)=>x.tenant_id!==tenantId||x.channel!=='email'||!keySet.has(x.idempotency_key))){
   counts.review+=window.length;continue;
  }
  for(const candidate of window){
   const already=entries.filter((row:any)=>row.idempotency_key===candidate.key);
   if(already.length)counts[existingDisposition(already)]++;
   else if(fresh.length<maxAutoRecipients)fresh.push(candidate);
   else counts.notQueued++;
  }
 }
 if(fresh.length){
  let approved:any=null;
  try{approved=await read(()=>loadApprovedTournivalTemplate(base44,preparation()));}
  catch{counts.notQueued+=fresh.length;}
  if(approved)for(let i=0;i<fresh.length;i+=chunkSize){
   const group=fresh.slice(i,i+chunkSize);
   // One fresh event roster and sender snapshot per short batch, instead of
   // reading whole registration/sender lists for every single recipient.
   let checked:any[]=[],transport:any=null,checkedAt=clock();
   const identities=new Map<string,string|null>();
   try{checked=await loadRoster();}catch{counts.notQueued+=group.length;continue;}
   if(!quotaStopped){
    try{
     transport=await read(()=>resolveEmailTransport(base44,{scopeType:'tenant',...preparation()}));
     if(transport?.status==='configured'&&transport.provider!=='base44_core'){
      const emails=[...new Set(group.map(c=>c.email))];
      const people:any=await read(()=>entities.Person.filter({tenant_id:tenantId,primary_email:{$in:emails}},'-updated_date',40));
      if(!Array.isArray(people)||people.length>=40||people.some(p=>p.tenant_id!==tenantId||!emails.includes(p.primary_email))){
       transport=null;
      }else for(const address of emails){
       const rows=people.filter(p=>p.primary_email===address);
       identities.set(address,rows.length>1?null:rows[0]?.id||'');
      }
     }
    }catch{transport=null;/* Stay safely queued. */}
   }
   for(const c of group){
    if(clock()>=deadline){counts.notQueued++;continue;}
    const same=checked.filter(r=>r.id===c.r.id),reg=same[0];
    if(same.length!==1||reg.rehearsal||reasonForTournivalDelivery(purpose,reg,null,checked.some(r=>!!r.checked_in_at))){counts.ineligible++;continue;}
    const email=canonicalEmail(reg.email);
    if(!hasValidEmail(email)){counts.missingEmail++;continue;}
    if(email!==c.email){counts.notQueued++;continue;} // never send to a changed address silently
    const details={
     tenantId,clubId,eventId,purpose,sourceRecordId:c.sourceRecordId,operationId:'results:'+eventId,
     recipient:{id:reg.id,name:reg.full_name,email,mobile:reg.mobile},
     fields:{FIRST_NAME:String(reg.full_name||'Player').split(' ')[0],EVENT_NAME:String(tournament.name||''),
      RESULTS_LINK:'https://rallyhub.ie/tournival/live/'+encodeURIComponent(eventId)}
    };
    let rendered:any,queued:any;
    try{rendered=renderApprovedTournivalTemplate({...approved,channel:'email',fields:details.fields});}
    catch{counts.notQueued++;continue;}
    try{queued=await queueTournivalCommunication(base44,{...details,channel:'email',rendered,deliveryVersion:1},{checkedExisting:true,returnReceipt:true});}
    catch{/* Never retry an atomic write or uncertain reservation. */counts.review++;continue;}
    if(!queued.queued){counts.review++;continue;}
    if(quotaStopped||!transport){counts.queued++;continue;}
    try{
     const dispatched:any=await dispatchNewTournivalNotice(base44,details,queued,{
      event:tournament,registration:reg,hasCheckIns:checked.some(r=>!!r.checked_in_at),checkedAt,transport,personId:identities.get(email),read
     });
     if(dispatched.quotaRejected)quotaStopped=true;
     if(dispatched.sent)counts.accepted++;
     else if(dispatched.suppressed)counts.suppressed++;
     else if(dispatched.ineligible)counts.ineligible++;
     else if(dispatched.uncertain)counts.review++;
     else if(dispatched.quotaRejected)counts.failed++;
     else counts.queued++;
    }catch(e){if(e instanceof TournivalResultsReadError)counts.queued++;else counts.review++;}
   }
  }
 }
 const partial=counts.review+counts.queued+counts.failed+counts.notQueued>0;
 if(partial||counts.missingEmail){
  // Keep the unresolved result in the current Centre warnings panel even if
  // the organiser dismisses the toast. No addresses, names or private links.
  try{
   await entities.CommunicationEvent.create({tenant_id:tenantId,event_type:'tournival_queue_blocked',
    occurred_at:new Date().toISOString(),metadata:{source_module:'Tournival',eventId,purpose,resultsRevision:requestedRevision,
     error:'Results email: '+counts.queued+' queued, '+counts.review+' need review, '+counts.notQueued+' not queued, '+counts.failed+' rejected, '+counts.missingEmail+' without an address',counts}
   });
  }catch{/* No retry of an uncertain audit write. */}
 }
 return {status:200,body:{success:true,partial,counts,quotaStopped}};
 }catch(e){if(e instanceof TournivalResultsReadError)return fail(e.rateLimited?429:503,e.message);throw e;}
}
