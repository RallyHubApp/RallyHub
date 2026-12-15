import {isStrictCommsScope,sameCommsScope,type Scope,type Intent,type Principal} from './communicationsContract.ts';
import {resolveMembershipPaidCommsFacts} from '../../shared/sessionMembershipCommsFacts.mjs';

const purpose='membership_paid_welcome';
export const membershipPaidWelcomeCutover=Object.freeze({
 liveRoute:'legacy_only',parkInCentre:false,shadowWrite:false,transportEnabled:false
});
export type PaidOrigin='verified_sumup_webhook'|'verified_membership_mobile_sumup';
type TenantScope=Extract<Scope,{kind:'tenant'}>;
type VerifiedPaidEvent={
 nonce:string;scope:TenantScope;applicationId:string;membershipId:string;personId:string;
 paymentId:string;previousPaymentStatus:'pending'|'not_started'|'failed';newPaymentStatus:'paid';
 paidAt:string;issuedAt:string;origin:PaidOrigin;verifiedByServer:true;
 provider:'sumup';checkoutId:string;providerTransactionId:string;amountMinor:number;currency:string;
 cutoverDecision:'centre_only_for_transition'|'legacy_only'|'unknown';
};
type CurrentMembership={
 scope:TenantScope;applicationId:string;membershipId:string;personId:string;paymentId:string;
 applicationStatus:'approved';paymentStatus:'paid';businessVersion:string;paidAt:string;
 provider:'sumup';checkoutId:string;providerTransactionId:string;amountMinor:number;currency:string;
 legacyState:'clear_new'|'unreviewed'|'uncertain'|'already_accounted_for';
};
type Binding={
 scope:TenantScope;workflowId:string;purpose:typeof purpose;status:'active'|'disabled';ownerApprovalVerified:true;approvedBy:string;approvedAt:string;enabledAt:string;
 origins:readonly PaidOrigin[];templateId:string;templateVersion:string;brandKitId:string;brandKitVersion:string;
 senderPurpose:'club_comms';senderRouteId:string;senderRouteVersion:string;senderAccountId:string
};
type CurrentPresentation={templateId:string;templateVersion:string;brandKitId:string;brandKitVersion:string;
 senderIdentityVerified:true;senderPurpose:string;senderRouteId:string;senderRouteVersion:string;senderAccountId:string};
type WorkflowPrincipal=Extract<Principal,{kind:'workflow'}>;
const allowed=new Set<PaidOrigin>(['verified_sumup_webhook','verified_membership_mobile_sumup']);
const key=(x:unknown)=>typeof x==='string'&&/^[a-zA-Z0-9._:-]{1,160}$/.test(x);
const time=(x:unknown)=>typeof x==='string'?Date.parse(x):NaN;
const block=(reason:string)=>({eligible:false as const,reason});
const maxAge=15*60*1000;
const maxIssuanceSkew=60*1000;
const amountEqual=(a:number,b:number)=>Number.isSafeInteger(a)&&a>0&&a===b;

/**
 * Standing approval validator only. Neither calling this nor observing paid
 * database state emits an event, reserves an attempt, or switches live routing.
 * Event nonce/principal, payment verification and ownership decisions must be
 * produced by trusted server boundaries, never supplied by a return URL/body.
 */
