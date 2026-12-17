import {changeSession} from './memberSessionJourney.mjs';
import {projectSessionAudience} from './memberSessionAudience.mjs';

// Reusable transition for a trusted clock, current scope and current audience.
// This plans the state and unsent notice intents only. Persistence must atomically
// commit the session revision and intents; a scheduler must never call a sender here.
export function planDueRehearsalSessionChanges({sessions,groups},scope,now){
 if(scope?.mode!=='yellow'||!scope.tenantId||!scope.clubId||!scope.rehearsalId||!Number.isSafeInteger(now))
  throw Error('A scoped Yellow rehearsal clock is required.');
 return sessions.flatMap(session=>{
  if(session.tenantId!==scope.tenantId||session.clubId!==scope.clubId||session.rehearsalId!==scope.rehearsalId||
    now<(session.updatedAt??0))return [];
  const due=Object.values(session.rows).filter(row=>['offered','payment_due'].includes(row.status)&&row.expiresAt<=now);
  if(!due.length)return [];
  const s=projectSessionAudience(session,groups);
  const next=changeSession(s,{type:'expire',actor:{type:'service'},now,tenantId:s.tenantId,clubId:s.clubId,
   sessionId:s.id,expectedRevision:s.revision,operationId:JSON.stringify(['due-window',s.rehearsalId,s.id,s.revision])});
  return [{sessionId:s.id,next,expired:due.filter(row=>row.status==='offered').length,
   paymentReview:due.filter(row=>row.status==='payment_due').length,
   offered:next.outbox.slice(s.outbox.length).filter(event=>event.kind==='waitlist_place_available').length}];
 });
}
