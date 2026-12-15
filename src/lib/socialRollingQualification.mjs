import {scheduleTournivalCourts} from './tournivalScheduler.js';

const playerIds=m=>[...m.teamA,...m.teamB];

// Only point-based qualification uses rolling court assignment. Finish the
// existing wave before switching older events to this representation.
export function buildSocialRollingQueue(state) {
 if(state.settings.format==='timed'||state.current||state.pendingKnockout||state.done) throw Error('Rolling requires an unstarted points qualification wave.');
 return state.waves.slice(state.index,state.rounds.length).flatMap((wave,i)=>wave.courts.map((m,order)=>({
  ...m, plannedCourt:m.court, court:null, order, round:state.index+i+1, status:'waiting', revision:0
 })));
}

export function assignSocialRollingCourts(matches,options) {
 const earliestOutstanding=new Map();
 for(const match of matches){
  if(match.status==='completed')continue;
  for(const p of playerIds(match))earliestOutstanding.set(p,Math.min(earliestOutstanding.get(p)??Infinity,match.round));
 }
 const eligible=matches.filter(m=>m.status!=='waiting'||playerIds(m).every(p=>earliestOutstanding.get(p)===m.round));
 const result=scheduleTournivalCourts(eligible,options);
 const indexed=new Map(result.matches.map(match=>[match.id,match]));
 return {...result,matches:matches.map(m=>indexed.get(m.id)||m)};
}

export function acceptSocialRollingResult(matches,{matchId,court,revision,score,validateScore,at,courts,closing=false}) {
 const target=matches.find(m=>m.id===matchId);
 if(!target||target.status!=='playing'||target.court!==court||target.revision!==revision)throw Error('The active match changed. Refresh your court.');
 const result=validateScore(score);
 const updated=matches.map(m=>m===target?{...m,status:'completed',court:null,completedCourt:court,revision:m.revision+1,finishedAt:at,result}:m);
 return closing?{matches:updated,assignments:[]}:assignSocialRollingCourts(updated,{courts,preferredCourt:court,at});
}
