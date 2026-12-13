import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateQualificationFixtures,buildTournivalResult,validateTournivalScore,createKnockoutPairs} from '../src/lib/tournivalEngine.js';
import {indexTournivalMatches,scheduleTournivalCourts} from '../src/lib/tournivalScheduler.js';
import {applyMatchCommand} from '../src/lib/tournivalMatchCommand.js';
import {replayFrames} from '../src/lib/tournivalPlayerReplay.js';
import {reviewQualification} from '../src/lib/tournivalQualificationReview.js';
import {calculateTournivalStats} from '../src/lib/tournivalStatistics.js';
import {buildKnockoutState} from '../src/lib/tournivalKnockoutDraft.js';
import {validateTournivalStateTransition as organiserGuard} from '../base44/functions/legacyTournamentManager/tournivalStateValidation.ts';
import {validateTournivalStateTransition as delegateGuard} from '../base44/functions/tournivalHostAccess/tournivalStateValidation.ts';
import {knockoutOperation as rehearsalKnockout} from '../base44/functions/legacyTournamentManager/knockoutOperation.ts';
import {knockoutOperation as delegatedKnockout} from '../base44/functions/tournivalHostAccess/knockoutOperation.ts';
import {playerSport as playerPortal} from '../base44/functions/tournivalPlayerPortal/playerSport.ts';
import {playerSport as rehearsalPlayer} from '../base44/functions/legacyTournamentManager/playerSport.ts';

