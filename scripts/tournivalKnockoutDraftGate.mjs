import test from 'node:test';
import assert from 'node:assert/strict';
import {generateQualificationFixtures,computeLeaderboard} from '../src/lib/tournivalEngine.js';
import {applyMatchCommand} from '../src/lib/tournivalMatchCommand.js';
import {indexTournivalMatches,scheduleTournivalCourts} from '../src/lib/tournivalScheduler.js';
import {knockoutOperation} from '../base44/functions/legacyTournamentManager/knockoutOperation.ts';
import {validateTournivalStateTransition as validate} from '../base44/functions/legacyTournamentManager/tournivalStateValidation.ts';
import {buildKnockoutState,knockoutDraftErrors,knockoutPresets,safeKnockoutFallback,suggestKnockout,swapKnockoutPlayers,validKnockoutWeights} from '../src/lib/tournivalKnockoutDraft.js';

const seeds=Array.from({length:20},(_,i)=>'seed-'+(i+1));
const rounds=generateQualificationFixtures(seeds,4,4);
function qualification(){
 let state={playerIds:seeds,seedOrder:seeds,rounds,numRounds:4,qualificationGames:4,numCourts:4,matchFormat:'first_11_by1',actualStartedAt:'test',matches:scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:4}).matches,results:{},status:'In Progress'};
 while(state.matches.some(m=>m.status!=='completed')){
  const active=state.matches.filter(m=>m.status==='playing');
  assert.ok(active.length&&active.length<=4);
  for(const [i,m] of active.entries()){
   state=applyMatchCommand(state,{kind:'start',matchId:m.id,matchRevision:m.revision,operationId:'start'+m.id});
   const x=state.matches.find(x=>x.id===m.id), scores=i%2?[11,7+i]:[4+i,11];
   const next=applyMatchCommand(state,{kind:'score',matchId:x.id,matchRevision:x.revision,operationId:'score'+x.id,scoreA:scores[0],scoreB:scores[1]});
   const verdict=validate(state,next,{playerIds:seeds});assert.equal(verdict.valid,true,verdict.error);
   state=next;
  }
 }
 return state;
}
const qualified=state=>computeLeaderboard(seeds,rounds,state.results,Object.fromEntries(seeds.map(id=>[id,id])),seeds).slice(0,16);

test('all presets and custom weights deterministically place each qualifier once and protect the first two bracket seeds',()=>{
 const state=qualification(), q=qualified(state);
 for(const weights of [...Object.values(knockoutPresets).map(p=>p.weights),[100,0,0],[0,100,0],[0,0,100]]){
  const pairs=suggestKnockout(q,seeds,rounds,state.results,weights);
  assert.deepEqual(pairs,suggestKnockout(q,seeds,rounds,state.results,weights));
  assert.deepEqual(knockoutDraftErrors(pairs,q,seeds),[]);
  assert.deepEqual(buildKnockoutState(pairs).bracket.map(m=>[m.pair1.seed,m.pair2.seed]),[[1,8],[4,5],[3,6],[2,7]]);
 }
 for(const w of [[50,35,14],[110,0,-10],['25',55,20],[]])assert.equal(validKnockoutWeights(w),false);
 assert.throws(()=>suggestKnockout(q,seeds,rounds,state.results,[50,35,14]),/100/);
});
test('fallback always assigns exactly 16 valid players and a manual swap remains reversible',()=>{
 const state=qualification(),q=qualified(state);
 for(let i=0;i<16;i++){
  const order=[...q.slice(i),...q.slice(0,i)];const fallback=safeKnockoutFallback(order,seeds);
  assert.deepEqual(knockoutDraftErrors(fallback,q,seeds),[]);
  const a={pair:0,role:'player1'},b={pair:1,role:'player2'};
  assert.deepEqual(swapKnockoutPlayers(swapKnockoutPlayers(fallback,a,b),a,b),fallback);
 }
});
test('optimised draft persists through 20 qualification scores and all 8 knockout scores to a completed podium state',()=>{
 let state=qualification(), q=qualified(state);
 const pairs=suggestKnockout(q,seeds,state.rounds,state.results,knockoutPresets.balanced.weights);
 let next={...state,knockoutState:buildKnockoutState(pairs)};
 assert.equal(validate(state,next,{playerIds:seeds}).valid,true);state=next;
 for(const stage of ['QF','SF','Final']){
   const matches=state.knockoutState.bracket.filter(m=>m.stage===stage||(stage==='Final'&&m.stage==='3rd'));
   assert.equal(matches.length,stage==='QF'?4:2);
   for(const [i,m] of matches.entries())state=knockoutOperation(state,{kind:'start',matchId:m.id,court:i+1},'host');
   for(const m of matches)state=knockoutOperation(state,{kind:'result',matchId:m.id,scoreA:11,scoreB:8},'host');
 }
 assert.equal(state.knockoutState.bracket.filter(m=>m.result).length,8);
 assert.equal(validate(state,{...state,status:'Completed'},{playerIds:seeds}).valid,true);
});
