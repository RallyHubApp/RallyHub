import {scheduleTournivalCourts,startTournivalMatch,recordTournivalResult} from './tournivalScheduler.js';
import {validateTournivalScore} from './tournivalEngine.js';
export function replayFrames(data){
 const original=data.allMatches||[], bracket=data.bracket||[], frames=[];
 const snapshot=(stage,all,ks=[],label=stage)=>{const pid=data.player.id;frames.push({...data,stage,label,allMatches:all,bracket:ks,matches:all.filter(m=>[...m.teamA,...m.teamB].includes(pid)),knockout:ks.filter(m=>[m.pair1.player1.id,m.pair1.player2.id,m.pair2.player1.id,m.pair2.player2.id].includes(pid)),finalised:stage==='results'});};
 let matches=original.map(m=>({...m,status:'waiting',court:null,result:null,revision:0,actualMatchStartedAt:null,finishedAt:null}));
 snapshot('registration',[],[],'Registration');snapshot('fixtures',matches,[],'Fixtures published');snapshot('live',matches,[],'Waiting for allocation');
 matches=scheduleTournivalCourts(matches,{courts:data.courts}).matches;
 for(let i=0;i<original.length;i++){
 snapshot('live',matches,[],'Court allocations');
 const active=matches.find(m=>m.status==='playing');if(!active)throw Error('Replay has no active match');
 matches=startTournivalMatch(matches,active.id);snapshot('live',matches,[],'Match started');
 const r=original.find(m=>m.id===active.id)?.result;if(!r)throw Error('Complete host rehearsal first');
 const m=matches.find(m=>m.id===active.id);
 matches=recordTournivalResult(matches,{matchId:m.id,expectedRevision:m.revision,idempotencyKey:'replay-'+i,scoreA:r.scoreA,scoreB:r.scoreB,matchFormat:data.matchFormat,servingSideAtHorn:r.servingSideAtHorn},validateTournivalScore).matches;
 matches=matches.map(m=>m.status==='completed'?{...m,court:m.completedCourt||m.court}:m);snapshot('live',matches,[],'Result confirmed');
 matches=scheduleTournivalCourts(matches,{courts:data.courts,preferredCourt:active.court}).matches;
 }
 let ks=[];for(const stages of [['QF'],['SF'],['Final','3rd']]){
 const group=bracket.filter(m=>stages.includes(m.stage));if(!group.length)continue;
 ks=[...ks,...group.map(m=>({...m,result:null,actualMatchStartedAt:null}))];snapshot('knockout',matches,ks,'Knockout allocated');
 ks=ks.map(m=>stages.includes(m.stage)?{...m,actualMatchStartedAt:Date.now()}:m);snapshot('knockout',matches,ks,'Knockout in play');
 ks=ks.map(m=>group.find(g=>g.id===m.id)||m);snapshot('knockout',matches,ks,'Knockout results');
 }
 snapshot('results',matches,ks,'Final podium');return frames;
}
