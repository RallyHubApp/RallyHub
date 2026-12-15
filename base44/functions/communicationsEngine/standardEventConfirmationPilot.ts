import {communicationsCentreContract,type ApprovedTemplate,type Facts,type Intent,type Scope,type Snapshot} from './communicationsContract.ts';
import {defineSourceFactsAdapter} from './scopedSourceFactsAdapter.ts';
import {renderBasicBrandedEmail} from './communicationsBasicRenderer.ts';
import {resolveStandardEventCommsFacts} from '../../shared/standardEventCommsFacts.mjs';

const purpose='event_booking_confirmed';
// Real free, admin-approved and SumUp booking confirmations remain on their
// existing route. No production event/caller is changed by this test module.
// Do not replace these values without verifying the unified routing/legacy gate.
export const standardEventConfirmationCutover=Object.freeze({
 liveRoute:'legacy_only',parkInCentre:false,shadowWrite:false,transportEnabled:false
});
export const standardEventConfirmationRoute=()=>standardEventConfirmationCutover;
type TenantScope=Extract<Scope,{kind:'tenant'}>;
type VerifiedTransition={id:string;tenantId:string;clubId:string;registrationId:string;kind:'free_confirmation'|'verified_sumup_payment';
 from:'applied'|'approval_processing'|'approved_payment_hold';to:'confirmed';occurredAt:string;businessVersion:string};
