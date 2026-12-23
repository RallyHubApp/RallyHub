import {acquireInterclubRosterLock,interclubConflict,interclubRosterFingerprint} from './interclubRosterLock.mjs';
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const active=(r,now)=>r.status==='active'&&(!r.starts_at||Date.parse(r.starts_at)<=now)&&(!r.ends_at||Date.parse(r.ends_at)>now);
const activePlayer=r=>['active','late'].includes(r.status);
const sides=['pool','club_a','club_b'];
const identityFingerprint=rows=>JSON.stringify(rows.map(r=>[r.id,r.source_player_id??null,r.source_person_id??null,r.unique_identity_key??null]).sort((a,b)=>a[0].localeCompare(b[0])));
const canon=v=>String(v||'').trim().toLowerCase().replace(/\s+/g,' ');
export async function allowedNativeInterclub(e,user,event,scope,now=Date.now()){
 if(!user?.id||scope?.mode!=='yellow'||!event||event.tenant_id!==scope.tenantId||event.host_club_id!==scope.clubId||
  ![scope.tenantId,scope.clubId,scope.rehearsalId,event.id,event.tournament_id].every(token))return false;
 if(user.role==='admin')return true;
 if(user.approval_status!=='approved'||user.active_tenant_id!==scope.tenantId||user.active_club_id!==scope.clubId)return false;
 const [grants,scorers]=await Promise.all([e.TournamentUserAccess.filter({tournament_id:event.tournament_id,tenant_id:scope.tenantId,user_id:user.id,status:'active'}),e.ClubChallengeScorer.filter({challenge_event_id:event.id,tenant_id:scope.tenantId,user_id:user.id,active:true})]);
 return grants.some(g=>active(g,now)&&['event_manager','event_host'].includes(g.role))||scorers.some(g=>g.active===true&&['owner','organiser'].includes(g.role));
}
async function resolveSide(e,event,scope,side){
 if(side==='pool')return {clubId:scope.clubId,clubName:''};
 const links=await e.TournamentClub.filter({tournament_id:event.tournament_id,tenant_id:scope.tenantId},'side',20);
 const sideCode=side==='club_a'?'A':'B';
 const selected=links.filter(r=>r.side===sideCode);
 if(links.length>=20||selected.length!==1||selected[0].source_type!=='rallyhub_club'||selected[0].club_id!==scope.clubId||
  (selected[0].participant_tenant_id||selected[0].tenant_id)!==scope.tenantId||['withdrawn','locked'].includes(selected[0].roster_status))
  throw interclubConflict('Selected team is not the verified RallyHub club. Import into the correct team or Player Pool.');
 return {clubId:scope.clubId,clubName:String(selected[0].club_name_snapshot||'').slice(0,120)};
}
export async function importNativeInterclub({e,user,event,scope,side,occurrenceId,expectedSourceRevision,readHandoff}){
 if(!await allowedNativeInterclub(e,user,event,scope))throw interclubConflict('Interclub draft unavailable.',404);
 if(!sides.includes(side)||!token(occurrenceId)||!Number.isSafeInteger(expectedSourceRevision)||typeof readHandoff!=='function')throw interclubConflict('Choose an exact RallyHub session.');
 const read=async()=>{
  const result=await readHandoff({accountId:user.id,scope,occurrenceId,targetId:event.id,format:'interclub',side,selection:'confirmed'}),h=result?.handoff;
  if(result?.status!=='ready'||!h||h.targetId!==event.id||h.format!=='interclub'||h.side!==side||h.selection!=='confirmed'||h.occurrenceId!==occurrenceId||h.tenantId!==scope.tenantId||h.clubId!==scope.clubId||h.rehearsalId!==scope.rehearsalId||!Number.isSafeInteger(h.revision)||!Array.isArray(h.playerIds)||!h.playerIds.length||h.playerIds.length>100||!h.playerIds.every(token)||new Set(h.playerIds).size!==h.playerIds.length)
   throw interclubConflict('Verified RallyHub session roster not available.');
  return {...h,playerIds:[...h.playerIds].sort()};
 };
 const initial=await read();
 if(initial.revision!==expectedSourceRevision)throw interclubConflict('Session roster changed. Refresh.');
 const guard=await acquireInterclubRosterLock({e,event,allowedStatuses:['draft']});
 let pending=false, created=[], op;
 try{
  const t=guard.fresh;
  if(!await allowedNativeInterclub(e,user,t,scope))throw interclubConflict('Interclub draft unavailable.',404);
  const target=await resolveSide(e,t,scope,side);
  const fixtures=await e.ClubChallengeMatch.filter({challenge_event_id:t.id},'round_number',1);
  if(fixtures.length)throw interclubConflict('Fixtures exist. Native import is only available before the draw.');
  const first=await read();
  if(first.revision!==initial.revision||first.playerIds.join('|')!==initial.playerIds.join('|'))throw interclubConflict('Session roster changed. Refresh.');
  const participants=await e.ClubChallengeParticipant.filter({challenge_event_id:t.id},'event_rank',200);
  if(participants.length>=200||participants.some(p=>p.tenant_id!==scope.tenantId||p.tournament_id!==t.tournament_id))throw interclubConflict('Roster needs review.');
  const fingerprint=interclubRosterFingerprint(participants),identityBefore=identityFingerprint(participants);
  const players=await e.Player.filter({tenant_id:scope.tenantId,club_id:scope.clubId,id:{$in:first.playerIds}},'id',101);
  if(players.length!==first.playerIds.length||new Set(players.map(p=>p.id)).size!==players.length||new Set(players.map(p=>p.person_id)).size!==players.length||
   players.some(p=>!first.playerIds.includes(p.id)||p.tenant_id!==scope.tenantId||p.club_id!==scope.clubId||p.status!=='Active'||p.relationship_type!=='member'||p.relationship_status!=='active'||!token(p.person_id)||!String(p.full_name||'').trim()))throw interclubConflict('One or more players need verified club links.');
  const previous=t.native_roster_imports||[];
  if(!Array.isArray(previous)||previous.some(m=>!sides.includes(m.side)||!token(m.occurrenceId)||!Array.isArray(m.playerIds)||!m.playerIds.every(token)))throw interclubConflict('Earlier native import needs review.');
  const earlier=previous.find(m=>m.side===side);
  if(earlier&&earlier.occurrenceId!==occurrenceId)throw interclubConflict('This team already imported another session.');
  const previousIds=new Set(earlier?.playerIds||[]),requested=new Set(first.playerIds);
  if(participants.some(p=>activePlayer(p)&&previousIds.has(p.source_player_id)&&!requested.has(p.source_player_id)))throw interclubConflict('Previously imported players are no longer attending. Review the roster before syncing.');
  const additions=[],skipped=[],removed=[];
  for(const p of players.sort((a,b)=>String(a.full_name).localeCompare(String(b.full_name),'en-IE')||a.id.localeCompare(b.id))){
   const matches=participants.filter(r=>r.source_player_id===p.id||r.source_person_id===p.person_id||r.unique_identity_key==='person-'+p.person_id);
   if(matches.length>1)throw interclubConflict('Duplicate player identity requires review.');
   const old=matches[0];
   if(old){
    if(old.source_player_id&&old.source_player_id!==p.id||old.source_person_id&&old.source_person_id!==p.person_id)throw interclubConflict('Roster identity conflict.');
    if(activePlayer(old)&&side!=='pool'&&old.side!==side)throw interclubConflict('A player is already assigned to another team or pool. Review manually.');
    if(activePlayer(old))skipped.push(p.id);else removed.push(p.id);
    continue;
   }
   if(previousIds.has(p.id)){removed.push(p.id);continue;}
   if(participants.some(r=>activePlayer(r)&&!r.source_player_id&&!r.source_person_id&&canon(r.display_name)===canon(p.full_name)))throw interclubConflict('An unlinked roster name needs identity review.');
   additions.push(p);
  }
  if(participants.length+additions.length>=200)throw interclubConflict('Roster capacity requires review.');
  const marker={side,occurrenceId,revision:first.revision,playerIds:first.playerIds};
  if(!additions.length&&earlier&&JSON.stringify(earlier)===JSON.stringify(marker))return {success:true,added:0,alreadyPresent:skipped.length,retainedManualRemovals:removed.length};
  // Durable import claim prevents an ambiguous partial create from ever
  // being drawn or overwritten until its exact saved participants are reviewed.
  op=crypto.randomUUID();
  const claim=await e.ClubChallengeEvent.updateMany({...guard.held,status:'draft',native_roster_pending:null},{$set:{native_roster_pending:JSON.stringify({op,side,occurrenceId,revision:first.revision,sourcePlayerIds:first.playerIds,playerIds:additions.map(p=>p.id)}),club_a_roster_saved_at:null,club_b_roster_saved_at:null,fairness_json:'',event_pack_stale:true}});
  if(claim.updated!==1)throw interclubConflict('Event changed. Refresh.');
  pending=true;
  const pendingValue=JSON.stringify({op,side,occurrenceId,revision:first.revision,sourcePlayerIds:first.playerIds,playerIds:additions.map(p=>p.id)});
  const rank=Math.max(0,...participants.filter(p=>p.side===side).map(p=>Number(p.event_rank||0)));
  if(additions.length){
   const rows=additions.map((p,i)=>({tenant_id:scope.tenantId,challenge_event_id:t.id,tournament_id:t.tournament_id,side,source_player_id:p.id,source_person_id:p.person_id,display_name:String(p.full_name).trim().slice(0,120),participant_type:'member',represented_club_id:target.clubId,represented_club_name:target.clubName,event_rank:rank+i+1,roster_role:'rotation',status:'active',available_from_round:1,unique_identity_key:'person-'+p.person_id,native_import_operation_id:op}));
   // If bulkCreate is ambiguous leave the pending claim intact. Never blindly
   // retry or delete participants whose creation was not acknowledged.
   const made=await e.ClubChallengeParticipant.bulkCreate(rows);
   if(!Array.isArray(made)||made.length!==rows.length||made.some(r=>r.native_import_operation_id!==op||!token(r.id)))throw interclubConflict('Import needs roster reconciliation.',503);
   created=made;
  }
  const last=await read();
  const reread=await e.ClubChallengeParticipant.filter({challenge_event_id:t.id},'event_rank',200);
  const earlierRows=reread.filter(r=>r.native_import_operation_id!==op);
  const finalTarget=await resolveSide(e,t,scope,side);
  if(finalTarget.clubId!==target.clubId||last.revision!==first.revision||last.playerIds.join('|')!==first.playerIds.join('|')||interclubRosterFingerprint(earlierRows)!==fingerprint||identityFingerprint(earlierRows)!==identityBefore)
   throw interclubConflict('Roster changed during import. It requires reconciliation.');
  await e.ClubChallengeAudit.create({tenant_id:scope.tenantId,challenge_event_id:t.id,action:'participants_imported_rallyhub',user_id:user.id,occurred_at:new Date().toISOString(),new_value_json:JSON.stringify({operationId:op,side,occurrenceId,revision:first.revision,created:created.length,skipped:skipped.length}),note:'Native session roster imported; no payment or membership records changed.'});
  const saved=await e.ClubChallengeEvent.updateMany({...guard.held,status:'draft',native_roster_pending:pendingValue},{$set:{native_roster_pending:null,native_roster_imports:[...previous.filter(m=>m.side!==side),marker]}});
  if(saved.updated!==1)throw interclubConflict('Final roster save could not be verified.',503);
  pending=false;
  return {success:true,added:created.length,alreadyPresent:skipped.length,retainedManualRemovals:removed.length};
 }catch(error){
  if(pending)throw interclubConflict('Import requires roster reconciliation before editing or generating a draw.',503);
  throw error;
 }finally{await guard.release();}
}
// Recovery is read-and-finalize only. Never retrigger an ambiguous create.
// If even one expected participant is missing or the source changed, leave
// the claim blocked for administrator review (no automatic deletion).
export async function recoverNativeInterclub({e,user,event,scope,readHandoff}){
 if(user?.role!=='admin'||!await allowedNativeInterclub(e,user,event,scope))throw interclubConflict('Administrator review required.',403);
 const guard=await acquireInterclubRosterLock({e,event,allowedStatuses:['draft'],recoverPending:true});
 try{
  const t=guard.fresh;
  if(!t.native_roster_pending)return {status:'nothing_to_reconcile'};
  const raw=t.native_roster_pending;
  let p;try{p=JSON.parse(raw);}catch{throw interclubConflict('Import evidence requires review.');}
  const uniq=a=>Array.isArray(a)&&a.every(token)&&new Set(a).size===a.length;
  if(!token(p.op)||!sides.includes(p.side)||!token(p.occurrenceId)||!Number.isSafeInteger(p.revision)||!uniq(p.playerIds)||!uniq(p.sourcePlayerIds)||p.playerIds.some(id=>!p.sourcePlayerIds.includes(id)))throw interclubConflict('Import evidence requires review.');
  const target=await resolveSide(e,t,scope,p.side);
  if((await e.ClubChallengeMatch.filter({challenge_event_id:t.id},'round_number',1)).length)throw interclubConflict('Fixtures exist; administrator review required.');
  const result=await readHandoff({accountId:user.id,scope,occurrenceId:p.occurrenceId,targetId:t.id,format:'interclub',side:p.side,selection:'confirmed'}),h=result?.handoff;
  if(result?.status!=='ready'||!h||h.revision!==p.revision||h.occurrenceId!==p.occurrenceId||h.targetId!==t.id||h.side!==p.side||h.format!=='interclub'||h.selection!=='confirmed'||h.tenantId!==scope.tenantId||h.clubId!==scope.clubId||h.rehearsalId!==scope.rehearsalId||!uniq(h.playerIds)||[...h.playerIds].sort().join('|')!==[...p.sourcePlayerIds].sort().join('|'))throw interclubConflict('Session changed; administrator review required.');
  const rows=await e.ClubChallengeParticipant.filter({challenge_event_id:t.id},'event_rank',200);
  const own=rows.filter(r=>r.native_import_operation_id===p.op);
  const players=p.playerIds.length?await e.Player.filter({tenant_id:scope.tenantId,club_id:scope.clubId,id:{$in:p.playerIds}},'id',101):[];
  if(rows.length>=200||players.length!==p.playerIds.length||!uniq(players.map(r=>r.id))||own.length!==p.playerIds.length||!uniq(own.map(r=>r.source_player_id))||
   own.some(r=>{const player=players.find(x=>x.id===r.source_player_id);return !player||player.tenant_id!==scope.tenantId||player.club_id!==scope.clubId||player.status!=='Active'||player.relationship_type!=='member'||player.relationship_status!=='active'||r.source_person_id!==player.person_id||r.tenant_id!==scope.tenantId||r.tournament_id!==t.tournament_id||r.side!==p.side||r.represented_club_id!==target.clubId||r.status!=='active'||rows.filter(x=>x.source_person_id===r.source_person_id||x.source_player_id===r.source_player_id).length!==1;}))throw interclubConflict('Partial or ambiguous participant save; administrator review required.');
  const earlier=t.native_roster_imports||[];
  if(!Array.isArray(earlier)||earlier.some(m=>m.side===p.side&&m.occurrenceId!==p.occurrenceId))throw interclubConflict('Earlier link changed; administrator review required.');
  const marker={side:p.side,occurrenceId:p.occurrenceId,revision:p.revision,playerIds:p.sourcePlayerIds};
  await e.ClubChallengeAudit.create({tenant_id:scope.tenantId,challenge_event_id:t.id,action:'rallyhub_native_import_reconciled',user_id:user.id,occurred_at:new Date().toISOString(),new_value_json:JSON.stringify({operationId:p.op,confirmedRows:own.length}),note:'Verified exact persisted participant rows; no repeat creation.'});
  const saved=await e.ClubChallengeEvent.updateMany({...guard.held,status:'draft',native_roster_pending:raw},{$set:{native_roster_pending:null,native_roster_imports:[...earlier.filter(m=>m.side!==p.side),marker]}});
  if(saved.updated!==1)throw interclubConflict('Reconciliation save not verified.',503);
  return {status:'reconciled',verified:own.length};
 }finally{await guard.release();}
}
