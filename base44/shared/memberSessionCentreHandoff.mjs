import {hostNoticeTargets} from './memberSessionCollaboration.mjs';
const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const scoped=(r,s)=>r?.tenant_id===s.tenantId&&r?.club_id===s.clubId;
const purposes={
 weekly_invitation:'member_session_invitation',
 unanswered_reminder:'member_session_reminder',
 host_targeted_reminder:'member_session_targeted_reminder',
 host_targeted_announcement:'member_session_targeted_announcement',
 booking_confirmation:'member_session_confirmation',
 refund_confirmed:'member_session_refund_confirmation',
 waitlist_place_available:'member_session_waitlist_offer',
 host_paid_cancellation:'member_session_host_cancellation',
 host_capacity_waitlist_offer:'member_session_host_capacity_offer',
 booking_cancelled_by_host:'member_session_booking_cancelled_by_host',
};
function decodeNotice(n,s){
 try{
  const k=JSON.parse(n.key);
  return Array.isArray(k)&&k.length===4&&k[0]===s.id&&k[1]===n.personId&&
    k[2]===n.kind&&n.sessionId===s.id&&token(n.personId)?k:null;
 }catch{return null}
}
function validMemberNotice(n,s,k,now){
 const row=Object.hasOwn(s.rows??{},n.personId)?s.rows[n.personId]:null;
 if(!row)return false;
 switch(n.kind){
  case 'host_targeted_reminder':case 'host_targeted_announcement':
   return s.startsAt>now&&typeof n.messageText==='string'&&n.messageText.length>0&&n.messageText.length<=750&&
    hostNoticeTargets(s,n.audience,[n.personId],now).includes(n.personId);
  case 'booking_cancelled_by_host':
   return row.status==='cancelled'||row.status==='payment_review'&&row.cancelRequested===true;
  case 'weekly_invitation':case 'unanswered_reminder':return row.status==='invited'&&s.startsAt>now&&s.eligiblePersonIds.includes(n.personId);
  case 'waitlist_place_available':return row.status==='offered'&&row.queueOrder===k[3]&&row.expiresAt>now&&s.eligiblePersonIds.includes(n.personId);
  case 'refund_confirmed':{
   const receipt=row.refundReceipt;
   return row.status==='cancelled'&&Number.isSafeInteger(row.refundEventId)&&row.refundEventId===k[3]&&
    receipt?.amountMinor===s.feeMinor&&receipt.currency===s.currency&&Number.isSafeInteger(receipt.recordedAt)&&receipt.recordedAt<=now;
  }
  case 'booking_confirmation':{
   if(row.status!=='confirmed')return false;
   if(s.feeMinor===0||row.paymentWaived===true)return k[3]===row.acceptOperationId&&!row.paymentReceipt;
   const receipt=row.paymentReceipt;
   return typeof row.paymentReference==='string'&&row.paymentReference.length>0&&k[3]===row.paymentReference&&
    receipt?.provider==='sumup'&&receipt.amountMinor===s.feeMinor&&receipt.currency===s.currency&&
    Number.isSafeInteger(receipt.recordedAt)&&receipt.recordedAt<=now;
  }
  default:return false;
 }
}
/** Server-owned Comms Centre queue handoff, not a sender. Callers must supply
 * a scoped ledger and a private, atomically deduplicating queue adapter.
 * The Centre must recheck mutable entitlement, suppression and template
 * approval before dispatch, and reconcile uncertain provider replies. */
