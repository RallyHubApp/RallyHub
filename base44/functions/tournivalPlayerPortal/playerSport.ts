import {publicPrizePresentation} from './prizePresentation.ts';

import {compassKnockoutComplete} from '../../shared/tournivalCompass.js';

// Read-only public sporting projection. Never return seed or rating metadata.
export function playerSport(state:any,stage:string,pid:string){
 const level=['registration','fixtures','live','knockout','results'].indexOf(stage);
 const result=(r:any)=>r?{scoreA:r.scoreA,scoreB:r.scoreB,winner:r.winner,
  ...(r.method==='timed_serving_tiebreak'&&Number.isInteger(r.scoreA)&&r.scoreA>=0&&r.scoreA===r.scoreB&&['A','B'].includes(r.servingSideAtHorn)&&r.winner===r.servingSideAtHorn
    ?{method:'timed_serving_tiebreak',servingSideAtHorn:r.servingSideAtHorn}:{})
 }:null;
 const pair=(p:any)=>p?{player1:{id:p.player1.id,name:p.player1.name},player2:{id:p.player2.id,name:p.player2.name}}:null;
 const all=level>=1?(state?.matches||[]).map((m:any)=>({id:m.id,round:m.round,order:m.order,court:level>=2?(m.court||m.completedCourt||null):m.court||null,teamA:m.teamA,teamB:m.teamB,status:level>=2?m.status:'scheduled',actualMatchStartedAt:level>=2?m.actualMatchStartedAt:null,finishedAt:level>=2?m.finishedAt:null,result:level>=2?result(m.result):null})):[];
 const bracket=level>=3?(state?.knockoutState?.bracket||[]).map((m:any)=>({id:m.id,stage:m.stage,...(m.compassPath?{label:String(m.label||'').slice(0,40),compassPath:m.compassPath==='plate'?'plate':'cup'}:{}),court:m.court||null,pair1:pair(m.pair1),pair2:pair(m.pair2),actualMatchStartedAt:m.actualMatchStartedAt,finishedAt:m.finishedAt,liveScore:m.refereeScore?{scoreA:m.refereeScore.scoreA,scoreB:m.refereeScore.scoreB}:null,result:result(m.result)})):[];
 const own=(m:any)=>[...(m.teamA||[]),...(m.teamB||[])].includes(pid);
 const ownK=(m:any)=>[m.pair1?.player1.id,m.pair1?.player2.id,m.pair2?.player1.id,m.pair2?.player2.id].includes(pid);
 const prize=publicPrizePresentation(level>=2?state?.spotPrize:null);
 return {...(level>=3&&state?.knockoutState?.playoffFormat==='compass'?{playoffFormat:'compass'}:{}),spotPrizeLive:prize.live,spotPrizeWinners:prize.winners,spotPrizeNumber:prize.prizeNumber,spotPrizeCandidateIds:prize.candidateIds,matches:all.filter(own),knockout:bracket.filter(ownK),allMatches:level>=2?all:[],bracket,courts:state?.numCourts||4,matchFormat:state?.matchFormat||'first_11_by1',finalised:level===4&&(state?.knockoutState?.playoffFormat!=='compass'||compassKnockoutComplete(state.knockoutState))&&!!bracket.find((m:any)=>m.stage==='Final'&&m.result)&&!!bracket.find((m:any)=>m.stage==='3rd'&&m.result)};
}
