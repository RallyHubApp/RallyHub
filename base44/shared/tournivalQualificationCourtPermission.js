export const QUALIFICATION_COURT_EDIT_REASON='Host saved the unstarted qualification court layout';

const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sameExcept=(a,b,keys)=>[...new Set([...Object.keys(a||{}),...Object.keys(b||{})])]
 .every(k=>keys.includes(k)||eq(a?.[k],b?.[k]));
const players=m=>[...m.teamA,...m.teamB];
const pairKey=ids=>JSON.stringify([...ids].sort());
const unstarted=m=>m?.status==='playing'&&m.actualMatchStartedAt==null&&!m.result;

// Narrow host-link grant: existing unstarted fixtures only, without any change
// to the eligible field, round participants, starts, results or publication.
export function isOnlyUnstartedQualificationCourtEdit(before,after,reason){
 if(reason!==QUALIFICATION_COURT_EDIT_REASON||!before?.actualStartedAt||
   before.knockoutState||!after||before.status!=='In Progress'||!sameExcept(before,after,['matches','rounds']))return false;
 if(!Array.isArray(before.matches)||!Array.isArray(after.matches)||
   !Array.isArray(before.rounds)||!Array.isArray(after.rounds)||
   before.matches.length!==after.matches.length||before.rounds.length!==after.rounds.length)return false;
 const ready=new Set((before.playerIds||[]).filter(id=>!(before.unavailablePlayerIds||[]).includes(id)&&!(before.withdrawnPlayerIds||[]).includes(id)));
 const activeCourts=new Set(),activePlayers=new Set(),editable=new Map(),changed=new Map();
 let any=false;
 for(let i=0;i<before.matches.length;i++){
  const old=before.matches[i],next=after.matches[i];
  if(!old||!next||old.id!==next.id||!Array.isArray(next.teamA)||!Array.isArray(next.teamB))return false;
  const teamChange=!eq(old.teamA,next.teamA)||!eq(old.teamB,next.teamB);
  const position=old.court!==next.court;
  if(teamChange||position){
   if(!unstarted(old)||!sameExcept(old,next,['teamA','teamB','court','revision'])||next.revision!==old.revision+1)return false;
   if(next.teamA.length!==2||next.teamB.length!==2||new Set(players(next)).size!==4||
     players(next).some(id=>!players(old).includes(id)&&!ready.has(id)))return false;
   any=true;
  }else if(!sameExcept(old,next,[]))return false;
  if(next.status==='playing'){
   if(!Number.isInteger(next.court)||next.court<1||next.court>before.numCourts||activeCourts.has(next.court))return false;
   activeCourts.add(next.court);
   for(const id of players(next)){if(activePlayers.has(id))return false;activePlayers.add(id);}
  }
  if(unstarted(old)){
   const key=old.round+':'+old.order;
   editable.set(key,{old,next});
   if(teamChange)changed.set(key,{old,next});
  }
 }
 for(let i=0;i<before.rounds.length;i++){
  const old=before.rounds[i],next=after.rounds[i];
  if(!old||!next||!sameExcept(old,next,['courts','hostLockedPairs'])||
    !Array.isArray(next.courts)||old.courts.length!==next.courts.length)return false;
  const survivingPairs=new Set(),allowedLockChanges=new Set();
  for(let k=0;k<old.courts.length;k++){
   const a=old.courts[k],b=next.courts[k],entry=editable.get(old.roundNumber+':'+k);
   if(!a||!b||!sameExcept(a,b,['teamA','teamB']))return false;
   if(!eq(a.teamA,b.teamA)||!eq(a.teamB,b.teamB)){
    if(!changed.has(old.roundNumber+':'+k)||!eq(b.teamA,entry.next.teamA)||!eq(b.teamB,entry.next.teamB))return false;
   }else if(changed.has(old.roundNumber+':'+k))return false;
   for(const team of [b.teamA,b.teamB])survivingPairs.add(pairKey(team));
   if(entry)for(const team of [a.teamA,a.teamB,b.teamA,b.teamB])allowedLockChanges.add(pairKey(team));
  }
  const oldIds=old.courts.flatMap(players),newIds=next.courts.flatMap(players);
  if(new Set(newIds).size!==newIds.length||!eq(oldIds.sort(),newIds.sort()))return false;
  const oldLocks=old.hostLockedPairs??[],nextLocks=next.hostLockedPairs??[];
  if(!Array.isArray(oldLocks)||!Array.isArray(nextLocks)||new Set(nextLocks).size!==nextLocks.length||
    nextLocks.some(k=>!survivingPairs.has(k)))return false;
  const diff=[...oldLocks.filter(k=>!nextLocks.includes(k)),...nextLocks.filter(k=>!oldLocks.includes(k))];
  if(diff.some(k=>!allowedLockChanges.has(k)))return false;
  any||=diff.length>0;
 }
 return any;
}
