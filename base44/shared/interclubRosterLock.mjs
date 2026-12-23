const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
export const interclubConflict=(message,status=409)=>Object.assign(Error(message),{status,interclubRosterError:true});
import {interclubRosterFingerprint} from '../../src/lib/ccc/interclubRosterFingerprint.mjs';
export {interclubRosterFingerprint};
export async function acquireInterclubRosterLock({e,event,allowedStatuses=['draft','draw_generated'],recoverPending=false}){
 if(!event||![event.id,event.tenant_id,event.tournament_id].every(token))throw interclubConflict('Interclub event unavailable.');
 const q={id:event.id,tenant_id:event.tenant_id,tournament_id:event.tournament_id};
 const lock=crypto.randomUUID(),held={...q,roster_write_lock:lock};
 const claim=await e.ClubChallengeEvent.updateMany({...q,roster_write_lock:null},{$set:{roster_write_lock:lock}});
 if(claim.updated!==1)throw interclubConflict('Roster is being updated. Refresh and retry.');
 let success=false;
 const release=()=>e.ClubChallengeEvent.updateMany(held,{$set:{roster_write_lock:null}});
 try{
  const freshRows=await e.ClubChallengeEvent.filter(held);
  if(freshRows.length!==1)throw interclubConflict('Event changed. Refresh.');
  const fresh=freshRows[0];
  if(!allowedStatuses.includes(fresh.status)||fresh.actual_started_at||fresh.draw_approved_at)throw interclubConflict('Draw already approved or play started.');
  if(fresh.native_roster_pending&&!recoverPending)throw interclubConflict('An earlier import requires roster reconciliation.');
  success=true;return {fresh,held,release};
 }finally{if(!success)await release();}
}
export function checkInterclubDrawSnapshot(event,rows,expected){
 if(!event.native_roster_imports?.length)return;
 if(expected!==interclubRosterFingerprint(rows))throw interclubConflict('The Interclub roster changed. Refresh, save both teams and regenerate the draw.');
}
