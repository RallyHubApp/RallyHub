import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSocialTrialFixture,owner,allowed,stranger} from './fixtures/nativeSocialTrials.mjs';
import {DEFAULT_SOCIAL} from '../src/lib/socialTournivalExperience.mjs';
async function exercise(fixture){
 const ask=(user,body)=>fixture.handle({user,body});
 assert.equal((await ask(null,{action:'create_rehearsal'})).status,401);
 assert.equal((await ask(allowed,{action:'create_rehearsal'})).status,404);
 let response=await ask(owner,{action:'create_rehearsal'}),snap=response.body;
 assert.equal(response.status,201);const id=snap.event;
 assert.equal((await ask(stranger,{action:'load',event:id})).status,404);
 assert.equal((await ask({...stranger,role:'admin'},{action:'load',event:id})).status,404);
 assert.equal((await ask(allowed,{action:'player_preview',event:id})).status,404);
 assert.equal((await ask(owner,{action:'create_guest_event',event:id,revision:0,email:allowed.email})).status,409);
 const post=async(action,extras={})=>{
  const r=await ask(owner,{action,event:id,revision:snap.revision,...extras});
  if(r.status===200)snap=r.body;
  return r;
 };
 assert.equal((await post('setup',{settings:DEFAULT_SOCIAL})).status,200);
 assert.equal(snap.state.waves.length,5);
 assert.equal(snap.state.effectiveCourts,2);
 assert.ok(snap.state.waves.every(w=>w.courts.length===2));
 assert.deepEqual(snap.state.ids.map(id=>snap.state.waves.filter(w=>w.courts.some(m=>m.teamA.includes(id)||m.teamB.includes(id))).length),Array(10).fill(4));
 assert.equal((await post('issue_player')).status,409);
 assert.equal((await post('setup',{settings:{...DEFAULT_SOCIAL,minutes:8}})).status,200);
 let old;
 for(let i=0;i<7;i++){
  const w=snap.state.waves[snap.state.index];assert.ok(w);
  old=snap.revision;
  assert.equal((await post('start',{minutes:i===0?'8':'10'})).status,200);
  assert.equal((await ask(owner,{action:'start',event:id,revision:old,minutes:10})).status,409);
  assert.equal((await post('setup',{settings:DEFAULT_SOCIAL})).status,409);
  const scores=Object.fromEntries(w.courts.map(m=>[m.id,i===0?{a:8,b:8,serving:'B'}:{a:11,b:7}]));
  if(i===0)assert.equal((await post('finish',{scores:Object.fromEntries(w.courts.map(m=>[m.id,{a:8,b:8}]))})).status,422);
  assert.equal((await post('finish',{scores})).status,200);
 }
 const board=(await ask(owner,{action:'player_preview',event:id})).body.board;
 assert.equal(board.waves.length,7);
 assert.deepEqual(board.waves.map(w=>w.title).slice(5),['Semi-finals','Gold final and bronze playoff']);
 assert.deepEqual(board.medals.map(m=>m.medal),['Gold','Silver','Bronze']);
 assert.equal(board.waves[0].courts[0].result.scoreA,8);assert.equal(board.waves[0].courts[0].result.scoreB,8);
 assert.equal(board.waves[0].courts[0].result.winner,'B');
 assert.equal(JSON.stringify(board).includes('guest-'),false);
 assert.equal((await ask(allowed,{action:'player_preview',event:id})).status,404);
 const guest=await post('create_guest_event',{email:allowed.email});
 assert.equal(guest.status,201);assert.equal(guest.body.state,null);assert.equal(guest.body.defaults.names,undefined);
 assert.equal(guest.body.defaults.minutes,8);
 return {ask,id,guestId:guest.body.event};
}
test('Super Admin runs five waves, both medal games and podium, with a same-event private player preview',async()=>{
 const f=makeSocialTrialFixture();await exercise(f);
 assert.equal(f.rows.size,2);
});
test('clean guest only sees own event, can change their roster, and read-only link expires or revokes',async()=>{
 const f=makeSocialTrialFixture();const {ask,id,guestId}=await exercise(f);
 const no={action:'load',event:guestId,role:'admin'};
 assert.equal((await ask(stranger,no)).status,404);
 const host=await ask(allowed,no);
 assert.equal(host.status,200);assert.equal(host.body.manager,false);
 assert.equal((await ask(allowed,{action:'load',event:id})).status,404);
 assert.equal((await ask(allowed,{action:'setup',event:guestId,revision:0,settings:{...DEFAULT_SOCIAL,names:DEFAULT_SOCIAL.names.replace('Alex','Guest Alex')}})).status,200);
 const previous=f.findCount();
 assert.equal((await ask(null,{action:'player_public',token:'bogus'})).status,404);
 assert.equal(f.findCount(),previous);
 const issued=await ask(allowed,{action:'issue_player',event:guestId,revision:1});
 assert.equal(issued.status,200);assert.equal((await ask(null,{action:'load',event:guestId,token:issued.body.playerToken})).status,401);
 const view=await ask(null,{action:'player_public',token:issued.body.playerToken});
 assert.equal(view.status,200);assert.equal(view.body.board.players[0].name,'Guest Alex');
 assert.equal(view.body.board.medals.length,0);
 assert.equal((await ask(allowed,{action:'revoke_host',event:guestId,revision:2})).status,404);
 const revoke=await ask(owner,{action:'revoke_host',event:guestId,revision:2});
 assert.equal(revoke.status,200);
 assert.equal((await ask(null,{action:'player_public',token:issued.body.playerToken})).status,404);
 assert.equal((await ask(allowed,no)).status,404);
});
