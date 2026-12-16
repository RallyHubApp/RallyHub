import test from 'node:test';
import assert from 'node:assert/strict';
import {assignSocialRollingCourts,acceptSocialRollingResult,buildSocialRollingQueue} from '../../src/lib/socialRollingQualification.mjs';
import {socialPlayerProjection} from '../../src/lib/socialTournivalTrialService.mjs';
import {verifyCourtIntegrity} from '../../src/lib/tournivalScheduler.js';
const m=(id,round,players)=>({id,round,order:0,teamA:players.slice(0,2),teamB:players.slice(2),status:'waiting',court:null,revision:0});
const initial=()=>[
 m('a',1,[1,2,3,4]),m('b',1,[5,6,7,8]),m('c',1,[9,10,11,12]),m('d',1,[13,14,15,16]),
 m('e',2,[1,3,2,4]),m('f',2,[5,9,6,10]),m('g',2,[7,11,8,12]),m('h',2,[13,15,14,16]),
 m('i',3,[1,5,9,13]),
];
const start=()=>assignSocialRollingCourts(initial(),{courts:4,at:1}).matches;
const score=(matches,id,court,revision=1)=>acceptSocialRollingResult(matches,{matchId:id,court,revision,score:[11,8],validateScore:([a,b])=>({scoreA:a,scoreB:b}),at:2,courts:4});
test('points: one completed court releases its next eligible fixture without waiting for the other three',()=>{
 const first=start();
 assert.equal(first.filter(m=>m.status==='playing').length,4);
 const next=score(first,'a',1);
 assert.deepEqual(next.assignments,[{matchId:'e',court:1}]);
 assert.ok(next.matches.find(m=>m.id==='b').status==='playing');
 assert.ok(next.matches.find(m=>m.id==='i').status==='waiting');
 verifyCourtIntegrity(next.matches,4);
});
test('points: blocked players, wrong court, stale and duplicate submits cannot move the schedule',()=>{
 const first=start();
 assert.throws(()=>score(first,'a',2),/active match changed/);
 assert.throws(()=>score(first,'a',1,0),/active match changed/);
 const waiting=score(first,'b',2);
 assert.equal(waiting.assignments.length,0);
 assert.throws(()=>score(waiting.matches,'b',2),/active match changed/);
 const after=score(waiting.matches,'c',3);
 assert.deepEqual(after.assignments.map(m=>m.matchId).sort(),['f','g']);
 verifyCourtIntegrity(after.matches,4);
});
test('timed, live legacy wave and knockouts stay outside the rolling adapter',()=>{
 assert.throws(()=>buildSocialRollingQueue({settings:{format:'timed'}}),/unstarted points/);
 assert.throws(()=>buildSocialRollingQueue({settings:{format:'first_11_by1'},current:{}}),/unstarted points/);
 assert.throws(()=>buildSocialRollingQueue({settings:{format:'first_11_by1'},pendingKnockout:{}}),/unstarted points/);
});

import {DEFAULT_SOCIAL,makeSocialSetup} from '../../src/lib/socialTournivalExperience.mjs';
import {startSocialRollingQualification,scoreSocialRollingQualification} from '../../src/lib/socialRollingQualificationState.mjs';
test('rolling state bridge validates scoring and drains to the standard knockout once',()=>{
 const setup=makeSocialSetup({...DEFAULT_SOCIAL,names:Array.from({length:16},(_,i)=>'Player '+(i+1)).join('\n'),courts:4,games:4,knockoutPairs:8,format:'first_11_by1'},'bridge-test');
 let state=startSocialRollingQualification(setup,1),calls=0;
 const actualById=new Map(), plannedById=new Map(setup.waves.flatMap(w=>w.courts).map(m=>[m.id,m.court]));
 const input=m=>({matchId:m.id,court:m.court,revision:m.revision});
 const first=state.rollingQualification.matches.find(m=>m.status==='playing');
 assert.throws(()=>scoreSocialRollingQualification(state,input(first),{a:10,b:9},2));
 while(state.rollingQualification){
  const match=state.rollingQualification.matches.find(m=>m.status==='playing');
  assert.ok(match,'a nonempty queue always has an eligible match');
  actualById.set(match.id,match.court);
  state=scoreSocialRollingQualification(state,input(match),{a:11,b:8},++calls+2);
  assert.ok(calls<=16,'exactly sixteen qualification matches are planned');
 }
 assert.equal(calls,16);
 assert.equal(state.index,4);
 assert.equal(Object.keys(state.results).length,4);
 assert.ok(state.pendingKnockout);
 assert.ok([...actualById].some(([id,court])=>plannedById.get(id)!==court),'regression must exercise a reassigned court');
 assert.deepEqual(state.rounds,setup.rounds,'standings continue to refer to planned courts');
 for(const wave of socialPlayerProjection(state,'rehearsal').waves)for(const match of wave.courts){
  assert.equal(match.court,actualById.get(match.id));
  assert.equal(state.results[Number(wave.title.split(' ').at(-1))][plannedById.get(match.id)].scoreA,match.result.scoreA);
 }

 assert.throws(()=>scoreSocialRollingQualification(state,input(first),{a:11,b:8},30));
});

import {setSocialRollingClosing,finishSocialRollingEarly,correctSocialRollingResult} from '../../src/lib/socialRollingQualificationState.mjs';
import {socialTable} from '../../src/lib/socialTournivalExperience.mjs';
test('rolling early close and score correction preserve saved point results and exclude benched players',()=>{
 const setup=makeSocialSetup({...DEFAULT_SOCIAL,names:Array.from({length:10},(_,i)=>'Player '+(i+1)).join('\n'),courts:2,games:4,knockoutPairs:4,format:'first_11_by1'},'early-test');
 let state=startSocialRollingQualification(setup,1);
 state=setSocialRollingClosing(state,true,2);
 assert.throws(()=>finishSocialRollingEarly(state,true),/save all courts/);
 state=setSocialRollingClosing(state,false,3);
 assert.equal(state.rollingQualification.closing,false);
 state=setSocialRollingClosing(state,true,4);
 const active=state.rollingQualification.matches.filter(m=>m.status==='playing');
 for(const m of active){
  state=scoreSocialRollingQualification(state,{matchId:m.id,court:m.court,revision:m.revision},{a:11,b:6},5);
 }
 assert.equal(state.rollingQualification.matches.filter(m=>m.status==='playing').length,0);
 assert.equal(socialTable(state).filter(p=>p.played>0).length,8);
 const first=state.rollingQualification.matches.find(m=>m.status==='completed');
 assert.throws(()=>correctSocialRollingResult(state,{matchId:first.id,matchRevision:0,score:{a:8,b:11}}));
 state=correctSocialRollingResult(state,{matchId:first.id,matchRevision:first.revision,score:{a:8,b:11}});
 assert.throws(()=>finishSocialRollingEarly(state,false),/before ending/);
 const early=finishSocialRollingEarly(state,true);
 assert.equal(early.earlyQualification,true);
 assert.equal(early.pendingKnockout.qualifiers.length,8);
 assert.equal(socialTable(early).filter(p=>p.played===0).length,2);
 assert.equal(early.waves[0].courts.find(m=>m.id===first.id).result.scoreB,11);
 assert.throws(()=>correctSocialRollingResult(early,{matchId:first.id,matchRevision:first.revision+1,score:{a:11,b:5}}));
});
