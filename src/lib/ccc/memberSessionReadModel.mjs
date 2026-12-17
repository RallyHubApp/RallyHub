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
      return {id:s.id,title:s.title,venue:s.venue,startsAt:s.startsAt,feeMinor:s.feeMinor,currency:s.currency,revision:s.revision,
        ...capacity,status,existingBookingOnly,cancelRequested:row.cancelRequested===true,offerExpiresAt:status==='offered'?row.expiresAt:null};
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
