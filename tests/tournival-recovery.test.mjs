import test from 'node:test';
import assert from 'node:assert/strict';
import {applyMatchCommand} from '../src/lib/tournivalMatchCommand.js';
import {callTournivalRecoveryMatch,qualificationQueue,scheduleTournivalCourts,verifyCourtIntegrity} from '../src/lib/tournivalScheduler.js';
import {knockoutRecoveryWindows,recoveryClock,tournivalRecoveryMinutes} from '../src/lib/tournivalRecovery.js';

const match=(id,teamA,teamB,props={})=>({id,teamA,teamB,revision:0,round:2,order:0,status:'waiting',court:null,actualMatchStartedAt:null,...props});
const initial=()=>({numCourts:2,actualStartedAt:1,matchFormat:'first_11_by1',rounds:[{},{}],matches:[
 match('first',['a','b'],['c','d'],{round:1,status:'playing',court:1,actualMatchStartedAt:1}),
 match('rest',['a','e'],['f','g']),
 match('free',['h','i'],['j','k'],{order:1}),
],results:{}});
const score={kind:'score',matchId:'first',matchRevision:0,operationId:'done-first',scoreA:11,scoreB:6};

test('confirmed score starts two-minute breaks, fills the court with other ready players and handles retries',()=>{
 const s=initial(),copy=structuredClone(s),next=applyMatchCommand(s,score);
 const m=next.matches[0],at=m.finishedAt;
 assert.equal(tournivalRecoveryMinutes(undefined),2);
 assert.deepEqual(next.restUntil,{a:at+120000,b:at+120000,c:at+120000,d:at+120000});
 assert.equal(next.matches.find(x=>x.id==='free').court,1);
 assert.equal(next.matches.find(x=>x.id==='rest').status,'waiting');
 const q1=qualificationQueue(next.matches,{restUntil:next.restUntil,at:at+119999})[0];
 assert.equal(q1.ready,false); assert.deepEqual(q1.restingIds,['a']);
 assert.equal(recoveryClock(q1.recoveryEndsAt,at+119999),'0:01');
 const q2=qualificationQueue(next.matches,{restUntil:next.restUntil,at:at+120000})[0];
 assert.equal(q2.ready,true);
 const assigned=scheduleTournivalCourts(next.matches,{courts:2,restUntil:next.restUntil,at:at+120000});
 assert.deepEqual(assigned.assignments,[{matchId:'rest',court:2}]);
 assert.equal(applyMatchCommand(next,score),next);
 assert.deepEqual(s,copy);
});
test('early call affects only the selected waiting match and cannot bypass availability, occupied courts or pause',()=>{
 const next=applyMatchCommand(initial(),score),at=next.matches[0].finishedAt+100;
 const snapshot=structuredClone(next);
 const early=callTournivalRecoveryMatch(next,'rest',at);
 assert.deepEqual(early.results,snapshot.results);
 assert.deepEqual(early.restUntil,snapshot.restUntil);
 assert.equal(early.matches.find(m=>m.id==='rest').calledAt,at);
 assert.equal(early.matches.find(m=>m.id==='rest').actualMatchStartedAt,null);
 verifyCourtIntegrity(early.matches,2);
 assert.deepEqual(early.matches.filter(m=>m.id!=='rest'),snapshot.matches.filter(m=>m.id!=='rest'));
 assert.deepEqual(next,snapshot);
 assert.throws(()=>callTournivalRecoveryMatch({...next,unavailablePlayerIds:['e']},'rest',at),/unavailable/);
 assert.throws(()=>callTournivalRecoveryMatch({...next,withdrawnPlayerIds:['e']},'rest',at),/unavailable/);
 assert.throws(()=>callTournivalRecoveryMatch({...next,matches:[...next.matches,match('busy',['e','x'],['y','z'],{status:'playing',court:2})]},'rest',at),/on court/);
 assert.throws(()=>callTournivalRecoveryMatch({...next,numCourts:1},'rest',at),/No court is free/);
 assert.throws(()=>callTournivalRecoveryMatch({...next,paused:true},'rest',at),/Resume/);
 assert.throws(()=>callTournivalRecoveryMatch({...next,actualStartedAt:null},'rest',at),/Resume/);
});
test('explicit Off is honoured and different targets affect only newly finished matches',()=>{
 const off=applyMatchCommand({...initial(),restMinutes:0,restUntil:{a:Date.now()+999999}},score);
 assert.deepEqual(off.restUntil,{});
 assert.equal(off.matches.find(m=>m.id==='rest').status,'playing');
 const later=applyMatchCommand({...initial(),restMinutes:3,restUntil:{z:1234}},score);
 assert.equal(later.restUntil.z,1234);
 assert.equal(later.restUntil.a,later.matches[0].finishedAt+180000);
});
test('knockout cards use the later prior finish, not a new whole-event timer',()=>{
 const pair1={player1:{id:'a'},player2:{id:'b'}}, pair2={player1:{id:'c'},player2:{id:'d'}};
 const a={pair1,pair2,finishedAt:'2026-12-10T20:01:00Z',result:{winner:'A'}};
 const b={pair1:{player1:{id:'b'},player2:{id:'c'}},pair2:{player1:{id:'e'},player2:{id:'f'}},finishedAt:Date.parse('2026-12-10T20:01:45Z'),result:{winner:'B'}};
 const qualification={a:Date.parse('2026-12-10T20:04:30Z'),x:123};
 const w=knockoutRecoveryWindows({restUntil:qualification},[a,b,{...b,result:null,finishedAt:Date.now()}]);
 assert.equal(w.a,qualification.a);
 assert.equal(w.b,Date.parse('2026-12-10T20:03:45Z')); assert.equal(w.x,123);
 assert.deepEqual(knockoutRecoveryWindows({restMinutes:0,restUntil:qualification},[a,b]),{});
});

