import {hasExistingBooking} from './memberSessionAudience.mjs';
import {capacityView} from './memberSessionJourney.mjs';
import {sessionNotificationPlan} from './sessionNotificationPlan.js';

// actor is resolved from verified membership by the caller, never from request data.
export function memberSessionCards(sessions, actor, now) {
  if(!actor?.personId || !actor.tenantId || !actor.clubId) return [];
  return sessions
    .filter(s=>s.tenantId===actor.tenantId && s.clubId===actor.clubId &&
      s.startsAt>now && Object.hasOwn(s.rows,actor.personId) &&
      (s.eligiblePersonIds.includes(actor.personId)||hasExistingBooking(s,actor.personId)))
    .sort((a,b)=>a.startsAt-b.startsAt)
    .map(s=>{
      const row=s.rows[actor.personId], capacity=capacityView(s,now);
      const existingBookingOnly=!s.eligiblePersonIds.includes(actor.personId);
      const status=row.expiresAt<=now
        ? (row.status==='offered'?'expired':row.status==='payment_due'?'payment_review':row.status)
        : row.status;
      return {id:s.id,title:s.title,venue:typeof s.venue==='string'?s.venue.trim().slice(0,160):null,startsAt:s.startsAt,
        endsAt:Number.isSafeInteger(s.endsAt)&&s.endsAt>s.startsAt?s.endsAt:null,
        description:typeof s.description==='string'?s.description.trim().slice(0,1200):null,
        feeMinor:s.feeMinor,currency:s.currency,revision:s.revision,
        ...capacity,status,existingBookingOnly,paid:status==='confirmed'&&s.feeMinor>0&&typeof row.paymentReference==='string'&&!!row.paymentReference,
        paymentWaived:status==='confirmed'&&row.paymentWaived===true,
        paymentReceipt:row.paymentReceipt??null,refundReceipt:row.refundReceipt??null,
        paymentExpiresAt:status==='payment_due'&&Number.isSafeInteger(row.expiresAt)?row.expiresAt:null,
        refundDisposition:status==='cancelled'&&['host_review','not_refundable_within_24h'].includes(row.refundDisposition)?row.refundDisposition:null,
        canReaccept:status==='cancelled'&&!row.paymentReference,
        waitlistPosition:status==='waiting'
          ? 1+Object.values(s.rows).filter(other=>other.status==='waiting'&&other.queueOrder<row.queueOrder&&s.eligiblePersonIds.includes(other.personId)).length
          : null,
        cancelRequested:row.cancelRequested===true,offerExpiresAt:status==='offered'?row.expiresAt:null};
    });
}

const noticeEvents={weekly_invitation:'invitation',booking_confirmation:'confirmed',waitlist_place_available:'promoted'};
// Uses the shared notification planner; adapter yields unsent requests, never calls a sender.
export function planMemberNotices(s, verifiedMembers) {
  return s.outbox.flatMap(notice=>{
    const event=noticeEvents[notice.kind];
    if(!event || notice.sessionId!==s.id)return [];
    const matches=verifiedMembers.filter(m=>m.personId===notice.personId&&m.tenantId===s.tenantId&&
      m.clubId===s.clubId&&m.active&&m.verified&&m.userId);
    if(matches.length!==1)return [];
    return [{...sessionNotificationPlan({event,sessionId:s.id,title:s.title,venue:s.venue,
      startsAt:s.localScheduleLabel,memberUserIds:[matches[0].userId]}),idempotencyKey:notice.key}];
  });
}

/** Resolved assigned hosts are supplied by CCC on the server. Nothing here
 * dispatches or discloses the cancelled player's details to other invitees. */
export function planSessionHostNotices(s,verifiedHosts){
 if(!s.hostUserId||!Array.isArray(verifiedHosts))return [];
 const matching=verifiedHosts.filter(h=>h.userId===s.hostUserId&&h.tenantId===s.tenantId&&
  h.clubId===s.clubId&&h.sessionId===s.id&&h.active===true&&h.verified===true);
 if(matching.length!==1)return [];
 return s.outbox.flatMap(n=>{
  if(n.kind!=='host_paid_cancellation'||n.sessionId!==s.id)return [];
  const subject=String(s.title||'Club session').slice(0,120);
  return [{
   event:'host_booking_cancelled',sessionId:s.id,recipients:[s.hostUserId],
   channels:{inApp:true,push:true,emailFallback:true},deliveryState:'not_sent',idempotencyKey:n.key,
   payload:{title:'Paid booking cancelled · '+subject,
    body:n.placesOffered>0?'The next eligible player was offered the place.':'No waiting-list offer was recorded for this cancellation.',
    url:'/app?section=club-command-centre',tag:'rallyhub-session-host-cancel-'+s.id+'-'+n.sessionRevision},
  }];
 });
}