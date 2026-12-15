import test from 'node:test';
import assert from 'node:assert/strict';
import {assignSocialRollingCourts,acceptSocialRollingResult,buildSocialRollingQueue} from '../../src/lib/socialRollingQualification.mjs';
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
