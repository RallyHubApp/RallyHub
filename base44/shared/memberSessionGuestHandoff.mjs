import {capacityView} from '../../src/lib/ccc/memberSessionJourney.mjs';

const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const scoped=(r,s)=>r?.tenant_id===s.tenantId&&r?.club_id===s.clubId;

/** Readiness only. Existing GuestBookingRequest + GuestSessionLink stay
 * authoritative for legal consent, approval, payment and guest identity.
 * No contact, medical data, guest token, booking, or seat is produced here. */
export function prepareSessionGuestHandoff({scope,session,policy,link,request,now}){
 if(scope?.mode!=='yellow'||!session||session.tenantId!==scope.tenantId||session.clubId!==scope.clubId||
    session.rehearsalId!==scope.rehearsalId||!scoped(policy,scope)||policy.activity_id!==session.id||
    policy.approved!==true||policy.guests_enabled!==true||!session.active||session.cancelled||
    !Number.isSafeInteger(now)||now>=session.startsAt||
    !['scheduled','registration_open'].includes(session.status))return {status:'not_available'};
 if(!scoped(link,scope)||!token(link.id)||link.active!==true||link.activity_id!==session.id||
    link.starts_at!==session.startsAt||!token(session.venueId)||link.venue_id!==session.venueId||
    link.capacity!==session.capacity||link.currency!==session.currency||link.fee_minor!==session.feeMinor)
  return {status:'requires_exact_guest_link'};
 if(link.capacity_owner!=='shared_session_ledger'||link.shared_capacity_verified!==true)
  return {status:'requires_shared_capacity'};
 if(policy.require_approval!==true||policy.require_waiver!==true||policy.require_code!==true||
    policy.require_privacy!==true||policy.require_cancellation_consent!==true||
    (session.feeMinor>0&&link.payment_method!=='sumup')||!Array.isArray(policy.allowed_experience_levels))
  return {status:'requires_policy_review'};
 if(!scoped(request,scope)||!token(request.id)||!['pending_approval','approved'].includes(request.status)||
    request.requested_activity_id!==session.id||!policy.allowed_experience_levels.includes(request.experience_level)||
    (request.status==='approved'&&request.approved_session_link_id!==link.id))
  return {status:'request_not_eligible'};
 if(capacityView(session,now).available<1)return {status:'session_full'};
 return {status:'ready_for_guest_review',handoff:{requestId:request.id,linkId:link.id,sourceId:session.id,revision:session.revision,
  requiresApproval:request.status!=='approved',requiresGuestConsent:true,requiresPayment:session.feeMinor>0}};
}