export function assessMembershipPaidStanding(input:{
 intent:Intent;principal:WorkflowPrincipal;approval:Binding|null;event:VerifiedPaidEvent|null;
 current:CurrentMembership|null;presentation:CurrentPresentation|null;now:Date
}){
 const {intent,principal,approval:a,event:e,current:c,presentation:p,now}=input;
 if(intent.scope.kind!=='tenant'||intent.channel!=='email'||intent.source.module!=='member'||intent.source.purpose!==purpose||
    principal.kind!=='workflow'||!sameCommsScope(intent.scope,principal.scope))return block('invalid_scope_or_purpose');
 if(!a||!c||!e||!p||!sameCommsScope(intent.scope,a.scope)||!sameCommsScope(intent.scope,e.scope)||!sameCommsScope(intent.scope,c.scope))
   return block('scoped_standing_proof_required');
 if(a.status!=='active'||a.ownerApprovalVerified!==true||a.purpose!==purpose||a.workflowId!==principal.workflowId||!key(a.approvedBy)||
   !allowed.has(e.origin)||!a.origins.includes(e.origin)||e.verifiedByServer!==true||
   !/^[a-zA-Z0-9_-]{20,128}$/.test(e.nonce)||e.nonce!==principal.verifiedEventId)
   return block('workflow_or_nonce_not_approved');
 if(e.cutoverDecision!=='centre_only_for_transition'||c.legacyState!=='clear_new')return block('legacy_or_uncertain_occurrence_held');
 if(e.previousPaymentStatus!=='pending'&&e.previousPaymentStatus!=='not_started'&&e.previousPaymentStatus!=='failed')
   return block('payment_did_not_just_become_paid');
 const approvedAt=time(a.approvedAt),enabledAt=time(a.enabledAt),paidAt=time(e.paidAt),issuedAt=time(e.issuedAt),n=now.getTime();
 if(![approvedAt,enabledAt,paidAt,issuedAt,n].every(Number.isFinite)||approvedAt>enabledAt||enabledAt>paidAt||
    issuedAt<paidAt||issuedAt-paidAt>maxIssuanceSkew||issuedAt>n||n-paidAt>maxAge||time(c.paidAt)!==paidAt)
   return block('historical_or_stale_payment');
 if(c.applicationStatus!=='approved'||e.newPaymentStatus!=='paid'||c.paymentStatus!=='paid'||
    e.provider!=='sumup'||c.provider!=='sumup'||!key(c.paymentId)||!key(c.applicationId)||!key(c.membershipId)||!key(c.personId)||
    !key(c.checkoutId)||!key(c.providerTransactionId)||!/^([A-Z]{3})$/.test(c.currency)||!amountEqual(c.amountMinor,e.amountMinor)||
    e.currency!==c.currency||e.applicationId!==c.applicationId||e.membershipId!==c.membershipId||e.personId!==c.personId||
    e.paymentId!==c.paymentId||e.checkoutId!==c.checkoutId||e.providerTransactionId!==c.providerTransactionId||
    intent.source.recordId!==c.applicationId||c.businessVersion!=='payment:'+c.paymentId||intent.source.occurrenceId!==c.businessVersion)
    return block('verified_payment_does_not_match_original_membership');
 for(const k of ['templateId','templateVersion','brandKitId','brandKitVersion','senderRouteId','senderRouteVersion','senderAccountId'] as const){
  if(!key(a[k])||p[k]!==a[k])return block('approved_presentation_or_sender_changed');
 }
 if(p.senderIdentityVerified!==true||a.senderPurpose!=='club_comms'||p.senderPurpose!==a.senderPurpose)return block('approved_presentation_or_sender_changed');
 return {eligible:true as const,scope:c.scope,eventNonce:e.nonce,occurrenceId:c.businessVersion,
   snapshotIdentity:[c.scope.tenantId,c.scope.clubId,'member',purpose,c.applicationId,c.businessVersion,'email'] as const};
}

/** Current authoritative membership and payment facts. Legacy outcome comes
 * from the separate same-occurrence cutover/reconciliation register. */
export async function resolveCurrentMembershipPaidProof(db:any,intent:Intent,legacyState:CurrentMembership['legacyState']){
 const scope=intent.scope;
 if(!isStrictCommsScope(scope)||scope.kind!=='tenant'||intent.source.module!=='member'||intent.source.purpose!==purpose||intent.channel!=='email')
   throw Error('Exact scoped membership paid welcome required');
 const f=await resolveMembershipPaidCommsFacts(db,{...intent,source:{...intent.source,module:'Membership'}});
 const paymentId=f.businessVersion.slice('payment:'.length);
 const filter={tenant_id:scope.tenantId,club_id:scope.clubId};
 const [rows,payments]=await Promise.all([
  db.MembershipApplication.filter({...filter,id:f.source.recordId},'-updated_date',2),
  db.PaymentRecord.filter({...filter,id:paymentId,purpose_type:'membership',payment_type:'membership'},'-updated_date',2),
 ]);
 if(rows?.length!==1||payments?.length!==1)throw Error('Current original membership payment unavailable');
 const a=rows[0],p=payments[0];
 if(a.payment_record_id!==p.id||a.person_id!==p.person_id||a.club_membership_id!==p.club_membership_id||p.purpose_id!==p.club_membership_id||
    a.status!=='approved'||a.payment_status!=='paid'||a.rehearsal||p.provider!=='sumup'||p.payment_status!=='paid'||Number(p.amount_refunded||0)!==0||
    p.currency!==f.paymentFacts.currency||Number(p.amount)!==f.paymentFacts.amount||!key(p.provider_checkout_id)||!key(p.provider_transaction_id)||
    !key(a.person_id)||!key(a.club_membership_id))throw Error('Original membership payment verification no longer matches');
 // Integer minor units are accepted only for the existing euro flow.
 if(p.currency!=='EUR'||!Number.isSafeInteger(Math.round(Number(p.amount)*100))||Number(p.amount)!==Math.round(Number(p.amount)*100)/100)
  throw Error('Verified membership payment units unsupported');
 return {facts:f,current:{scope,applicationId:a.id,membershipId:a.club_membership_id,personId:a.person_id,paymentId:p.id,
  applicationStatus:'approved',paymentStatus:'paid',businessVersion:f.businessVersion,paidAt:a.paid_at,provider:'sumup',checkoutId:p.provider_checkout_id,
  providerTransactionId:p.provider_transaction_id,amountMinor:Math.round(Number(p.amount)*100),currency:p.currency,legacyState} satisfies CurrentMembership};
}
