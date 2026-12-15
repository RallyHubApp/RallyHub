import assert from 'node:assert/strict';
import {tenantMembershipGuestDryRun,tenantMembershipGuestLiveRoute} from '../base44/functions/communicationsEngine/tenantMembershipGuestPilot.ts';
import {dispatchCentreAttempt} from '../base44/functions/communicationsEngine/centreDispatcher.ts';
import type {Intent,Snapshot} from '../base44/functions/communicationsEngine/communicationsContract.ts';
import {guestFollowupFingerprint} from '../base44/shared/clubCommsWorkflowInventory.mjs';
type Deps=Parameters<typeof tenantMembershipGuestDryRun>[0];
const scope={kind:'tenant',tenantId:'qa_tenant',clubId:'qa_club'} as const;
const principal={kind:'operator',actorId:'staff',scope} as const;
const time='2026-12-15T13:03:00Z',nonce='qa_verified_paid_event_nonce_001';
const workflow={kind:'workflow',workflowId:'qa_membership_flow',verifiedEventId:nonce,scope} as const;
const guest:Intent={scope,source:{module:'booking',purpose:'guest_session_followup',recordId:'qa_booking',occurrenceId:'guest_session_followup:qa_tenant:qa_session:qa_booking'},channel:'email'};
const member:Intent={scope,source:{module:'member',purpose:'membership_paid_welcome',recordId:'qa_application',occurrenceId:'payment:qa_payment'},channel:'email'};
const within={tenant_id:scope.tenantId,club_id:scope.clubId};
const only=(...rows:any[])=>({filter:async(f:any)=>rows.filter(row=>Object.entries(f).every(([k,v])=>row[k]===v)).map(r=>structuredClone(r))});
async function fixture(){
 const reg={...within,id:'qa_application',email:'qa_member@example.invalid',full_name:'Fiona Member',person_id:'qa_person',
    status:'approved',payment_status:'paid',paid_at:time,club_membership_id:'qa_member',payment_record_id:'qa_payment',
    config_id:'qa_config',membership_season:'2026',confirmation_code:'QA12',membership_fee:21,currency:'EUR'};
 const payment={...within,id:'qa_payment',provider:'sumup',payment_status:'paid',payment_type:'membership',purpose_type:'membership',
    provider_checkout_id:'qa_checkout',provider_transaction_id:'qa_transaction',person_id:'qa_person',club_membership_id:'qa_member',
    purpose_id:'qa_member',amount:21,amount_refunded:0,currency:'EUR'};
 const booking={...within,id:'qa_booking',person_id:'qa_guest',session_link_id:'qa_session',participant_type:'guest',booking_status:'confirmed',
    email:'qa_guest@example.invalid',full_name:'Eve<Visitor> Example'};
 const attendance={...within,session_link_id:'qa_session',booking_id:'qa_booking',status:'attended'};
 const common={...within,owner_scope:'tenant',status:'approved',version:'1',approved_by_user_id:'qa_owner',approved_at:'2026-12-15T12:00:00Z',brand_kit_id:'qa_brand'};
 const original={...common,id:'qa_guest_original',name:'Guest thank-you',purpose:guest.source.purpose,subject_template:'Welcome {{recipient.first_name}}',
   plain_text_template:'Thanks {{recipient.first_name}}. Book again at {{FOLLOWUP_LINK}}',html_template:'<p>Thanks {{recipient.first_name}}</p><a href="{{FOLLOWUP_LINK}}">Book again</a>'};
 const twin={...original,id:'qa_guest_twin',approved_at:''};
 const welcome={...common,id:'qa_member_welcome',name:'Membership confirmed',purpose:member.source.purpose,subject_template:'Welcome {{FIRST_NAME}}',
    plain_text_template:'Membership confirmed {{MEMBERSHIP_REFERENCE}}',html_template:'<strong>Paid {{MEMBERSHIP_REFERENCE}}</strong>'};
 const brand={...within,owner_scope:'tenant',id:'qa_brand',version:'1',status:'active',colours:{primary:'#123abc'}};
 const binding={id:'qa_sender_route',version:'5',accountId:'qa_club_inbox'};
 const route={id:binding.id,version:binding.version,state:'configured',scope,accountId:binding.accountId,channel:'email',purpose:'club_comms',
   credentialMode:'tenant_gateway',senderClass:'tenant_dedicated',senderEmail:'qa_club_sender@example.invalid'};
 const identity={scope,status:'verified',credentialMode:'tenant_gateway',routeId:binding.id,routeVersion:binding.version,actualAccountId:binding.accountId,actualSenderEmail:route.senderEmail};
 const pin={tenantId:scope.tenantId,clubId:scope.clubId,approvedId:original.id,duplicateId:twin.id,approvedFingerprint:await guestFollowupFingerprint(original)};
 const cta={scope,bookingId:booking.id,sessionId:booking.session_link_id,url:'https://qa.example.invalid/guest',configuredOrigin:'https://qa.example.invalid'};
 const standing:Awaited<ReturnType<Deps['readMembershipStanding']>>={
  approval:{scope,workflowId:workflow.workflowId,purpose:'membership_paid_welcome',status:'active',approvedBy:'qa_owner',ownerApprovalVerified:true,
   approvedAt:common.approved_at,enabledAt:'2026-12-15T13:00:00Z',origins:['verified_sumup_webhook','verified_membership_mobile_sumup'],
   templateId:welcome.id,templateVersion:welcome.version,brandKitId:brand.id,brandKitVersion:brand.version,senderPurpose:'club_comms',
   senderRouteId:binding.id,senderRouteVersion:binding.version,senderAccountId:binding.accountId},
  event:{nonce,scope,applicationId:reg.id,membershipId:reg.club_membership_id,personId:reg.person_id,paymentId:payment.id,
   previousPaymentStatus:'pending',newPaymentStatus:'paid',paidAt:time,issuedAt:'2026-12-15T13:03:05Z',origin:'verified_sumup_webhook',
   verifiedByServer:true,provider:'sumup',checkoutId:payment.provider_checkout_id,providerTransactionId:payment.provider_transaction_id,
   amountMinor:2100,currency:'EUR',cutoverDecision:'centre_only_for_transition'}
 };
 const db={MembershipApplication:only(reg),PaymentRecord:only(payment),CommunicationTemplate:only(twin,original,welcome),CommunicationBrandKit:only(brand),
   Club:only({id:scope.clubId,tenant_id:scope.tenantId,name:'QA Club'}),
   ClubMembership:only({...within,id:'qa_member',membership_status:'paid_active',person_id:'qa_person'}),
   MembershipApplicationConfig:only({...within,id:'qa_config',season_label:'2026',currency:'EUR'}),
   GuestSessionAttendance:only(attendance),GuestSessionBooking:only(booking),GuestSessionLink:only({...within,id:'qa_session'})};
 const reserve=new Map<string,{s:Snapshot;binding:typeof binding}>();
 let permitted=true,legacy:Awaited<ReturnType<Deps['readLegacyDisposition']>>='clear_new',lookup='';
 const harness=tenantMembershipGuestDryRun({
  db,resolveGuestPin:async()=>pin,resolveGuestLink:async()=>cta,readMembershipStanding:async()=>standing,
  now:()=>new Date('2026-12-15T13:05:00Z'),canUseOperatorScope:async actor=>actor==='staff',
  readSenderProof:async()=>({binding,route,identity}),isRecipientPermitted:async()=>permitted,
  readLegacyDisposition:async(_i,key)=>{lookup=key;return legacy;},
  reserveSynthetic:async(s,binding)=>{
   if(reserve.has(s.idempotencyKey))return {state:'duplicate'};
   reserve.set(s.idempotencyKey,{s,binding});
   return {state:'queued',attemptId:'qa_attempt'};
  }
 });
 return {harness,reserve,attendance,pin,cta,binding,route,identity,standing,welcome,brand,payment,twin,setLegacy:(s:typeof legacy)=>legacy=s,
  lookup:()=>lookup,permit:(v:boolean)=>permitted=v};
}
Deno.test('current Centre guest uses only the pinned approved template, attended guest, reviewed live facts and locked tenant sender',async()=>{
 const x=await fixture(); const h=x.harness;
 assert.equal(tenantMembershipGuestLiveRoute.guestFollowup,'legacy_only');
 const p=await h.previewGuest(guest,principal);
 assert.equal(p.deliveryPerformed,false);assert.equal(x.reserve.size,0);
 assert.match(p.rendered.html,/#123abc/);assert.match(p.rendered.html,/&lt;Visitor&gt;/);
 await assert.rejects(h.enqueueReviewedGuest(guest,principal,p.reviewDigest,false),/Review current/);
 await assert.rejects(h.previewGuest(guest,{...principal,scope:{...scope,clubId:'qa_other'}}),/Exact synthetic/);
 await assert.rejects(h.previewGuest({...guest,cc:['injected@example.invalid']} as any,principal),/Exact synthetic/);
 x.attendance.status='absent';await assert.rejects(h.enqueueReviewedGuest(guest,principal,p.reviewDigest,true),/Only attended/);x.attendance.status='attended';
 const copy=x.twin.html_template;x.twin.html_template='different';await assert.rejects(h.previewGuest(guest,principal),/copy or scope changed/);x.twin.html_template=copy;
});
Deno.test('guest re-review and exact old occurrence on sender, CTA, suppression and ambiguity',async()=>{
 const x=await fixture(),h=x.harness;
 const p=await h.previewGuest(guest,principal);
 x.cta.url='https://qa.example.invalid/other-path';
 await assert.rejects(h.enqueueReviewedGuest(guest,principal,p.reviewDigest,true),/Review current/);
 x.cta.url='https://qa.example.invalid/guest';
 x.identity.actualAccountId='qa_other_account';
 await assert.rejects(h.enqueueReviewedGuest(guest,principal,p.reviewDigest,true),/Locked verified/);
 x.identity.actualAccountId=x.binding.accountId;
 for(const writer of [x.route,x.binding,x.identity])if('version' in writer)writer.version='6';else writer.routeVersion='6';
 await assert.rejects(h.enqueueReviewedGuest(guest,principal,p.reviewDigest,true),/Review current/);
 const n=await h.previewGuest(guest,principal);
 x.permit(false);await assert.rejects(h.enqueueReviewedGuest(guest,principal,n.reviewDigest,true),/suppressed/);x.permit(true);
 x.setLegacy('uncertain');assert.equal((await h.enqueueReviewedGuest(guest,principal,n.reviewDigest,true)).state,'held');
 assert.equal(x.lookup(),guest.source.occurrenceId);
 x.setLegacy('already_accounted_for');assert.equal((await h.enqueueReviewedGuest(guest,principal,n.reviewDigest,true)).state,'duplicate');
 assert.equal(x.reserve.size,0);
 x.setLegacy('clear_new');
 const res=await Promise.all(Array.from({length:5},()=>h.enqueueReviewedGuest(guest,principal,n.reviewDigest,true)));
 assert.equal(res.filter(r=>r.state==='queued').length,1);assert.equal(x.reserve.size,1);
 const [entry]=x.reserve.values();
 assert.equal(entry.s.template.id,'qa_guest_original');assert.equal(entry.s.destination,'qa_guest@example.invalid');
});
Deno.test('current Centre standing Membership requires fresh exact nonce/payment, independent sender and one original reservation across verified producers',async()=>{
 const x=await fixture(),h=x.harness;
 assert.equal(tenantMembershipGuestLiveRoute.membership,'legacy_only');
 await assert.rejects(h.enqueueVerifiedMembership(member,{...workflow,verifiedEventId:'qa_wrong_verified_event_nonce'}),/workflow_or_nonce_not_approved/);
 x.payment.amount_refunded=21;await assert.rejects(h.enqueueVerifiedMembership(member,workflow),/payment does not match/);x.payment.amount_refunded=0;
 x.welcome.status='draft';await assert.rejects(h.enqueueVerifiedMembership(member,workflow),/approved Membership/);x.welcome.status='approved';
 x.identity.actualSenderEmail='incorrect@example.invalid';await assert.rejects(h.enqueueVerifiedMembership(member,workflow),/Locked verified/);x.identity.actualSenderEmail=x.route.senderEmail;
 x.standing.event!.cutoverDecision='legacy_only';await assert.rejects(h.enqueueVerifiedMembership(member,workflow),/legacy_or_uncertain/);
 x.standing.event!.cutoverDecision='centre_only_for_transition';
 x.setLegacy('unreviewed');await assert.rejects(h.enqueueVerifiedMembership(member,workflow),/legacy_or_uncertain/);x.setLegacy('clear_new');
 assert.equal(x.reserve.size,0);
 assert.equal((await h.enqueueVerifiedMembership(member,workflow)).state,'queued');
 x.standing.event!.origin='verified_membership_mobile_sumup';x.standing.event!.nonce='qa_verified_mobile_nonce_other';
 assert.equal((await h.enqueueVerifiedMembership(member,{...workflow,verifiedEventId:x.standing.event!.nonce})).state,'duplicate');
 const [entry]=x.reserve.values();
 assert.equal(entry.s.destination,'qa_member@example.invalid');assert.equal(x.lookup(),'payment:qa_payment');assert.equal(x.reserve.size,1);
});
Deno.test('verified locked sender cannot bypass exact receipt or exact scoped claim in synthetic dispatch',async()=>{
 const x=await fixture();await x.harness.enqueueVerifiedMembership(member,workflow);
 const [entry]=x.reserve.values();const attempt={
  id:'qa_attempt',scope,status:'approved' as const,snapshot:entry.s,senderRouteId:entry.binding.id,senderRouteVersion:entry.binding.version,senderAccountId:entry.binding.accountId
 };
 let claimed=false,contacts=0,recorded=0;
 const deps={
  loadApprovedAttempt:async()=>attempt,verifyCurrentApprovalAndEligibility:async()=>true,
  resolveVerifiedSender:async()=>({route:x.route,identity:x.identity}),
  claimApprovedAttempt:async()=>{if(claimed)return false;claimed=true;return true;},
  sendWithExactCentreTransport:async()=>{contacts++;return {state:'accepted' as const,correlationId:'wrong-attempt',providerReceiptId:'qa_reference'};},
  recordConfirmedAcceptance:async()=>{recorded++;return true;}
 };
 assert.equal(await dispatchCentreAttempt(deps,{attemptId:attempt.id,scope:{...scope,clubId:'qa_other'}}),'held');
 x.identity.actualSenderEmail='incorrect@example.invalid';
 assert.equal(await dispatchCentreAttempt(deps,{attemptId:attempt.id,scope}),'held');
 assert.equal(claimed,false);assert.equal(contacts,0);
 x.identity.actualSenderEmail=x.route.senderEmail;
 assert.equal(await dispatchCentreAttempt(deps,{attemptId:attempt.id,scope}),'provider_unverified');
 assert.equal(await dispatchCentreAttempt(deps,{attemptId:attempt.id,scope}),'already_claimed');
 assert.equal(contacts,1);assert.equal(recorded,0);
 const preview=await x.harness.previewGuest(guest,principal);
 await x.harness.enqueueReviewedGuest(guest,principal,preview.reviewDigest,true);
 const projected=[...x.reserve.values()].find(e=>e.s.source.purpose==='guest_session_followup')!;
 const approvedGuest={...attempt,id:'qa_guest_attempt',snapshot:projected.s};
 const golden={...deps,loadApprovedAttempt:async()=>approvedGuest,claimApprovedAttempt:async()=>true,
  sendWithExactCentreTransport:async()=>({state:'accepted' as const,correlationId:approvedGuest.id,providerReceiptId:'qa_receipt'})};
 assert.equal(await dispatchCentreAttempt(golden,{attemptId:approvedGuest.id,scope}),'accepted');
 assert.equal(recorded,1);

});
