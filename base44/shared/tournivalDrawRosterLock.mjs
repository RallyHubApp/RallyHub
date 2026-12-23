import {exactIds} from './kotcDraftLock.mjs';
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
export const drawConflict=(message,status=409)=>Object.assign(Error(message),{status,tournivalDrawRosterError:true});
const active=r=>['confirmed','pending_payment'].includes(r.registration_status);
export async function acquireTournivalDrawRosterLock({e,tournament,canManage}){
 if(String(tournament?.format||'').toLowerCase()!=='tournival'||!validId(tournament.id))throw drawConflict('Tournament scope unavailable.',404);
 // Historical events without a valid club/tenant cannot be native import targets.
 // Preserve their pre-existing sporting path; never manufacture a club scope.
 if(![tournament.tenant_id,tournament.host_club_id].every(validId)){
  const rows=await e.Tournament.filter({id:tournament.id});
  const fresh=rows?.length===1?rows[0]:null;
  if(!fresh||String(fresh.format||'').toLowerCase()!=='tournival'||!await canManage(fresh)||[fresh.tenant_id,fresh.host_club_id].every(validId))throw drawConflict('Tournament scope changed. Refresh.',409);
  return {fresh,held:null,release:async()=>({updated:0})};
 }
 const q={id:tournament.id,tenant_id:tournament.tenant_id,host_club_id:tournament.host_club_id};
 const lock=crypto.randomUUID(),held={...q,tournival_registration_lock:lock};
 const claim=await e.Tournament.updateMany({...q,tournival_registration_lock:null},{$set:{tournival_registration_lock:lock}});
 if(claim.updated!==1)throw drawConflict('Roster is being updated. Refresh and retry.');
 const release=()=>e.Tournament.updateMany(held,{$set:{tournival_registration_lock:null}});
 try{
  const freshRows=await e.Tournament.filter(held);
  if(freshRows.length!==1)throw drawConflict('Tournament scope changed.');
  const fresh=freshRows[0];
  if(String(fresh.format||'').toLowerCase()!=='tournival'||!await canManage(fresh))throw drawConflict('Tournament management access required.',403);
  return {fresh,held,release};
 }catch(error){await release();throw error;}
}
export async function checkNativeFirstDraw({e,tournament,chosenPlayerIds}){
 if(![tournament.tenant_id,tournament.host_club_id].every(validId))return false;
 const scope={tournament_id:tournament.id,tenant_id:tournament.tenant_id,club_id:tournament.host_club_id};
 const registrations=await e.TournivalRegistration.filter(scope,'id',500);
 if(!Array.isArray(registrations)||registrations.length>=500)throw drawConflict('Review the full registration list before starting.');
 const native=registrations.filter(r=>String(r.payment_reference||'').startsWith('manual:rallyhub:'));
 if(!native.length)return false;
 const roster=tournament.player_ids||[];
 if(!exactIds(roster,roster)||!exactIds(chosenPlayerIds,roster))throw drawConflict('RallyHub roster changed. Refresh and review the complete roster before the first draw.');
 const activeNative=native.filter(active);
 if(native.some(r=>!validId(r.player_id)||!validId(r.person_id)||active(r)!==roster.includes(r.player_id))||activeNative.some(r=>r.registration_status!=='confirmed'||r.payment_status!=='not_required')||new Set(activeNative.map(r=>r.player_id)).size!==activeNative.length||new Set(activeNative.map(r=>r.person_id)).size!==activeNative.length||new Set(activeNative.map(r=>r.payment_reference)).size>1)throw drawConflict('Native registrations and draft roster do not reconcile. Review before starting.',503);
 return true;
}
export async function projectLockedTournival({e,held,fresh,data}){
 if(!held){if([fresh.tenant_id,fresh.host_club_id].every(validId))throw drawConflict('Missing roster lock.',409);return e.Tournament.update(fresh.id,data);}
 const selector={...held,status:fresh.status,player_ids:fresh.player_ids??null,tournival_state:fresh.tournival_state??null};
 const saved=await e.Tournament.updateMany(selector,{$set:data});
 if(saved.updated!==1)throw drawConflict('Sporting state may be saved but the tournament projection needs reconciliation. Refresh before retrying.',503);
 return saved;
}
