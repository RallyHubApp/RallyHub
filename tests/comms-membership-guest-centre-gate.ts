import assert from 'node:assert/strict';
import {communicationsCentreContract,type ApprovedTemplate,type Facts,type Intent,type Snapshot} from './fixtures/centre-47edba5/communicationsContract.ts';
import {defineSourceFactsAdapter} from './fixtures/centre-47edba5/scopedSourceFactsAdapter.ts';
import {resolveMembershipPaidCommsFacts} from '../base44/shared/sessionMembershipCommsFacts.mjs';
import {guestFollowupFingerprint,resolveAttendedGuestFollowupFacts,resolvePinnedGuestFollowupTemplate} from '../base44/shared/clubCommsWorkflowInventory.mjs';

const scope={kind:'tenant',tenantId:'tenant',clubId:'club'} as const;
const principal={kind:'operator',actorId:'staff',scope} as const;
const standing={kind:'workflow',workflowId:'payment',verifiedEventId:'event',scope} as const;
const sourceScope={tenant_id:'tenant',club_id:'club'};
const selector=(...rows:Record<string,unknown>[])=>({filter:async (q:Record<string,unknown>)=>rows.filter(r=>Object.entries(q).every(([k,v])=>r[k]===v))});
const guest:Intent={scope,channel:'email',source:{module:'booking',purpose:'guest_session_followup',recordId:'g',occurrenceId:'guest_session_followup:tenant:s:g'}};
const member:Intent={scope,channel:'email',source:{module:'member',purpose:'membership_paid_welcome',recordId:'a',occurrenceId:'payment:p'}};

async function fixture(){
 const attendance={...sourceScope,session_link_id:'s',booking_id:'g',status:'attended'};
 const booking={...sourceScope,id:'g',session_link_id:'s',booking_status:'confirmed',participant_type:'guest',full_name:'Fiona Guest',email:'guest@example.invalid'};
 const app={...sourceScope,id:'a',status:'approved',payment_status:'paid',club_membership_id:'m',email:'member@example.invalid',
 person_id:'person',payment_record_id:'p',full_name:'Fiona Member',config_id:'cfg',membership_fee:50,currency:'EUR',
 confirmation_code:'M123',membership_season:'2026',paid_at:'2026-12-15T12:00:00Z'};
 const payment={...sourceScope,id:'p',provider:'sumup',person_id:'person',payment_status:'paid',provider_transaction_id:'synthetic-ref',currency:'EUR',amount:50,
 purpose_type:'membership',purpose_id:'m',club_membership_id:'m',payment_type:'membership',amount_refunded:0};
 const db={GuestSessionBooking:selector(booking),GuestSessionLink:selector({...sourceScope,id:'s'}),GuestSessionAttendance:selector(attendance),
 MembershipApplication:selector(app),Club:selector({id:'club',tenant_id:'tenant',name:'Club'}),
 ClubMembership:selector({...sourceScope,id:'m',person_id:'person',membership_status:'paid_active'}),
 MembershipApplicationConfig:selector({...sourceScope,id:'cfg',season_label:'2026',currency:'EUR'}),PaymentRecord:selector(payment)};
 const common={tenant_id:'tenant',owner_scope:'tenant',status:'approved',version:'1',brand_kit_id:'kit',
 approved_at:'2026-10-15T18:51:03Z',subject_template:'Hello',plain_text_template:'Play again',html_template:'<a href="https://example.invalid/play">Play again</a>'};
 const original={...common,id:'pin',purpose:guest.source.purpose};
 const duplicate={...original,id:'duplicate',approved_at:null};
 const welcome={...common,id:'welcome',purpose:member.source.purpose,subject_template:'Welcome',plain_text_template:'Paid',html_template:'<p>Paid</p>'};
 const pin={tenantId:'tenant',approvedId:original.id,duplicateId:duplicate.id,approvedFingerprint:await guestFollowupFingerprint(original)};
 const kit={tenant_id:'tenant',club_id:'club',id:'kit',version:'1',status:'active'};
 const reserved=new Map<string,Snapshot>();
 let legacy:'clear_new'|'unreviewed'|'uncertain'|'already_accounted_for'='clear_new', legacyKey='';
 const service=communicationsCentreContract({
 adapters:{
 booking:defineSourceFactsAdapter('booking',{guest_session_followup:async(i,p)=>{
  if(i.scope.kind!=='tenant'||p.kind!=='operator')return null;
  const f=await resolveAttendedGuestFollowupFacts(db,{...i,mode:'manual_review',source:{...i.source,module:'Session Bookings'}});
  return {recordId:f.recipient.recordId,scope:i.scope,subjectId:f.eventId,canonicalOccurrenceId:f.businessVersion,
   recipient:{id:f.recipient.recordId,channelAddress:f.recipient.email},merge:f.mergeFields,cta:{LINK:'https://example.invalid/play'},eligible:true,rehearsal:false};}}),
 member:defineSourceFactsAdapter('member',{membership_paid_welcome:async(i)=>{
  if(i.scope.kind!=='tenant')return null;
  const f=await resolveMembershipPaidCommsFacts(db,{...i,source:{...i.source,module:'Membership'}});
  return {recordId:f.recipient.recordId,scope:i.scope,subjectId:f.recipient.recordId,canonicalOccurrenceId:f.businessVersion,
   recipient:{id:f.recipient.recordId,channelAddress:f.recipient.email},merge:{FIRST_NAME:f.mergeFields.FIRST_NAME,MEMBERSHIP_REFERENCE:f.mergeFields.MEMBERSHIP_REFERENCE},
   cta:{},eligible:true,rehearsal:false};}}),
 },
 assertOperatorCanUseScope:async(actor,i)=>actor==='staff'&&i.scope.kind==='tenant'&&i.scope.tenantId==='tenant'&&i.scope.clubId==='club',
 // A positive fixture result deliberately cannot override the core's named allowlist.
 assertStandingWorkflowApproval:async()=>true,
 findApprovedTemplate:async (i):Promise<ApprovedTemplate|null>=>{
  if(i.scope.kind!=='tenant'||kit.tenant_id!==i.scope.tenantId||kit.club_id!==i.scope.clubId||kit.status!=='active')return null;
  const isGuest=i.source.purpose===guest.source.purpose;
  const t=isGuest?await resolvePinnedGuestFollowupTemplate([duplicate,original],i.scope,pin):welcome.status==='approved'&&welcome.tenant_id===i.scope.tenantId
    ?{id:welcome.id,version:welcome.version,brandKitId:welcome.brand_kit_id}:null;
  if(!t||t.brandKitId!==kit.id)return null;
  const fields=isGuest?['recipient.first_name']:['FIRST_NAME','MEMBERSHIP_REFERENCE'];
  return {...t,brandKitVersion:kit.version,scope:i.scope,purpose:i.source.purpose,channel:i.channel,
   allowedMergeFields:fields,requiredMergeFields:fields,allowedCtas:isGuest?{LINK:['https://example.invalid']}:{},requiredCtas:isGuest?['LINK']:[]};
 },
 // Probe renderer identity and proof binding only; no production renderer or links.
 renderApproved:async(t,f:Facts)=>({subject:t.id+' '+Object.values(f.merge)[0],text:'fixture approved copy',html:'<p>'+t.brandKitId+' '+t.brandKitVersion+'</p>'}),
 legacyDisposition:async(s)=>{legacyKey=s.facts.canonicalOccurrenceId;return legacy;},
 enqueueCentreSnapshot:async(s)=>{
  if(reserved.has(s.idempotencyKey))return {state:'duplicate'};
  reserved.set(s.idempotencyKey,s);return {state:'queued',attemptId:'fixture-only'};
 },
 });
 return {service,reserved,kit,duplicate,welcome,attendance,booking,payment,legacy:(v:typeof legacy)=>legacy=v,legacyKey:()=>legacyKey};
}
const proof=(digest:string)=>({mode:'reviewed',explicitApproval:true,reviewDigest:digest} as const);

