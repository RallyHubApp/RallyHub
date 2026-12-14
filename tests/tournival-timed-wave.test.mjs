import test from 'node:test';
import assert from 'node:assert/strict';
import {timedWave,startTimedWave,isOnlyTimedWaveStart} from '../base44/shared/tournivalTimedWave.js';
import {validateDelegatedTournivalHostEdit} from '../base44/functions/tournivalHostAccess/permissions.ts';
import {validateTournivalStateTransition as gate} from '../base44/functions/tournivalHostAccess/tournivalStateValidation.ts';
import {buildKnockoutState} from '../src/lib/tournivalKnockoutDraft.js';
import {generateQualificationFixtures} from '../src/lib/tournivalEngine.js';
import {indexTournivalMatches,scheduleTournivalCourts} from '../src/lib/tournivalScheduler.js';
const ids=Array.from({length:16},(_,i)=>'p'+i);
const rounds=generateQualificationFixtures(ids,4,2);
const pairs=Array.from({length:8},(_,i)=>({seed:i+1,player1:{id:ids[2*i]},player2:{id:ids[2*i+1]}}));
const fixture={playerIds:ids,seedOrder:ids,numCourts:4,numRounds:2,qualificationGames:2,actualStartedAt:Date.now()-10000,matchFormat:'timed_10',knockoutPairs:8,playoffFormat:'compass',rounds,results:{},matches:scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:4}).matches,status:'In Progress',currentRound:1};
for(const stage of ['qualification','knockout'])test(stage+' starts the entire wave in one protected state update',()=>{
 const at=Date.now();
 const s=stage==='qualification'?fixture:{...fixture,status:'Group Complete',knockoutState:buildKnockoutState(pairs,[],null,'compass')};
 const wave=timedWave(s); assert.equal(wave.ready.length,4);
 const next=startTimedWave(s,at);
 const started=(stage==='qualification'?next.matches:next.knockoutState.bracket).filter(m=>m.actualMatchStartedAt!=null);
 assert.equal(started.length,4); assert.ok(started.every(m=>m.actualMatchStartedAt===at));
 assert.ok(started.every(m=>!m.result));assert.deepEqual(next.results,s.results);assert.deepEqual(next.seedOrder,s.seedOrder);
 assert.ok(isOnlyTimedWaveStart(s,next));assert.equal(validateDelegatedTournivalHostEdit(s,next).valid,true);
 const checked=gate(s,next,{playerIds:ids});assert.equal(checked.valid,true,checked.error);
 assert.equal(isOnlyTimedWaveStart(s,{...next,duprEnabled:true}),false);
 assert.equal(isOnlyTimedWaveStart(s,{...next,status:'Completed'}),false);
 assert.throws(()=>startTimedWave(next,at+10),/no unstarted timed round/i);
});
test('blocked before commence, when paused, and in first-to-11',()=>{
 for(const changes of [{actualStartedAt:null},{paused:true},{matchFormat:'first_11_by1'}])assert.throws(()=>startTimedWave({...fixture,...changes}));
});