type PilotDeps={
 db:any;readSyntheticTransition:(id:string)=>Promise<VerifiedTransition|null>;
 lookupLegacyDisposition:(snapshot:Snapshot)=>Promise<'clear_new'|'unreviewed'|'uncertain'|'already_accounted_for'>;
 venueOrigins:readonly string[];
};
const mergeKeys=['FIRST_NAME','EVENT_NAME','EVENT_DATE','EVENT_VENUE','EVENT_START_TIME','EVENT_END_TIME','EVENT_TIME','EVENT_FEE','BOOKING_REFERENCE','PAYMENT_STATUS'] as const;
const ctaKeys=['GOOGLE_MAPS_URL','VENUE_MAP_URL'] as const;
const escapeHtml=(v:string)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const unique=async(db:any,entity:string,filter:any)=>{
 const rows=await db[entity].filter(filter,'-updated_date',2);return rows?.length===1?rows[0]:null;
};
// Uses only the existing event atomic-reservation field and canonical Centre
// entities. All rows remain explicitly held. No dispatcher is attached.
async function reserveSyntheticOutbox(db:any,snapshot:Snapshot,actorId:string){
 const scope=snapshot.scope;
 if(scope.kind!=='tenant'||!scope.tenantId.startsWith('qa_')||!scope.clubId.startsWith('qa_')||
    !snapshot.destination.endsWith('.invalid'))throw Error('Pilot can only project synthetic rows');
 const tenant_id=scope.tenantId,club_id=scope.clubId,idempotency_key=snapshot.idempotencyKey;
 const existing=await db.CommunicationDeliveryAttempt.filter({tenant_id,idempotency_key},'-created_date',2);
 if(existing?.length)return {state:'duplicate' as const,attemptId:existing[0].id};
 const reserved=await db.Tournament.updateMany({id:snapshot.facts.subjectId,tenant_id,host_club_id:club_id,
   tournival_communication_keys:{$ne:idempotency_key}},{$addToSet:{tournival_communication_keys:idempotency_key}});
 if(reserved.updated!==1)return {state:'held' as const};
 try{
  const c=await db.CommunicationCampaign.create({owner_scope:'tenant',tenant_id,club_id,source_module:'Events',
   source_record_id:snapshot.facts.subjectId,kind:'transactional',purpose,name:'Standard Event confirmation (synthetic)',
   status:'queued',brand_kit_id:snapshot.template.brandKitId,idempotency_key,metadata:{dry_run:true,source_record_id:snapshot.source.recordId}});
  const m=await db.CommunicationMessage.create({campaign_id:c.id,tenant_id,channel:'email',template_id:snapshot.template.id,
   subject:snapshot.rendered.subject,html_body:snapshot.rendered.html,plain_text_body:snapshot.rendered.text,
   status:'queued',metadata:{dry_run:true,template_version:snapshot.template.version,brand_kit_version:snapshot.template.brandKitVersion}});
  const r=await db.CommunicationRecipient.create({campaign_id:c.id,tenant_id,source_module:'Events',source_record_id:snapshot.recipientId,
   email:snapshot.destination,eligible_channels:['email'],selected_channels:['email'],eligibility_status:'eligible',dedupe_key:idempotency_key});
  const a=await db.CommunicationDeliveryAttempt.create({tenant_id,campaign_id:c.id,message_id:m.id,recipient_id:r.id,
   channel:'email',status:'queued',provider:'none',idempotency_key,attempt_number:1,error_code:'standard_event_synthetic_hold',
   metadata:{dry_run:true,source_occurrence_id:snapshot.source.occurrenceId,source_module:'Events'}});
  await db.CommunicationEvent.create({tenant_id,campaign_id:c.id,message_id:m.id,recipient_id:r.id,delivery_attempt_id:a.id,
   actor_user_id:actorId,event_type:'synthetic_event_confirmation_held',occurred_at:new Date().toISOString(),metadata:{dry_run:true}});
  return {state:'queued' as const,attemptId:a.id};
 }catch{
  // Preserve the reservation after any write whose result may have been lost.
  return {state:'held' as const};
 }
}
export async function dryRunStandardEventConfirmation(deps:PilotDeps,scope:TenantScope,transitionId:string){
 if(scope.kind!=='tenant'||!scope.tenantId.startsWith('qa_')||!scope.clubId.startsWith('qa_')||!transitionId.startsWith('qa_'))
   throw Error('Standard Event pilot is synthetic and disabled for real bookings');
 const t=await deps.readSyntheticTransition(transitionId);
 if(!t||t.id!==transitionId||t.tenantId!==scope.tenantId||t.clubId!==scope.clubId||t.to!=='confirmed'||
    !t.registrationId.startsWith('qa_')||!Number.isFinite(Date.parse(t.occurredAt))||
    (t.kind!=='free_confirmation'&&t.kind!=='verified_sumup_payment'))throw Error('Verified confirmation transition required');
 const db=deps.db;
 const intent:Intent={scope,source:{module:'events',purpose,recordId:t.registrationId,occurrenceId:t.businessVersion},channel:'email'};
 const tenantClub={tenant_id:scope.tenantId,club_id:scope.clubId,owner_scope:'tenant'};
 let resolved:any=null;
 const adapter=defineSourceFactsAdapter('events',{[purpose]:async()=>{
   const p=await resolveStandardEventCommsFacts(db,{source:{module:'Events',purpose,recordId:t.registrationId},scope,channel:'email'});
   if(!p.eventId.startsWith('qa_')||p.approvedTemplatePurpose!==purpose||p.businessVersion!==t.businessVersion||p.confirmedAt!==t.occurredAt||
      !p.recipient.email.endsWith('.invalid')||
      (t.kind==='free_confirmation'?(p.paymentFacts.status!=='not_required'||!['applied','approval_processing'].includes(t.from)):
        (p.paymentFacts.status!=='paid'||t.from!=='approved_payment_hold')))return null;
   return {recordId:p.source.recordId,scope,subjectId:p.eventId,canonicalOccurrenceId:p.businessVersion,recipient:{id:p.recipient.recordId,channelAddress:p.recipient.email},
     merge:Object.fromEntries(mergeKeys.map(k=>[k,p.mergeFields[k]])),cta:Object.fromEntries(ctaKeys.map(k=>[k,p.mergeFields[k]])),
     eligible:true,rehearsal:false};
 }});
 const centre=communicationsCentreContract({
  adapters:{events:adapter},
  assertOperatorCanUseScope:async()=>false,
  assertStandingWorkflowApproval:async(principal,i)=>principal.workflowId==='qa_standard_event_confirmation'&&principal.verifiedEventId===t.id&&i.channel==='email'&&i.source.purpose===purpose,
  findApprovedTemplate:async()=>{
   const template=await unique(db,'CommunicationTemplate',{...tenantClub,purpose,status:'approved'});
   if(!template||!template.approved_by_user_id||!Number.isFinite(Date.parse(template.approved_at)))return null;
   const brand=await unique(db,'CommunicationBrandKit',{...tenantClub,id:template.brand_kit_id,status:'active'});
   const club=await unique(db,'Club',{id:scope.clubId,tenant_id:scope.tenantId});
   if(!brand||!club)return null;
   resolved={template,brand,club};
   const policy:ApprovedTemplate={id:template.id,version:template.version,brandKitId:brand.id,brandKitVersion:brand.version,scope,purpose,channel:'email',
    allowedMergeFields:mergeKeys,requiredMergeFields:['FIRST_NAME','EVENT_NAME','EVENT_DATE','EVENT_VENUE','EVENT_START_TIME','EVENT_END_TIME','BOOKING_REFERENCE'],
    allowedCtas:Object.fromEntries(ctaKeys.map(k=>[k,deps.venueOrigins])),requiredCtas:ctaKeys};
   return policy;
  },
  renderApproved:async(template:ApprovedTemplate,facts:Facts)=>{
   if(!resolved||resolved.template.id!==template.id||resolved.brand.id!==template.brandKitId)throw Error('Approved presentation changed');
   const {template:copy,brand,club}=resolved;
   const data={...facts.merge,...facts.cta};
   const render=(input:string,html=false)=>String(input||'').replace(/{{\s*([^{}]+?)\s*}}/g,(_match,k)=>{
    if(!Object.hasOwn(data,k))throw Error('Unapproved Event template merge field: '+k);
    const v=String(data[k]??'');
    return html?escapeHtml(v):v;
   });
   const subject=render(copy.subject_template).replace(/[\r\n]/g,' ').trim();
   const text=render(copy.plain_text_template),body=render(copy.html_template,true);
   const html=body.trim()?renderBasicBrandedEmail(body,brand,club,club.name,copy.name):'';
   return {subject,text,html};
  },
  legacyDisposition:deps.lookupLegacyDisposition,
  enqueueCentreSnapshot:(snapshot,approval)=>reserveSyntheticOutbox(db,snapshot,approval.actorId)
 });
 const result=await centre.enqueue(intent,{kind:'workflow',workflowId:'qa_standard_event_confirmation',verifiedEventId:t.id,scope},{mode:'standing'});
 return {...result,delivered:false,dryRun:true,liveRoute:standardEventConfirmationCutover.liveRoute};
}