Deno.test('attended guest: scope, manual approval, pinned exact template and active Brand Kit',async()=>{
 const x=await fixture();
 const p=await x.service.preview(guest,principal);
 assert.equal(p.deliveryPerformed,false);assert.equal(x.reserved.size,0);assert.match(p.rendered.subject,/^pin Fiona/);
 await assert.rejects(x.service.preview(guest,{...principal,scope:{...scope,clubId:'other'}}),/scope does not match/);
 await assert.rejects(x.service.enqueue(guest,standing,{mode:'standing'}),/No approved automatic communication/);
 x.attendance.status='absent';await assert.rejects(x.service.enqueue(guest,principal,proof(p.reviewDigest)),/Only attended/);x.attendance.status='attended';
 x.kit.status='inactive';await assert.rejects(x.service.preview(guest,principal),/Brand Kit required/);x.kit.status='active';
 x.duplicate.html_template='edited';await assert.rejects(x.service.preview(guest,principal),/copy or scope changed/);x.duplicate.html_template='<a href="https://example.invalid/play">Play again</a>';
 x.legacy('already_accounted_for');assert.equal((await x.service.enqueue(guest,principal,proof(p.reviewDigest))).state,'duplicate');
 assert.equal(x.legacyKey(),'guest_session_followup:tenant:s:g');assert.equal(x.reserved.size,0);
 x.legacy('uncertain');assert.equal((await x.service.enqueue(guest,principal,proof(p.reviewDigest))).state,'held');
 x.legacy('clear_new');
 const results=await Promise.all(Array.from({length:5},()=>x.service.enqueue(guest,principal,proof(p.reviewDigest))));
 assert.equal(results.filter(a=>a.state==='queued').length,1);assert.equal(x.reserved.size,1);
});

Deno.test('paid membership: exact payment and approved welcome, no standing authorisation or duplicate reservation',async()=>{
 const x=await fixture();
 const p=await x.service.preview(member,principal);
 assert.match(p.rendered.subject,/^welcome Fiona/);assert.equal(x.reserved.size,0);
 await assert.rejects(x.service.enqueue(member,standing,{mode:'standing'}),/No approved automatic communication/);
 await assert.rejects(x.service.enqueue(member,principal,{mode:'standing'}),/Review the current/);
 await assert.rejects(x.service.preview({...member,source:{...member.source,occurrenceId:'payment:other'}},principal),/eligibility could not be verified/);
 x.payment.amount_refunded=50;await assert.rejects(x.service.enqueue(member,principal,proof(p.reviewDigest)),/payment does not match/);x.payment.amount_refunded=0;
 x.welcome.status='draft';await assert.rejects(x.service.preview(member,principal),/Brand Kit required/);x.welcome.status='approved';
 x.kit.version='2';await assert.rejects(x.service.enqueue(member,principal,proof(p.reviewDigest)),/Review the current/);x.kit.version='1';
 const results=await Promise.all(Array.from({length:5},()=>x.service.enqueue(member,principal,proof(p.reviewDigest))));
 assert.equal(results.filter(a=>a.state==='queued').length,1);assert.equal(x.reserved.size,1);
 assert.equal([...x.reserved.values()][0].destination,'member@example.invalid');
});
