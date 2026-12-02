import {validateTournivalScore,computeLeaderboard} from './tournivalEngine.js';
export function reviewQualification(state,playerMap={}){
 const errors=[],counts=new Map(state.playerIds.map(id=>[id,0]));let total=0,completed=0;
 for(const r of state.rounds||[])for(const c of r.courts||[]){
  total++;const score=state.results?.[r.roundNumber]?.[c.courtNumber];
  if(!score||!validateTournivalScore(score.scoreA,score.scoreB,state.matchFormat).valid||score.winner!==(Number(score.scoreA)>Number(score.scoreB)?'A':'B')){errors.push('Missing or invalid score: round '+r.roundNumber+' match '+c.courtNumber);continue;}
  completed++;for(const id of [...c.teamA,...c.teamB])counts.set(id,(counts.get(id)||0)+1);
 }
 if(state.matches?.some(m=>m.status!=='completed'))errors.push('Outstanding qualification matches');
 for(const [id,n] of counts)if(!(state.withdrawnPlayerIds||[]).includes(id)&&n!==(state.qualificationGames||state.numRounds))errors.push((playerMap[id]||id)+': unexpected match count '+n);
 const ranked=computeLeaderboard(state.playerIds,state.rounds,state.results,playerMap,state.seedOrder||state.playerIds).filter(p=>!(state.withdrawnPlayerIds||[]).includes(p.id));
 const limit=Math.max(4,Number(state.knockoutPairs||8)*2);
 const ties=[];
 const seeds=state.seedOrder||[];
 for(let i=0;i<ranked.length;){
  let j=i+1;while(j<ranked.length&&['points','pf','diff'].every(k=>ranked[i][k]===ranked[j][k]))j++;
  if(j-i>1){ties.push({names:ranked.slice(i,j).map(p=>p.name),from:i+1,to:j,cutoff:i<limit&&j>limit});if(seeds.length!==state.playerIds.length||new Set(seeds).size!==seeds.length||state.playerIds.some(id=>!seeds.includes(id)))errors.push('Confirmed seed order required to resolve ranking ties');}
  i=j;
 }
 if(ranked.length<limit)errors.push('Insufficient eligible players');
 return {total,completed,errors,ties,ranked,limit};
}
