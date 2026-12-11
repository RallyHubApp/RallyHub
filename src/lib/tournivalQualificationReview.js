import {buildTournivalResult,computeLeaderboard} from './tournivalEngine.js';
export function effectiveSeedOrder(state){
 const withdrawn=new Set(state.withdrawnPlayerIds||[]);
 const ids=[...new Set(state.playerIds||[])].filter(id=>!withdrawn.has(id));
 const active=new Set(ids),seeded=[...new Set((state.seedOrder||[]).filter(id=>active.has(id)))];
 return seeded.concat(ids.filter(id=>!seeded.includes(id)).sort());
}
// Use the same active field for visible standings and knockout qualification.
export function activeQualificationLeaderboard(state,playerMap={},fallbackPlayerIds=[]){
 const playerIds=effectiveSeedOrder({...state,playerIds:state.playerIds||fallbackPlayerIds});
 const names=Object.fromEntries(playerIds.map(id=>{
  const name=typeof playerMap[id]==='string'?playerMap[id].trim():'';
  return [id,name&&name!==id&&!/^[a-f0-9]{24}$/i.test(name)?name:'Player name unavailable'];
 }));
 return computeLeaderboard(playerIds,state.rounds||[],state.results||{},names,playerIds);
}
export function usesTwentyPlayerKnockoutPreview(state){
 return !!state&&effectiveSeedOrder(state).length===20&&Number(state.knockoutPairs||8)===8;
}
export function reviewQualification(state,playerMap={}){
 const errors=[],counts=new Map(state.playerIds.map(id=>[id,0]));let total=0,completed=0;
 for(const r of state.rounds||[])for(const c of r.courts||[]){
  total++;const score=state.results?.[r.roundNumber]?.[c.courtNumber];
  const resolved=score&&buildTournivalResult(score.scoreA,score.scoreB,state.matchFormat,score.servingSideAtHorn);
  if(!resolved||score.winner!==resolved.winner||score.method!==resolved.method||score.servingSideAtHorn!==resolved.servingSideAtHorn){errors.push('Missing or invalid score: round '+r.roundNumber+' match '+c.courtNumber);continue;}
  completed++;for(const id of [...c.teamA,...c.teamB])counts.set(id,(counts.get(id)||0)+1);
 }
 if(state.matches?.some(m=>m.status!=='completed'))errors.push('Outstanding qualification matches');
 for(const [id,n] of counts)if(!(state.withdrawnPlayerIds||[]).includes(id)&&n!==(state.qualificationGames||state.numRounds))errors.push((playerMap[id]||id)+': unexpected match count '+n);
 const ranked=activeQualificationLeaderboard(state,playerMap);
 const limit=Math.max(4,Number(state.knockoutPairs||8)*2);
 const ties=[];
 
 for(let i=0;i<ranked.length;){
  let j=i+1;while(j<ranked.length&&['points','pf','diff'].every(k=>ranked[i][k]===ranked[j][k]))j++;
  if(j-i>1){ties.push({ids:ranked.slice(i,j).map(p=>p.id),names:ranked.slice(i,j).map(p=>p.name),from:i+1,to:j,cutoff:i<limit&&j>limit});}
  i=j;
 }
 if(ranked.length<limit)errors.push('Insufficient eligible players');
 return {total,completed,errors,ties,ranked,limit};
}

export function resolveQualificationTies(review,preferences={}){const ranked=[...review.ranked],overrides=[];for(const tie of review.ties){const preferred=preferences[tie.ids.join('|')];if(!tie.ids.includes(preferred)||preferred===tie.ids[0])continue;const group=ranked.slice(tie.from-1,tie.to);const ordered=[group.find(p=>p.id===preferred),...group.filter(p=>p.id!==preferred)];ranked.splice(tie.from-1,group.length,...ordered);overrides.push({original:tie.ids,ordered:ordered.map(p=>p.id)});}return {ranked,overrides};}
