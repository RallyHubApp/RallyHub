import {capacityView,changeSession} from '../../src/lib/ccc/memberSessionJourney.mjs';
import {projectSessionAudience} from '../../src/lib/ccc/memberSessionAudience.mjs';

const validScope=(s,scope)=>s.tenantId===scope.tenantId&&s.clubId===scope.clubId&&s.rehearsalId===scope.rehearsalId;
// Entries must come from the trusted, versioned occurrence configuration, not
// from the request body or a venue hold. No default schedule or external send.
export function planMemberInvitationSchedule({session,groups,policy,scope,now}){
 if(scope?.mode!=='yellow'||![scope.tenantId,scope.clubId,scope.rehearsalId].every(Boolean)||
    !session||!validScope(session,scope)||!policy||!validScope(policy,scope)||policy.approved!==true||
    policy.sessionId!==session.id||policy.activityRevision!==session.activityRevision||
    session.active!==true||session.cancelled===true||!['scheduled','registration_open'].includes(session.status)||
    ![now,session.startsAt,policy.opensAt,session.updatedAt].every(Number.isSafeInteger)||
    now>=session.startsAt||now<session.updatedAt||now<policy.opensAt)return null;
 if(policy.reminderEnabled===true&&(!Number.isSafeInteger(policy.remindAt)||policy.remindAt<=policy.opensAt||
    policy.remindAt>=session.startsAt))return null;
 const authorised=projectSessionAudience(session,groups);
 if(!authorised.eligiblePersonIds.length)return null;
 const openKey=JSON.stringify(['native-session',session.id,'open']);
 const reminderKey=JSON.stringify(['native-session',session.id,'reminder']);
 function reduce(s,type,operationId){
  return changeSession(s,{...scope,type,operationId,now,sessionId:s.id,expectedRevision:s.revision,actor:{type:'service'}});
 }
 // One persisted transition per sweep. Opening always precedes a reminder,
 // even if the worker woke after both cutoffs. Do not remind new invitees in
 // the same sweep or if none of the initial invitations existed beforehand.
 if(!authorised.processed.includes(openKey))return reduce(authorised,'open_invitations',openKey);
 // Newly eligible verified people receive the same invitation exactly once.
 if(authorised.eligiblePersonIds.some(id=>!Object.hasOwn(authorised.rows,id)))
  return reduce(authorised,'open_invitations',JSON.stringify(['native-session',session.id,'additional-invitation',session.revision]));
 if(policy.reminderEnabled!==true||now<policy.remindAt||authorised.processed.includes(reminderKey))return null;
 const slots=authorised.eligiblePersonIds.filter(id=>Object.hasOwn(authorised.rows,id)&&authorised.rows[id].status==='invited');
 if(!slots.length)return null;
 return reduce(authorised,'remind_unanswered',reminderKey);
}
// Use the same batched server scan; no extra per-member polling or network.
export function planMemberSessionExpiry({session,groups,scope,now}){
 if(scope?.mode!=='yellow'||![scope.tenantId,scope.clubId,scope.rehearsalId].every(Boolean)||
    !session||!validScope(session,scope)||session.active!==true||session.cancelled===true||
    !['scheduled','registration_open'].includes(session.status)||
    ![now,session.startsAt,session.updatedAt,session.revision].every(Number.isSafeInteger)||
    now<session.updatedAt)return null;
 const authorised=projectSessionAudience(session,groups);
 const rows=Object.values(authorised.rows);
 const due=rows.some(r=>['offered','payment_due'].includes(r.status)&&Number.isSafeInteger(r.expiresAt)&&r.expiresAt<=now);
 const free=now<session.startsAt&&capacityView(authorised,now).available>0&&
  rows.some(r=>r.status==='waiting'&&authorised.eligiblePersonIds.includes(r.personId));
 if(!due&&!free)return null;
 return changeSession(authorised,{...scope,type:'expire',now,sessionId:session.id,expectedRevision:session.revision,
  operationId:JSON.stringify(['native-session',session.id,'expire',session.revision]),actor:{type:'service'}});
}

