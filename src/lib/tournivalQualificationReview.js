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
 const ranked=computeLeaderboard(state.playerIds,state.rounds,state.results,playerMap).filter(p=>!(state.withdrawnPlayerIds||[]).includes(p.id));
 const limit=Math.max(4,Number(state.knockoutPairs||8)*2);
 const ties=ranked.slice(0,limit).filter((p,i)=>{const q=ranked[i+1];return q&&p.points===q.points&&p.pf===q.pf&&p.diff===q.diff;}).map(p=>p.name);
 if(ranked.length<limit)errors.push('Insufficient eligible players');
 return {total,completed,errors,ties,ranked,limit};
}