const result=(side,score=7)=>({scoreA:score,scoreB:score,winner:side,method:'timed_serving_tiebreak',servingSideAtHorn:side});
const ids=Array.from({length:16},(_,i)=>'p'+i);
const rounds=generateQualificationFixtures(ids,3,3);
const guards=[organiserGuard,delegateGuard];
const projections=[playerPortal,rehearsalPlayer];
function running(format='timed_10'){
 const matches=scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:3}).matches;
 return {playerIds:ids,seedOrder:ids,numCourts:3,numRounds:rounds.length,qualificationGames:3,
  matchFormat:format,knockoutPairs:8,results:{},currentRound:1,status:'In Progress',rounds,matches,actualStartedAt:1};
}
function stage(state,op,body){
 const next=op(state,body,'ref');
 for(const guard of guards)assert.equal(guard(state,next,{playerIds:ids}).valid,true);
 return next;
}
test('only the two timed modes accept tied scores with an explicit serving winner',()=>{
 for(const format of ['timed_10','timed_15']){
  for(const side of ['A','B'])assert.deepEqual(buildTournivalResult('7','7',format,side),result(side));
  for(const side of [undefined,null,'none','C'])assert.equal(buildTournivalResult(7,7,format,side),null);
  for(const score of ['',null,undefined,-1,7.3])assert.equal(buildTournivalResult(score,score,format,'B'),null);
  assert.deepEqual(buildTournivalResult(9,8,format,'B'),{scoreA:9,scoreB:8,winner:'A'});
 }
 for(const format of ['first_11_by1','first_11_by2','timed_20'])assert.equal(buildTournivalResult(7,7,format,'A'),null);
 assert.deepEqual(buildTournivalResult(11,10,'first_11_by1'),{scoreA:11,scoreB:10,winner:'A'});
 assert.equal(buildTournivalResult(11,10,'first_11_by2'),null);
 assert.deepEqual(buildTournivalResult(11,13,'first_11_by2'),{scoreA:11,scoreB:13,winner:'B'});
});
for(const format of ['timed_10','timed_15'])test(format+' qualification persists an exact tie, points stay unchanged, standings and projections agree',()=>{
 // This gate checks scoring without a turnover wait; recovery has its own focused gate.
 let state={...running(format),restMinutes:0};const match=state.matches.find(m=>m.status==='playing');
 state=applyMatchCommand(state,{kind:'start',matchId:match.id,matchRevision:match.revision,operationId:'start'});
 const command={kind:'score',matchId:match.id,matchRevision:state.matches.find(m=>m.id===match.id).revision,operationId:'score',scoreA:7,scoreB:7};
 assert.throws(()=>applyMatchCommand(state,command),/serving at the horn/i);
 const scored=applyMatchCommand(state,{...command,servingSideAtHorn:'B'});
 assert.deepEqual(scored.matches.find(m=>m.id===match.id).result,result('B'));
 assert.deepEqual(scored.results[match.round][match.order+1],result('B'));
 assert.equal(applyMatchCommand(scored,{...command,servingSideAtHorn:'B'}),scored);
 for(const guard of guards){
  assert.equal(guard(state,scored,{playerIds:ids}).valid,true);
  for(const bad of [{winner:'A'},{method:undefined},{servingSideAtHorn:'X'},{scoreB:9}]){
   const injected=structuredClone(scored);
   Object.assign(injected.results[match.round][match.order+1],bad);
   injected.matches.find(m=>m.id===match.id).result={...injected.results[match.round][match.order+1]};
   assert.equal(guard(state,injected,{playerIds:ids}).valid,false);
  }
  const split=structuredClone(scored);split.results[match.round][match.order+1]=result('A');
  assert.match(guard(state,split,{playerIds:ids}).error,/disagrees/);
  const correction=structuredClone(scored);
  correction.results[match.round][match.order+1]=result('A');
  correction.matches.find(m=>m.id===match.id).result=result('A');
  assert.equal(guard(scored,correction,{playerIds:ids}).valid,false);
  assert.equal(guard(scored,correction,{playerIds:ids,correctionReason:'Confirm serving team'}).valid,true);
 }
 const stats=calculateTournivalStats({playerIds:ids,matches:scored.matches}).players;
 for(const id of match.teamB){const p=stats.find(r=>r.playerId===id);assert.deepEqual([p.wins,p.pointsFor,p.pointsAgainst,p.pointDiff],[1,7,7,0]);}
 for(const makePublic of projections)assert.deepEqual(makePublic(scored,'live',match.teamB[0]).allMatches.find(m=>m.id===match.id).result,result('B'));
 // Finish every other fixture; the qualification validator must admit the next bracket.
 state=scored;
 while(state.matches.some(m=>m.status!=='completed')){
  const m=state.matches.find(x=>x.status==='playing');assert.ok(m);
  if(m.actualMatchStartedAt==null)state=applyMatchCommand(state,{kind:'start',matchId:m.id,matchRevision:m.revision,operationId:'start-'+m.id});
  state=applyMatchCommand(state,{kind:'score',matchId:m.id,matchRevision:state.matches.find(x=>x.id===m.id).revision,operationId:'score-'+m.id,scoreA:8,scoreB:5});
 }
 const review=reviewQualification(state);assert.deepEqual(review.errors,[]);assert.equal(review.completed,12);
 const replayData={...rehearsalPlayer(state,'live',match.teamB[0]),player:{id:match.teamB[0]}};
 const replay=replayFrames(replayData);
 assert.equal(replay.at(-1).stage,'results');
 assert.deepEqual(replay.at(-1).allMatches.find(m=>m.id===match.id).result,result('B'));
});
for(const [name,op] of [['authorised rehearsal',rehearsalKnockout],['delegated live host',delegatedKnockout]])test(name+' honours A and B through QF/SF and manual/referee medals',()=>{
 const qualification=running('timed_15');
 const pairs=createKnockoutPairs(ids.map((id,i)=>({id,name:'Synthetic '+i})),ids);
 let state={...qualification,status:'Group Complete',knockoutState:buildKnockoutState(pairs)};
 for(const stageName of ['QF','SF']){
  const current=state.knockoutState.bracket.filter(m=>m.stage===stageName);
  for(const [i,m] of current.entries()){
   state=stage(state,op,{kind:'start',matchId:m.id,court:1});
   assert.throws(()=>op(state,{kind:'result',matchId:m.id,scoreA:7,scoreB:7},'ref'),/serving at the horn/i);
   const side=i%2?'A':'B';
   state=stage(state,op,{kind:'result',matchId:m.id,scoreA:7,scoreB:7,servingSideAtHorn:side});
   assert.deepEqual(state.knockoutState.bracket.find(x=>x.id===m.id).result,result(side));
  }
  const advanced=state.knockoutState.bracket.filter(m=>m.stage===(stageName==='QF'?'SF':'Final'));
  assert.ok(advanced[0].pair1.player1.id===current[0].pair2.player1.id);
 }
 const gold=state.knockoutState.bracket.find(m=>m.stage==='Final'),bronze=state.knockoutState.bracket.find(m=>m.stage==='3rd');
 state=stage(state,op,{kind:'start',matchId:gold.id,court:1});
 state=stage(state,op,{kind:'start',matchId:bronze.id,court:2});
 assert.throws(()=>op(state,{kind:'claim',matchId:gold.id,matchFormat:'first_11_by1',matchRevision:0},'ref'),/invalid match format/i);
 state=stage(state,op,{kind:'claim',matchId:gold.id,matchFormat:'timed_15',matchRevision:0});
 assert.throws(()=>op(state,{kind:'confirm',matchId:gold.id,matchRevision:1},'ref'),/serving at the horn/i);
 state=stage(state,op,{kind:'point',matchId:gold.id,side:'A',matchRevision:1});
 state=stage(state,op,{kind:'point',matchId:gold.id,side:'B',matchRevision:2});
 state=stage(state,op,{kind:'confirm',matchId:gold.id,servingSideAtHorn:'B',matchRevision:3});
 state=stage(state,op,{kind:'result',matchId:bronze.id,scoreA:8,scoreB:8,servingSideAtHorn:'A'});
 const goldSaved=state.knockoutState.bracket.find(m=>m.id===gold.id);
 assert.deepEqual(goldSaved.result,result('B',1));
 assert.equal(goldSaved.refereeScore.history.length,2);
 for(const proj of projections){
  const summary=proj(state,'results',gold.pair2.player1.id);
  assert.equal(summary.finalised,true);
  assert.deepEqual(summary.bracket.find(m=>m.id===gold.id).result,result('B',1));
 }
 const points={...qualification,matchFormat:'first_11_by2',knockoutState:{currentStage:'Final',pairs,bracket:[gold]}};
 const p=op(points,{kind:'start',matchId:gold.id,court:1},'ref');
 assert.throws(()=>op(p,{kind:'result',matchId:gold.id,scoreA:11,scoreB:11,servingSideAtHorn:'A'},'ref'));
 assert.throws(()=>op(p,{kind:'result',matchId:gold.id,scoreA:11,scoreB:10},'ref'));
 assert.deepEqual(op(p,{kind:'result',matchId:gold.id,scoreA:12,scoreB:10},'ref').knockoutState.bracket[0].result,{scoreA:12,scoreB:10,winner:'A'});
});
