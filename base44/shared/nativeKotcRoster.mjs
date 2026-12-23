import {acquireKotcDraftLock,currentKotcRoster,exactIds,kotcConflict} from './kotcDraftLock.mjs';
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const active=(g,now)=>g.status==='active'&&(!g.starts_at||Date.parse(g.starts_at)<=now)&&(!g.ends_at||Date.parse(g.ends_at)>now);
export async function allowedNativeKotc(e,user,t,scope,now=Date.now()){
 if(!user?.id||scope?.mode!=='yellow'||!t||t.format!=='King of the Court'||t.tenant_id!==scope.tenantId||t.host_club_id!==scope.clubId||
  ![scope.tenantId,scope.clubId,scope.rehearsalId].every(token)||String(t.description||'').includes('RALLYHUB_KOTC_SANDBOX_V1'))return false;
 if(user.role==='admin')return true;
 if(user.approval_status!=='approved'||user.active_tenant_id!==scope.tenantId||user.active_club_id!==scope.clubId)return false;
 const [event,club]=await Promise.all([e.TournamentUserAccess.filter({tournament_id:t.id,tenant_id:scope.tenantId,user_id:user.id,status:'active'}),e.ClubUserAccess.filter({tenant_id:scope.tenantId,club_id:scope.clubId,user_id:user.id,status:'active'})]);
 return event.some(g=>active(g,now)&&['event_host','event_manager'].includes(g.role))||club.some(g=>active(g,now)&&g.permission_bundle==='club_admin');
}
export async function importNativeKotc({e,user,tournament,scope,occurrenceId,expectedSourceRevision,readHandoff}){
 if(!await allowedNativeKotc(e,user,tournament,scope))throw kotcConflict('KOTC draft not available.',404);
 if(!token(occurrenceId)||!Number.isSafeInteger(expectedSourceRevision)||typeof readHandoff!=='function')throw kotcConflict('Choose an exact RallyHub session.');
 const read=async()=>{
  const result=await readHandoff({accountId:user.id,scope,occurrenceId,targetId:tournament.id,format:'kotc',selection:'confirmed'}),h=result?.handoff;
  if(result?.status!=='ready'||!h||h.targetId!==tournament.id||h.format!=='kotc'||h.selection!=='confirmed'||h.occurrenceId!==occurrenceId||
   h.tenantId!==scope.tenantId||h.clubId!==scope.clubId||h.rehearsalId!==scope.rehearsalId||!Number.isSafeInteger(h.revision)||
   !Array.isArray(h.playerIds)||!h.playerIds.length||h.playerIds.length>200||!h.playerIds.every(token)||new Set(h.playerIds).size!==h.playerIds.length)
    throw kotcConflict('Verified RallyHub session roster not available.');
  return {...h,playerIds:[...h.playerIds].sort()};
 };
 const initial=await read();
 if(initial.revision!==expectedSourceRevision)throw kotcConflict('Session roster changed. Refresh and import again.');
 const guard=await acquireKotcDraftLock({e,tournament});
 try{
  const t=guard.fresh;
  if(!await allowedNativeKotc(e,user,t,scope))throw kotcConflict('KOTC draft not available.',404);
  if(t.status!=='Draft')throw kotcConflict('Only an unstarted KOTC draft can import.');
  const first=await read();
  if(first.revision!==initial.revision||!exactIds(first.playerIds,initial.playerIds))throw kotcConflict('Session roster changed. Refresh and import again.');
  const roster=currentKotcRoster(t), members=[...(t.player_ids||[])], guests=(t.kotc_guest_roster||[]).map(g=>g.guest_id);
  const old=t.kotc_native_import;
  if(old&&(!token(old.occurrenceId)||!Array.isArray(old.playerIds)||!old.playerIds.every(token)||new Set(old.playerIds).size!==old.playerIds.length))throw kotcConflict('Previous native import needs review.');
  if(old&&old.occurrenceId!==occurrenceId)throw kotcConflict('Draft already linked to a different session.');
  const requested=new Set(first.playerIds),previous=new Set(old?.playerIds||[]);
  if(members.some(id=>previous.has(id)&&!requested.has(id)))throw kotcConflict('Some imported players are no longer attending. Review the roster before syncing.');
  const manuallyRemoved=first.playerIds.filter(id=>previous.has(id)&&!members.includes(id));
  const add=first.playerIds.filter(id=>!members.includes(id)&&!previous.has(id));
  if(first.playerIds.some(id=>guests.includes(id)))throw kotcConflict('Player identity conflicts with guest roster.');
  const scopedPlayers=await e.Player.filter({tenant_id:scope.tenantId,club_id:scope.clubId,id:{$in:first.playerIds}},'id',201);
  if(scopedPlayers.length!==first.playerIds.length||!exactIds(scopedPlayers.map(p=>p.id),first.playerIds)||
    new Set(scopedPlayers.map(p=>p.person_id)).size!==scopedPlayers.length||scopedPlayers.some(p=>p.tenant_id!==scope.tenantId||p.club_id!==scope.clubId||
      p.status!=='Active'||p.relationship_type!=='member'||p.relationship_status!=='active'||!token(p.person_id)))throw kotcConflict('One or more players need verified club links.');
  const merged=[...members,...add],all=[...merged,...guests],priorOrder=t.kotc_player_order||[];
  if(!Array.isArray(priorOrder)||new Set(priorOrder).size!==priorOrder.length||priorOrder.some(id=>!roster.includes(id)))throw kotcConflict('Existing seed order requires review.');
  const order=priorOrder.length?[...priorOrder,...all.filter(id=>!priorOrder.includes(id))]:[];
  if(all.length>200||(Number.isInteger(t.max_players)&&t.max_players>0&&all.length>t.max_players))throw kotcConflict('Import exceeds this event’s capacity.');
  const last=await read();
  if(last.revision!==first.revision||!exactIds(last.playerIds,first.playerIds))throw kotcConflict('Session roster changed during import. Refresh.');
  const marker={occurrenceId,revision:first.revision,playerIds:first.playerIds};
  if(!add.length&&old&&JSON.stringify(old)===JSON.stringify(marker))return {success:true,added:0,alreadyPresent:first.playerIds.length-manuallyRemoved.length,retainedManualRemovals:manuallyRemoved.length};
  const result=await e.Tournament.updateMany({...guard.held,status:t.status,player_ids:t.player_ids??null,kotc_guest_roster:t.kotc_guest_roster??null,kotc_player_order:t.kotc_player_order??null,kotc_native_import:t.kotc_native_import??null},
   {$set:{player_ids:merged,kotc_player_order:order,kotc_native_import:marker}});
  if(result.updated!==1)throw kotcConflict('Draft roster changed. Refresh and retry.');
  return {success:true,added:add.length,alreadyPresent:first.playerIds.length-add.length-manuallyRemoved.length,retainedManualRemovals:manuallyRemoved.length};
 }finally{await guard.release();}
}
// Explicit host roster editing after a native import. Uses the same lock
// as one-click imports and initial draw creation; the native provenance
// stays intact so a manually removed participant is not silently readded.
export async function editNativeKotcRoster({e,user,tournament,scope,expectedRosterIds,expectedOrder,patch}){
 if(!await allowedNativeKotc(e,user,tournament,scope))throw kotcConflict('KOTC draft not available.',404);
 const guard=await acquireKotcDraftLock({e,tournament});
 try{
  const t=guard.fresh;
  if(!await allowedNativeKotc(e,user,t,scope))throw kotcConflict('KOTC draft not available.',404);
  if(t.status!=='Draft'||!t.kotc_native_import)throw kotcConflict('A native KOTC draft is required.');
  if(!exactIds(currentKotcRoster(t),expectedRosterIds)||JSON.stringify(t.kotc_player_order||[])!==JSON.stringify(expectedOrder))
   throw kotcConflict('The roster or seed order changed. Refresh.');
  const members=patch?.player_ids??t.player_ids??[],guests=patch?.kotc_guest_roster??t.kotc_guest_roster??[];
  if(!Array.isArray(members)||!members.every(token)||!Array.isArray(guests)||guests.length>80||guests.some(g=>!/^guest_[a-zA-Z0-9_-]{8,70}$/.test(String(g?.guest_id||''))||typeof g.display_name!=='string'||!g.display_name.trim()||g.display_name.length>100))
   throw kotcConflict('Invalid member or guest roster.');
  const roster=[...members,...guests.map(g=>g.guest_id)];
  if(new Set(roster).size!==roster.length||roster.length>200||(Number.isInteger(t.max_players)&&t.max_players>0&&roster.length>t.max_players))throw kotcConflict('Duplicate player or event capacity exceeded.');
  const records=members.length?await e.Player.filter({tenant_id:scope.tenantId,club_id:scope.clubId,id:{$in:members}},'id',201):[];
  if(!exactIds(members,records.map(p=>p.id))||records.some(p=>p.tenant_id!==scope.tenantId||p.club_id!==scope.clubId||String(p.status||'').toLowerCase()!=='active'))throw kotcConflict('Player outside the active club roster.');
  let order=patch?.kotc_player_order??(t.kotc_player_order||[]).filter(id=>roster.includes(id));
  if(!Array.isArray(order)||new Set(order).size!==order.length||!order.every(id=>roster.includes(id)))throw kotcConflict('Invalid seed order.');
  if(order.length)order=[...order,...roster.filter(id=>!order.includes(id))];
  const saved=await e.Tournament.updateMany({...guard.held,status:t.status,player_ids:t.player_ids??null,kotc_guest_roster:t.kotc_guest_roster??null,kotc_player_order:t.kotc_player_order??null,kotc_native_import:t.kotc_native_import},
   {$set:{player_ids:members,kotc_guest_roster:guests.map(g=>({guest_id:g.guest_id,display_name:g.display_name.trim(),...(typeof g.added_at==='string'?{added_at:g.added_at}:{})})),kotc_player_order:order}});
  if(saved.updated!==1)throw kotcConflict('The roster changed. Refresh.');
  return {success:true};
 }finally{await guard.release();}
}
