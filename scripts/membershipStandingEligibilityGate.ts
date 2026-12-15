import {assessMembershipPaidStanding,resolveCurrentMembershipPaidProof,membershipPaidWelcomeCutover} from '../base44/functions/communicationsEngine/membershipStandingEligibility.ts';
import {communicationsCentreContract,type ApprovedTemplate,type Facts} from '../base44/functions/communicationsEngine/communicationsContract.ts';
import {centreSenderPurpose} from '../base44/functions/communicationsEngine/centreSenderPolicy.ts';
type Input=Parameters<typeof assessMembershipPaidStanding>[0];
const assert=(flag:unknown,msg='assertion failed')=>{if(!flag)throw Error(msg);};
const equal=(a:unknown,b:unknown)=>assert(JSON.stringify(a)===JSON.stringify(b),JSON.stringify([a,b]));
const scope={kind:'tenant',tenantId:'qa_tenant',clubId:'qa_club'} as const;
const purpose='membership_paid_welcome';
const paidAt='2026-12-15T13:03:00Z';
const nonce='qa_verified_paid_event_nonce_001';
const presentation={templateId:'qa_paid-welcome',templateVersion:'1',brandKitId:'qa_kit',brandKitVersion:'1',senderIdentityVerified:true as const,
 senderPurpose:'club_comms' as const,senderRouteId:'qa_route',senderRouteVersion:'2',senderAccountId:'qa_mailbox'};
