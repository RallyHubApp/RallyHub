import {capacityView} from '../../src/lib/ccc/memberSessionJourney.mjs';

const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const scopeMatches=(x,s)=>x.tenantId===s.tenantId&&x.clubId===s.clubId&&x.rehearsalId===s.rehearsalId;

/** Host commands deliberately affect this occurrence only, not membership,
 * any other schedule, or payments. The repository must commit under the same
 * transaction as membership and seat changes. */
export function applyMemberSessionHostOperation(session,command,{scope,accountId,activeMasterIds,now}){
 if(!session||!scopeMatches(session,scope)||session.active!==true||session.cancelled===true||
    !token(accountId)||!token(command?.operationId)||!token(command.personId)||!Number.isSafeInteger(now)||
    now<(session.updatedAt??0)||!['invite','attendance'].includes(command.type))return {status:'not_available'};
 const ledgerKey=JSON.stringify(['host',accountId,command.operationId]);
 if(session.processed.includes(ledgerKey))return {status:'already_saved',revision:session.revision};
 if(command.revision!==session.revision)return {status:'conflict'};
 const personId=command.personId, next=structuredClone(session);
 const existing=Object.hasOwn(next.rows,personId)?next.rows[personId]:null;
 if(command.type==='invite'){
  if(!['scheduled','registration_open'].includes(session.status)||now>=session.startsAt||
     !activeMasterIds.has(personId))return {status:'not_available'};
  // An existing invitation or RSVP is never reset, even by a different host.
  if(existing)return {status:'already_invited'};
  // Extra invitations must not jump the waiting list or be issued to a full
  // session. Held checkouts and protected offers consume capacity as usual.
  const free=capacityView(session,now).available;
  const waiting=Object.values(session.rows).filter(r=>r.status==='waiting'&&activeMasterIds.has(r.personId)).length;
  if(free<=waiting)return {status:'not_available'};
  next.oneOffPersonIds=[...new Set([...(next.oneOffPersonIds??[]),personId])];
  Object.defineProperty(next.rows,personId,{value:{personId,status:'invited'},enumerable:true,writable:true,configurable:true});
  next.outbox.push({key:JSON.stringify([session.id,personId,'weekly_invitation','one-off']),
   personId,kind:'weekly_invitation',sessionId:session.id});
 }else{
  if(existing?.status!=='confirmed'||!['present','no_show','unmarked'].includes(command.attendanceStatus)||
     now<session.startsAt-30*60000||(command.attendanceStatus==='no_show'&&now<session.startsAt))
    return {status:'not_available'};
  next.attendance??={};
  const previous=Object.hasOwn(next.attendance,personId)?next.attendance[personId]?.status:'unmarked';
  if(previous===command.attendanceStatus)return {status:'already_saved',revision:session.revision};
  Object.defineProperty(next.attendance,personId,{value:{status:command.attendanceStatus,by:accountId,at:now},
   enumerable:true,writable:true,configurable:true});
 }
 next.updatedAt=now;next.processed.push(ledgerKey);next.revision++;
 return {status:'saved',revision:next.revision,next};
}

export const sessionAttendanceStatus=(session,personId)=>Object.hasOwn(session?.attendance??{},personId)
  ?session.attendance[personId].status:'unmarked';
