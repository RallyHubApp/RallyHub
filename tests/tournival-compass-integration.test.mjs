import test from 'node:test';
import assert from 'node:assert/strict';
import {knockoutOperation as handheld} from '../base44/functions/tournivalHostAccess/knockoutOperation.ts';
import {knockoutOperation as rehearsal} from '../base44/functions/legacyTournamentManager/knockoutOperation.ts';
import {playerSport as livePlayers} from '../base44/functions/tournivalPlayerPortal/playerSport.ts';
import {playerSport as rehearsalPlayers} from '../base44/functions/legacyTournamentManager/playerSport.ts';
import {effectivePlayerStage as liveStage} from '../base44/functions/tournivalPlayerPortal/effectivePlayerStage.ts';
import {effectivePlayerStage as rehearsalStage} from '../base44/functions/legacyTournamentManager/effectivePlayerStage.ts';
import {validateTournivalStateTransition as organiserSave} from '../base44/functions/legacyTournamentManager/tournivalStateValidation.ts';
import {validateTournivalStateTransition as hostSave} from '../base44/functions/tournivalHostAccess/tournivalStateValidation.ts';
import {buildKnockoutState} from '../src/lib/tournivalKnockoutDraft.js';
import {planKnockoutCourts,rearrangeUnstartedKnockoutCourts} from '../src/lib/tournivalKnockoutCourts.js';
import {tournivalCompassSetupError,isTournivalKnockoutStageMatch} from '../src/lib/tournivalCompass.js';
import {estimateDuration,generateQualificationFixtures} from '../src/lib/tournivalEngine.js';

const pairs=Array.from({length:8},(_,i)=>({seed:i+1,player1:{id:'a'+i,name:'Synthetic A '+i},player2:{id:'b'+i,name:'Synthetic B '+i}}));
const pid=pairs[0].player1.id,playerIds=pairs.flatMap(p=>[p.player1.id,p.player2.id]);
function makeState(playoffFormat){
 const rounds=generateQualificationFixtures(playerIds,4,2);
 return {playoffFormat,knockoutPairs:8,numRounds:rounds.length,numCourts:4,playerIds,actualStartedAt:100,
  rounds,results:{},matchFormat:'timed_10',status:'In Progress',knockoutState:buildKnockoutState(pairs,[],null,playoffFormat)};
}

for(const [label,handle,save,view,phase] of [
 ['handheld',handheld,hostSave,livePlayers,liveStage],['yellow rehearsal',rehearsal,organiserSave,rehearsalPlayers,rehearsalStage],
]){
 test(label+' scores every court in all three waves and releases results last',()=>{
  let state=makeState('compass');
  for(const name of ['QF','SF','Final']){
   assert.equal(state.knockoutState.currentStage,name);
   const matches=state.knockoutState.bracket.filter(m=>isTournivalKnockoutStageMatch(m,name));
   const courts=planKnockoutCourts(state.knockoutState.bracket,name,4);
   assert.equal(matches.length,4);assert.deepEqual(matches.map(m=>courts.get(m.id)),[1,2,3,4]);
   for(const m of matches)state=handle(state,{kind:'start',matchId:m.id,court:courts.get(m.id)},'mock-host');
   for(const [i,m] of matches.entries()){
    if(name==='Final'&&i<4)assert.equal(phase('knockout',state),'knockout');
    const before=state;
    state=handle(state,i===0?{kind:'result',matchId:m.id,scoreA:7,scoreB:7,servingSideAtHorn:'B'}:{kind:'result',matchId:m.id,scoreA:10,scoreB:6},'mock-host');
    assert.equal(save(before,state,{playerIds}).valid,true);
   }
   if(name==='QF')assert.equal(view(state,'knockout',pid).knockout.at(-1)?.compassPath,'plate');
  }
  assert.equal(phase('knockout',state),'results');
  const final=view(state,'results',pid);
  assert.equal(final.finalised,true);
  assert.equal(final.bracket.length,12);
  for(const m of final.bracket){assert.equal(m.pair1.seed,undefined);assert.equal(m.pair2.seed,undefined);}
  assert.deepEqual(final.bracket.slice(-4).map(m=>m.stage),['Final','3rd','5th','7th']);
  assert.ok(final.bracket.some(m=>m.result.servingSideAtHorn==='B'&&m.result.scoreA===m.result.scoreB));
  assert.equal(save(state,{...state,status:'Completed'},{playerIds}).valid,true);
 });
 test(label+' standard knockout is unchanged',()=>{
  let state=makeState('standard');
  const start=state.knockoutState.bracket;
  for(const [i,m] of start.entries()){
   state=handle(state,{kind:'start',matchId:m.id,court:i+1},'mock-host');
   state=handle(state,{kind:'result',matchId:m.id,scoreA:9,scoreB:2},'mock-host');
  }
  assert.equal(state.knockoutState.bracket.filter(m=>m.stage==='SF').length,2);
  assert.equal(view(state,'knockout',pid).playoffFormat,undefined);
 });
}
test('setup duration counts 12 playoff matches and locks selected format after start',()=>{
 const state=makeState('compass');
 const time=estimateDuration({numPlayers:16,numCourts:4,numRounds:2,matchFormat:'timed_10',knockoutPairs:8,playoffFormat:'compass',venueMinutes:90});
 assert.equal(time.knockoutMatches,12);assert.equal(time.knockoutWaves,3);assert.equal(time.qualificationWaves,2);
 assert.equal(organiserSave(null,{...state,numCourts:3},{playerIds}).valid,false);
 assert.equal(organiserSave(state,{...state,playoffFormat:'standard'},{playerIds}).valid,false);
 assert.equal(organiserSave(state,{...state,status:'Completed'},{playerIds}).valid,false);
});
