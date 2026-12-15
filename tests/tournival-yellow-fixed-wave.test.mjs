import test from 'node:test';
import assert from 'node:assert/strict';
import {yellowFixedWavePlan} from '../src/lib/tournivalYellowFixedWave.js';
import {applyMatchCommand} from '../src/lib/tournivalMatchCommand.js';
const p=n=>'p'+n;
const fixture=(round,order,status='waiting')=>({id:round+'-'+order,round,order,status,court:status==='playing'?order+1:null,calledAt:status==='playing'?1:null,actualMatchStartedAt:round===1?1:null,result:null,revision:0,teamA:[p(order*4),p(order*4+1)],teamB:[p(order*4+2),p(order*4+3)]});
const state=(other={})=>({rehearsal:true,numCourts:4,numRounds:2,currentRound:1,rounds:[{},{}],matchFormat:'timed_10',actualStartedAt:1,matches:[...Array.from({length:4},(_,i)=>fixture(1,i,'playing')),...Array.from({length:4},(_,i)=>fixture(2,i))],...other});
const score=(s,n)=>applyMatchCommand(s,{matchId:'1-'+n,matchRevision:0,operationId:'score'+n,kind:'score',scoreA:9,scoreB:6});
test('Yellow rolling calls are suppressed; last league score assigns whole next timed wave in same state',()=>{
 let s=state();
 for(let n=0;n<3;n++){s=score(s,n);assert.equal(s.matches.filter(m=>m.round===2&&m.status==='playing').length,0);}
 s=score(s,3);
 assert.equal(s.currentRound,2);
 assert.equal(s.matches.filter(m=>m.round===1&&m.result).length,4);
 assert.equal(s.matches.filter(m=>m.round===2&&m.status==='playing').length,4);
 assert.equal(s.matches.filter(m=>m.round===2&&m.actualMatchStartedAt!=null).length,0);
 assert.equal(yellowFixedWavePlan(s).canStart,true);
});
test('Explicit recovery holds every remaining court until ready, not one by one',()=>{
 let s=state({restMinutes:2});
 for(let n=0;n<4;n++)s=score(s,n);
 assert.equal(s.matches.filter(m=>m.round===2&&m.status==='playing').length,0);
 assert.equal(yellowFixedWavePlan(s).block,'player recovery');
 const after=Math.max(...Object.values(s.restUntil))+1;
 const plan=yellowFixedWavePlan(s,after);
 assert.equal(plan.assignments.length,4);
 assert.equal(yellowFixedWavePlan({...s,matches:plan.matches},after).canStart,true);
});
test('Existing partial round waits, then recovered allocation fills only the missing eligible courts',()=>{
 const s=state({currentRound:2,matches:[fixture(2,0,'playing'),fixture(2,1),fixture(2,2),fixture(2,3)]});
 assert.equal(yellowFixedWavePlan({...s,unavailablePlayerIds:['p4']}).block,'player unavailable');
 const plan=yellowFixedWavePlan(s);
 assert.equal(plan.canStart,false);assert.equal(plan.assignments.length,3);
 assert.equal(yellowFixedWavePlan({...s,matches:plan.matches}).canStart,true);
});
test('A scheduled three-court wave on a four-court venue does not require an unscheduled fourth and Red is untouched',()=>{
 const s=state({currentRound:2,matches:[fixture(2,0),fixture(2,1),fixture(2,2)]});
 assert.equal(yellowFixedWavePlan(s).assignments.length,3);
 assert.equal(yellowFixedWavePlan({...s,rehearsal:false}),null);
 const red=score(state({rehearsal:false,restMinutes:0}),0);
 assert.equal(red.matches.filter(m=>m.round===2&&m.status==='playing').length,1);
});

test('Yellow honors Retry-After and makes only one write on 429',async()=>{
 const {yellowRetryAt,yellowBusyError}=await import('../src/lib/tournivalYellowRateLimit.js');
 const {reliableTournivalSave}=await import('../src/lib/tournivalReliableSave.js');
 let calls=0;
 const err={response:{status:429,headers:{'retry-after':'4'}}};
 assert.equal(yellowRetryAt(err,1000),5000);
 assert.match(yellowBusyError(5000,1000).message,/retry in 4s/);
 await assert.rejects(reliableTournivalSave(async()=>{calls++;throw err;},{},{retryRateLimit:false,sleep:async()=>assert.fail('automatic retry')}),e=>e===err);
 assert.equal(calls,1);
});

test('Server rejects partial or split-time Yellow start; Red validation stays out of this gate',async()=>{
 const {yellowQualificationStartIsComplete}=await import('../base44/shared/tournivalYellowWaveGuard.js');
 const before=state({currentRound:2,matches:Array.from({length:4},(_,i)=>({...fixture(2,i,'playing'),actualMatchStartedAt:null}))});
 const started={...before,matches:before.matches.map(m=>({...m,actualMatchStartedAt:123}))};
 const partial={...before,matches:started.matches.map((m,i)=>i===0?m:before.matches[i])};
 assert.equal(yellowQualificationStartIsComplete(before,started),true);
 assert.equal(yellowQualificationStartIsComplete(before,partial),false);
 assert.equal(yellowQualificationStartIsComplete({...before,rehearsal:false},partial),true);
});

test('Yellow first-to-11 still refills one free court with an eligible match before the other courts finish',()=>{
 const points=state({matchFormat:'first_11_by1',restMinutes:0});
 const next=applyMatchCommand(points,{matchId:'1-0',matchRevision:0,operationId:'points-score',kind:'score',scoreA:11,scoreB:6});
 assert.equal(next.matches.filter(m=>m.round===1&&m.status==='playing').length,3);
 assert.equal(next.matches.filter(m=>m.round===2&&m.status==='playing').length,1);
});