export function createMemberSessionCentreHandoff({resolveMember,resolveHost,findApprovedTemplates,
 confirmApprovedBrand,claimQueue,clock=Date.now}){
 return async function handoff(scope,session,notice){
  if(scope?.mode!=='yellow'||![scope.tenantId,scope.clubId,session?.id].every(token)||
     session.tenantId!==scope.tenantId||session.clubId!==scope.clubId||session.rehearsalId!==scope.rehearsalId||
     !session.outbox?.some(n=>n===notice))return {status:'review_required'};
  const key=decodeNotice(notice,session), purpose=Object.hasOwn(purposes,notice.kind)?purposes[notice.kind]:null;
  if(!key||!purpose)return {status:'not_supported'};
  const capacityNotice=notice.kind==='host_capacity_waitlist_offer';
  const hostNotice=notice.kind==='host_paid_cancellation'||capacityNotice;
  // A cancelled or inactive occurrence can never send stale invites, offers,
  // reminders or confirmations. Historical cancellation notices are distinct.
  if((session.active!==true||session.cancelled===true||session.status==='cancelled')&&
     !hostNotice&&!['booking_cancelled_by_host','refund_confirmed'].includes(notice.kind))return {status:'no_longer_due'};
  if(hostNotice?!Number.isSafeInteger(notice.sessionRevision)||!Number.isSafeInteger(notice.placesOffered)||
    notice.placesOffered<0||!token(session.hostUserId):!validMemberNotice(notice,session,key,clock()))return {status:'no_longer_due'};
  if(capacityNotice&&(!Number.isSafeInteger(notice.previousCapacity)||!Number.isSafeInteger(notice.capacity)||notice.capacity<=notice.previousCapacity||notice.placesOffered<1||notice.personId!==session.hostUserId))return {status:'no_longer_due'};
  const recipient=hostNotice?await resolveHost(scope,session.id,session.hostUserId):await resolveMember(scope,notice.personId);
  if(!scoped(recipient,scope)||recipient.active!==true||recipient.verified!==true||!token(recipient.user_id)||
     (hostNotice?recipient.user_id!==session.hostUserId||recipient.session_id!==session.id:recipient.person_id!==notice.personId))
    return {status:'review_required'};
  const templates=await findApprovedTemplates(scope,purpose);
  const t=Array.isArray(templates)&&templates.length===1?templates[0]:null;
  if(!t||!scoped(t,scope)||!token(t.id)||!token(t.brand_kit_id)||t.status!=='approved'||t.owner_scope!=='tenant'||
     t.module!=='MemberSessions'||t.purpose!==purpose||!t.approved_at||!t.approved_by_user_id||
     await confirmApprovedBrand(scope,t.brand_kit_id)!==true)return {status:'template_required'};
  const url=hostNotice?'/app/club-command-centre':'/app/play';
  const fields={session_title:String(session.title??'Club session').slice(0,120),session_starts_at:new Date(session.startsAt).toISOString(),
   session_url:url,...(notice.kind==='booking_cancelled_by_host'?{payment_under_review:notice.pendingPaymentReview===true}:{}),
   ...(notice.kind.startsWith('host_targeted_')?{message_text:notice.messageText}:{}),...(hostNotice?{places_offered:notice.placesOffered}:{}),...(capacityNotice?{previous_capacity:notice.previousCapacity,capacity:notice.capacity}:{})};
  if(notice.kind==='booking_confirmation'){
   const booking=session.rows[notice.personId], receipt=booking.paymentReceipt;
   fields.payment_status=booking.paymentWaived?'waived':receipt?'paid':'not_required';
   if(receipt){fields.payment_amount_minor=receipt.amountMinor;fields.payment_currency=receipt.currency;
    fields.payment_recorded_at=new Date(receipt.recordedAt).toISOString();}
  }
  if(notice.kind==='refund_confirmed'){
   const receipt=session.rows[notice.personId].refundReceipt;
   fields.refund_amount_minor=receipt.amountMinor;fields.refund_currency=receipt.currency;
   fields.refund_recorded_at=new Date(receipt.recordedAt).toISOString();
  }
  // Keep the source notice key server-side. The recipient only gets the
  // approved fields, never another person's ID, contact, or payment reference.
  const queued=await claimQueue(scope,{
   sourceModule:'MemberSessions',sourceId:session.id,sourceRevision:session.revision,
   sourceNoticeKey:notice.key,templateId:t.id,brandKitId:t.brand_kit_id,purpose,recipientUserId:recipient.user_id,
   fields,prefer:['in_app','push'],emailFallback:true,
  });
  return {status:['queued','already_queued','suppressed'].includes(queued?.status)?queued.status:'review_required'};
 };
}