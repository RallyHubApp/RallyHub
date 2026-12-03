import assert from 'node:assert/strict';
import {knockoutOperation} from '../base44/functions/tournivalHostAccess/knockoutOperation.ts';
import {playerSport} from '../base44/functions/tournivalPlayerPortal/playerSport.ts';
import {performance} from 'node:perf_hooks';
const pair=(n)=>({player1:{id:'p'+n,name:'Player '+n},player2:{id:'p'+(n+1),name:'Player '+(n+1)}});
for(const users of [24,30,40,50,75,100,125,150,175,200]){
 let state={revision:0,status:'Group Complete',numCourts:4,matchFormat:'first_11_by1',knockoutState:{currentStage:'Final',bracket:[{id:'f',stage:'Final',court:1,actualMatchStartedAt:1,pair1:pair(0),pair2:pair(2)},{id:'b',stage:'3rd',court:2,actualMatchStartedAt:1,pair1:pair(4),pair2:pair(6)}]}};
 let conflicts=0,reads=0,commits=0;const timings=[];
 async function write(id,actor,kind,side){
 for(let attempt=0;attempt<100;attempt++){
 const old=state,m=old.knockoutState.bracket.find(x=>x.id===id);
 const next=knockoutOperation(old,{matchId:id,kind,side,matchRevision:m.refereeScore?.revision||0},actor);
 await new Promise(r=>setImmediate(r));
 if(state.revision!==old.revision){conflicts++;continue;}
 state={...next,revision:old.revision+1};commits++;return;
 }throw Error('Retry limit');
 }
 await Promise.all([write('f','A','claim'),write('b','B','claim')]);
 const score=async(id,actor,side)=>{for(let i=0;i<11;i++)await write(id,actor,'point',side);await write(id,actor,'confirm');};
 await Promise.all([score('f','A','A'),score('b','B','B'),...Array.from({length:users},(_,i)=>(async()=>{for(let j=0;j<60;j++){const t=performance.now();const p=playerSport(state,'knockout','p'+(i%8));assert.equal(p.bracket.length,2);assert.ok(!JSON.stringify(p).includes('actor'));timings.push(performance.now()-t);reads++;await new Promise(r=>setImmediate(r));}})())]);
 assert.equal(state.knockoutState.bracket[0].result.scoreA,11);assert.equal(state.knockoutState.bracket[1].result.scoreB,11);assert.equal(commits,26);timings.sort((a,b)=>a-b);console.log(JSON.stringify({users,reads,commits,conflicts,p95ProjectionMs:timings[Math.floor(timings.length*.95)],result:'PASS'}));
}