function fixture(origin:'verified_sumup_webhook'|'verified_membership_mobile_sumup'='verified_sumup_webhook'):Input{
 return {
  intent:{scope,source:{module:'member',purpose,recordId:'qa_application',occurrenceId:'payment:qa_payment'},channel:'email'},
  principal:{kind:'workflow',workflowId:'qa_welcome_workflow',verifiedEventId:nonce,scope},
  approval:{scope,workflowId:'qa_welcome_workflow',purpose,approvedBy:'qa_owner',ownerApprovalVerified:true,status:'active',approvedAt:'2026-12-15T12:00:00Z',
   enabledAt:'2026-12-15T13:00:00Z',origins:['verified_sumup_webhook','verified_membership_mobile_sumup'],...presentation},
  event:{nonce,scope,applicationId:'qa_application',membershipId:'qa_member',personId:'qa_person',paymentId:'qa_payment',
   previousPaymentStatus:'pending',newPaymentStatus:'paid',paidAt,issuedAt:'2026-12-15T13:03:04Z',origin,verifiedByServer:true,
   provider:'sumup',checkoutId:'qa_checkout',providerTransactionId:'qa_transaction',amountMinor:2100,currency:'EUR',cutoverDecision:'centre_only_for_transition'},
  current:{scope,applicationId:'qa_application',membershipId:'qa_member',personId:'qa_person',paymentId:'qa_payment',
   applicationStatus:'approved',paymentStatus:'paid',businessVersion:'payment:qa_payment',paidAt,provider:'sumup',
   checkoutId:'qa_checkout',providerTransactionId:'qa_transaction',amountMinor:2100,currency:'EUR',legacyState:'clear_new'},
  presentation,now:new Date('2026-12-15T13:04:00Z')
 };
}
Deno.test('standing membership approval accepts a fresh verified SumUp callback or verified mobile transition with same original identity',()=>{
 equal(membershipPaidWelcomeCutover,{liveRoute:'legacy_only',parkInCentre:false,shadowWrite:false,transportEnabled:false});
 const a=assessMembershipPaidStanding(fixture());
 const m=fixture('verified_membership_mobile_sumup');
 m.event!.nonce='qa_verified_paid_event_nonce_other';
 m.principal.verifiedEventId=m.event!.nonce;
 const b=assessMembershipPaidStanding(m);
 assert(a.eligible&&b.eligible);
 if(a.eligible&&b.eligible){equal(a.snapshotIdentity,b.snapshotIdentity);assert(a.eventNonce!==b.eventNonce);}
 equal(centreSenderPurpose(m.intent.source),'club_comms');
});
Deno.test('historical, replay, mobile return URL, verifier mismatch and fresh but legacy-owned transitions hold',()=>{
 const changes:[(f:any)=>void,string][]=[
  [f=>f.now=new Date('2026-12-15T14:00:00Z'),'historical_or_stale_payment'],
  [f=>f.approval.enabledAt='2026-12-15T13:04:00Z','historical_or_stale_payment'],
  [f=>f.event.issuedAt='2026-12-15T13:04:30Z','historical_or_stale_payment'],
  [f=>f.event.paidAt='2026-12-15T13:02:50Z','historical_or_stale_payment'],
  [f=>f.event.origin='public_return_link','workflow_or_nonce_not_approved'],
  [f=>f.event.verifiedByServer=false,'workflow_or_nonce_not_approved'],
  [f=>f.approval.ownerApprovalVerified=false,'workflow_or_nonce_not_approved'],
  [f=>f.principal.verifiedEventId='qa_other_verified_nonce_valid','workflow_or_nonce_not_approved'],
  [f=>f.event.previousPaymentStatus='paid','payment_did_not_just_become_paid'],
  [f=>f.event.cutoverDecision='legacy_only','legacy_or_uncertain_occurrence_held'],
  [f=>f.current.legacyState='uncertain','legacy_or_uncertain_occurrence_held'],
  [f=>f.current.legacyState='already_accounted_for','legacy_or_uncertain_occurrence_held'],
  [f=>f.event.amountMinor=2200,'verified_payment_does_not_match_original_membership'],
  [f=>f.event.checkoutId='other','verified_payment_does_not_match_original_membership'],
  [f=>f.event.providerTransactionId='other','verified_payment_does_not_match_original_membership'],
  [f=>f.intent.source.occurrenceId='replay:old','verified_payment_does_not_match_original_membership'],
  [f=>f.current.scope={...scope,clubId:'qa_other'},'scoped_standing_proof_required'],
  [f=>f.presentation={...f.presentation,brandKitVersion:'2'},'approved_presentation_or_sender_changed'],
  [f=>f.presentation={...f.presentation,senderIdentityVerified:false},'approved_presentation_or_sender_changed']
 ];
 for(const [mutate,reason] of changes){const f=fixture();mutate(f);equal(assessMembershipPaidStanding(f),{eligible:false,reason});}
});
Deno.test('neutral Centre only grants standing after exact authoritative booking proof and reserves one payment identity',async()=>{
 const context=fixture();
 const template:ApprovedTemplate={id:presentation.templateId,version:presentation.templateVersion,brandKitId:presentation.brandKitId,
  brandKitVersion:presentation.brandKitVersion,scope,purpose,channel:'email',allowedMergeFields:['FIRST_NAME'],requiredMergeFields:['FIRST_NAME'],allowedCtas:{},requiredCtas:[]};
 const facts:Facts={scope,subjectId:'qa_application',canonicalOccurrenceId:'payment:qa_payment',recipient:{id:'qa_person',channelAddress:'synthetic@example.invalid'},
  merge:{FIRST_NAME:'Test'},cta:{},eligible:true,rehearsal:false};
 const keys=new Set<string>();
 const c=communicationsCentreContract({
  adapters:{member:async()=>facts},assertOperatorCanUseScope:async()=>false,
  assertStandingWorkflowApproval:async(principal,intent)=>assessMembershipPaidStanding({...context,principal,intent}).eligible,
  findApprovedTemplate:async()=>template,renderApproved:async()=>({subject:'Paid welcome',text:'Approved test',html:'<p>Approved test</p>'}),
  legacyDisposition:async()=> 'clear_new',
  enqueueCentreSnapshot:async snapshot=>{if(keys.has(snapshot.idempotencyKey))return {state:'duplicate'};keys.add(snapshot.idempotencyKey);return {state:'queued'};}
 });
 equal((await c.enqueue(context.intent,context.principal,{mode:'standing'})).state,'queued');
 const duplicate=fixture('verified_membership_mobile_sumup');
 duplicate.principal.verifiedEventId=duplicate.event!.nonce='qa_confirmed_mobile_distinct_nonce';
 context.event=duplicate.event;
 equal((await c.enqueue(context.intent,duplicate.principal,{mode:'standing'})).state,'duplicate');
 assert(keys.size===1);
});
Deno.test('current paid facts are re-read by exact application and original SumUp ledger scope',async()=>{
 const tenant_id=scope.tenantId,club_id=scope.clubId,ids={tenant_id,club_id};
 const m={...ids,id:'qa_application',email:'synthetic@example.invalid',full_name:'Fiona Test',status:'approved',payment_status:'paid',paid_at:paidAt,
  club_membership_id:'qa_member',payment_record_id:'qa_payment',person_id:'qa_person',config_id:'qa_config',membership_season:'2026',confirmation_code:'QA',membership_fee:21,currency:'EUR'};
 const payment={...ids,id:'qa_payment',provider:'sumup',payment_status:'paid',provider_checkout_id:'qa_checkout',provider_transaction_id:'qa_transaction',
  purpose_type:'membership',payment_type:'membership',purpose_id:'qa_member',club_membership_id:'qa_member',person_id:'qa_person',amount:21,currency:'EUR'};
 const only=(...rows:any[])=>({filter:async(f:any)=>rows.filter(r=>Object.entries(f).every(([k,v])=>v===r[k]))});
 const db={MembershipApplication:only(m),Club:only({tenant_id,id:club_id,name:'QA Club'}),
  MembershipApplicationConfig:only({...ids,id:'qa_config',season_label:'2026'}),
  ClubMembership:only({...ids,id:'qa_member',person_id:'qa_person',membership_status:'paid_active'}),PaymentRecord:only(payment)};
 const result=await resolveCurrentMembershipPaidProof(db,fixture().intent,'clear_new');
 equal(result.current.amountMinor,2100);equal(result.current.businessVersion,'payment:qa_payment');
 payment.provider_checkout_id='';let withheld=false;
 try{await resolveCurrentMembershipPaidProof(db,fixture().intent,'clear_new');}catch{withheld=true;}
 assert(withheld);
});
