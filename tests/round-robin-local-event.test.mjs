import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRoundRobinCompetition} from '../src/lib/roundRobinCompetition.js';
import {createLocalRoundRobinStore,listenOnLoopback} from './fixtures/roundRobinEventLab.mjs';

const event='lab-test-a', other='lab-test-b', tenant='lab-club-a', foreign='lab-club-b';
const accounts=new Map([
 ['host-a',{id:'lab-person-a',tenantId:tenant,eventRoles:{[event]:'host'}}],
 ['viewer-a',{id:'lab-person-b',tenantId:tenant,eventRoles:{[event]:'viewer'}}],
 ['host-other',{id:'lab-person-c',tenantId:tenant,eventRoles:{[other]:'host'}}],
 ['wrong-tenant',{id:'lab-person-d',tenantId:foreign,eventRoles:{[event]:'host'}}],
]);
const people=['One','Two','Three','Four'].map((name,i)=>({id:'lab-demo-'+i,full_name:'Sample '+name}));
const competition=id=>createRoundRobinCompetition({sandbox:true,players:people,courtCount:1,tournament:{
 id,format:'Round Robin',partnership_type:'Fixed Partners',player_ids:people.map(p=>p.id),partner_pairs:[
  {player1_id:people[0].id,player2_id:people[1].id,pair_name:'Sample Team One'},
  {player1_id:people[2].id,player2_id:people[3].id,pair_name:'Sample Team Two'},
 ],
}});
async function request(base,token,path,send){
 const res=await fetch(base+'/fixture/'+path,{method:send?'POST':'GET',headers:{
  ...(token?{authorization:'Bearer '+token}:{}),...(send?{'content-type':'application/json'}:{}),
 },...(send?{body:JSON.stringify(send)}:{})});
 return {status:res.status,...await res.json()};
}

test('loopback host score survives restart; different event and viewer cannot change it; DUPR stays off',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'rh-round-robin-local-'));let server;
 const init=()=>createLocalRoundRobinStore({directory,accounts,clock:()=>new Date('2026-12-11T19:00:00Z').toISOString()});
 try{
  const store=init(), state=competition(event);
  await store.seed({eventId:event,tenantId:tenant,state});await store.seed({eventId:other,tenantId:tenant,state:competition(other)});
  await assert.rejects(store.seed({eventId:'lab-unsafe',tenantId:tenant,state:{...competition('lab-unsafe'),sandbox:false}}),/isolated/);
  server=await listenOnLoopback(store);
  const api=(...args)=>request(server.base,...args), cmd=(op,kind,rev,more={})=>({operationId:op,kind,expectedRevision:rev,matchId:state.matches[0].id,...more});
  assert.equal((await api('',event)).status,401);
  assert.equal((await api('host-a',other)).status,404);
  assert.equal((await api('wrong-tenant',event)).status,404);
  const allocate=cmd('allocate-a','allocate',0,{court:1});
  assert.equal((await api('viewer-a',event+'/command',allocate)).status,403);
  const race=await Promise.all([api('host-a',event+'/command',allocate),api('host-a',event+'/command',cmd('allocate-b','allocate',0,{court:1}))]);
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  assert.equal((await api('host-a',event+'/command',cmd('start-a','start',1))).status,200);
  assert.equal((await api('host-a',event+'/command',cmd('bad-score','score',2,{a:11,b:11}))).status,422);
  const score=cmd('score-a','score',2,{a:11,b:7});
  assert.equal((await api('host-a',event+'/command',score)).status,200);
  assert.equal((await api('host-a',event+'/command',score)).replayed,true);
  assert.equal((await api('host-a',event+'/command',{...score,b:9})).status,409);
  assert.equal((await api('host-a',event+'/command',cmd('complete-a','finalise',3))).status,200);
  assert.equal((await api('viewer-a',event+'/review')).status,403);
  assert.deepEqual(await api('host-a',event+'/review'),{status:200,mode:'review_only',gate:'unrated_environment',providerCalled:false,total:0});
  await server.close();server=await listenOnLoopback(init());
  const view=await api('viewer-a',event);
  assert.equal(view.access,'viewer');assert.equal(view.state.revision,4);
  assert.equal(view.state.status,'Completed');assert.deepEqual(view.state.matches[0].scores,[{team1:11,team2:7}]);
  assert.equal(view.state.matches[0].team1_player_ids,undefined);
  assert.equal(view.state.entries,undefined);
  assert.equal(view.state.duprEnabled,undefined);
  assert.equal((await api('host-other',other)).state.revision,0);
  assert.equal((await api('host-other',event+'/command',score)).status,404);
 }finally{if(server)await server.close();await rm(directory,{force:true,recursive:true});}
});
