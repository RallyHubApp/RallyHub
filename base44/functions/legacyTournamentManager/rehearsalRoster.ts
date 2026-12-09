import {replaceQualificationPlayer} from './rosterReplacement.js';
import {inspectReplacementUndo,recordReplacementUndo,undoQualificationReplacement,ROSTER_UNDO_REASON} from './rosterUndo.mjs';
export async function resolveRosterMember(e:any,t:any,id:string){
 const scope={tenant_id:t.tenant_id,club_id:t.host_club_id};
 if(!id||!scope.tenant_id||!scope.club_id)throw Error('Club member required');
 const p=(await e.Player.filter({...scope,id})).find((p:any)=>p.id===id&&p.tenant_id===scope.tenant_id&&p.club_id===scope.club_id);
 if(!p||!p.person_id||String(p.status||'Active').toLowerCase()!=='active'||['archived','suspended'].includes(String(p.relationship_status||'').toLowerCase()))throw Error('Eligible club player required');
 const members=await e.ClubMembership.filter({...scope,person_id:p.person_id});
 if(!members.some((m:any)=>m.tenant_id===scope.tenant_id&&m.club_id===scope.club_id&&m.person_id===p.person_id&&!['inactive','former_member','archived','suspended'].includes(String(m.membership_status||'').toLowerCase())))throw Error('Active club membership required');
 const person=(await e.Person.filter({id:p.person_id,tenant_id:scope.tenant_id})).find((x:any)=>x.id===p.person_id&&x.tenant_id===scope.tenant_id);
 const name=String(person?.full_name||p.full_name||'').trim();
 if(!person||!name)throw Error('Member identity unavailable');
 return {id:p.id,name};
}
export async function saveRehearsalReplacement({store,entities,tournament,record,body,decode,encode,validate}:any){
 if(!record||record.tournament_id!==tournament.id||record.tenant_id!==tournament.tenant_id||!Number.isInteger(body.expectedRevision)||body.expectedRevision!==record.revision)throw Error('Rehearsal revision or scope changed');
 const payload=await decode(record.payload_json),state=payload.state;
 if(!state?.rehearsal||state.withdrawnPlayerIds?.includes(body.outgoing)||state.playerIds.includes(body.incoming))throw Error('Invalid rehearsal replacement');
 const member=await resolveRosterMember(entities,tournament,body.incoming);
 const next=recordReplacementUndo(state,replaceQualificationPlayer(state,body.outgoing,member.id,{reason:'replacement'}),body.outgoing,member.id);
 const rows=payload.rows.map((r:any)=>r.playerId===body.outgoing?{...r,checkedIn:false}:r);
 const existing=rows.find((r:any)=>r.playerId===member.id);
 const row={id:existing?.id||'rehearsal-member:'+member.id,playerId:member.id,name:member.name,status:'confirmed',paymentStatus:'simulated',checkedIn:true};
 const updatedRows=existing?rows.map((r:any)=>r.playerId===member.id?row:r):[...rows,row];
 const guard=validate(state,next,{playerIds:updatedRows.filter((r:any)=>r.status==='confirmed').map((r:any)=>r.playerId),correctionReason:'Roster replacement'});
 if(!guard.valid)throw Error(guard.error);
 const saved={...payload,rows:updatedRows,state:{...next,rehearsal:true,duprEnabled:false,revision:(state.revision||0)+1},rosterUndoAttendance:{
  outgoing:body.outgoing,incoming:member.id,
  outgoingCheckedIn:!!payload.rows.find((row:any)=>row.playerId===body.outgoing)?.checkedIn,
  priorIncoming:payload.rows.find((row:any)=>row.playerId===member.id)||null
 }};
 const result=await store.updateMany({id:record.id,tournament_id:tournament.id,tenant_id:tournament.tenant_id,revision:record.revision},{$set:{payload_json:await encode(saved),revision:record.revision+1}});
 if(result.updated!==1)throw Error('Rehearsal changed; refresh and retry');
 return {success:true,revision:record.revision+1,payload:saved};
}

export async function saveRehearsalReplacementUndo({store,tournament,record,body,decode,encode,validate}:any){
 if(!record||record.tournament_id!==tournament.id||record.tenant_id!==tournament.tenant_id||
    !Number.isInteger(body.expectedRevision)||body.expectedRevision!==record.revision)throw Error('Rehearsal revision or scope changed');
 const payload=await decode(record.payload_json),state=payload.state;
 if(!state?.rehearsal)throw Error('An active rehearsal is required');
 const undo=inspectReplacementUndo(state),attendance=payload.rosterUndoAttendance;
 if(!undo||undo.reason)throw Error(undo?.reason||'There is no replacement to undo.');
 if(!attendance||attendance.outgoing!==undo.outgoing||attendance.incoming!==undo.incoming)throw Error('Previous check-in state is unavailable');
 const outgoing=payload.rows.find((r:any)=>r.playerId===undo.outgoing),incoming=payload.rows.find((r:any)=>r.playerId===undo.incoming);
 if(!outgoing||!incoming||outgoing.checkedIn||!incoming.checkedIn||incoming.paymentStatus!=='simulated')throw Error('Check-in changed after the replacement. Review the roster first.');
 const rows=payload.rows.flatMap((r:any)=>r.playerId===undo.outgoing?[{...r,checkedIn:attendance.outgoingCheckedIn}]:
  r.playerId===undo.incoming?(attendance.priorIncoming?[attendance.priorIncoming]:[]):[r]);
 const next={...undoQualificationReplacement(state),revision:Number(state.revision||0)+1,rehearsal:true,duprEnabled:false};
 const guard=validate(state,next,{playerIds:rows.filter((r:any)=>r.status==='confirmed').map((r:any)=>r.playerId),correctionReason:ROSTER_UNDO_REASON});
 if(!guard.valid)throw Error(guard.error);
 const saved={...payload,rows,state:next};
 delete saved.rosterUndoAttendance;
 const result=await store.updateMany({id:record.id,tournament_id:tournament.id,tenant_id:tournament.tenant_id,revision:record.revision},{$set:{payload_json:await encode(saved),revision:record.revision+1}});
 if(result.updated!==1)throw Error('Rehearsal changed; refresh and retry');
 return {success:true,revision:record.revision+1};
}
