const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
export const kotcConflict=(message,status=409)=>Object.assign(Error(message),{status,kotcRosterError:true});
const active=s=>!['cancelled','abandoned'].includes(String(s.status||'').toLowerCase());
export const exactIds=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.every(token)&&b.every(token)&&
 new Set(a).size===a.length&&new Set(b).size===b.length&&JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
export function currentKotcRoster(t){
 const members=t.player_ids??[], guests=t.kotc_guest_roster??[];
 if(!Array.isArray(members)||!Array.isArray(guests)||!members.every(token)||!guests.every(g=>token(g?.guest_id)))throw kotcConflict('Invalid current roster; refresh and review.');
 const ids=[...members,...guests.map(g=>g.guest_id)];
 if(new Set(ids).size!==ids.length)throw kotcConflict('Duplicate current roster; refresh and review.');
 return ids;
}
// The existing per-tournament registration write lock is shared with the
// native import and first KOTC draw; never mutate cancelled historical draws.
export async function acquireKotcDraftLock({e,tournament}){
 if(tournament?.format!=='King of the Court'||![tournament.id,tournament.tenant_id,tournament.host_club_id].every(token))throw kotcConflict('KOTC draft not available.');
 const q={id:tournament.id,tenant_id:tournament.tenant_id,host_club_id:tournament.host_club_id};
 const lock=crypto.randomUUID(), held={...q,tournival_registration_lock:lock};
 const claim=await e.Tournament.updateMany({...q,tournival_registration_lock:null},{$set:{tournival_registration_lock:lock}});
 if(claim.updated!==1)throw kotcConflict('The roster is being updated. Refresh and retry.');
 let success=false;
 const release=()=>e.Tournament.updateMany(held,{$set:{tournival_registration_lock:null}});
 try{
  const freshRows=await e.Tournament.filter(held);
  if(freshRows.length!==1)throw kotcConflict('The tournament changed; refresh before retrying.');
  const fresh=freshRows[0];
  const sessions=await e.KotcSession.filter({tournament_id:fresh.id},'-created_date',100);
  if(sessions.length>=100||sessions.some(active))throw kotcConflict('Round 1 already exists; use live roster controls.');
  success=true;
  return {fresh,held,release};
 }finally{if(!success)await release();}
}
export function checkNativeKotcDraw(t,expectedRosterIds,chosen){
 if(!t.kotc_native_import)return;
 const roster=currentKotcRoster(t);
 if(!exactIds(expectedRosterIds,roster)||!exactIds(chosen,roster))
  throw kotcConflict('RallyHub session roster changed. Refresh the roster before creating Round 1.');
}
