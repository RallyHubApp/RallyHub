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
  if(i===5){
   const draft=snap.state.pendingKnockout.draft;
   const player=(p,key)=>p[key].id;
   const players=draft.map(m=>[player(m.pair1,'player1'),player(m.pair1,'player2'),player(m.pair2,'player1'),player(m.pair2,'player2')]);
   assert.equal((await ask(owner,{action:'player_preview',event:id})).body.board.waves.length,5);
   assert.equal((await post('publish_knockout',{players})).status,200);
  }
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

test('early close uses saved scores and exact per-game rates, keeps unplayed people unranked, and review is private',async()=>{
 const {makeSocialSetup,earlySocialQualification,publishSocialKnockout,startSocialWave,finishSocialWave,socialTable}=await import('../src/lib/socialTournivalExperience.mjs');
 let state=makeSocialSetup({...DEFAULT_SOCIAL,seedMode:'blend'});
 for(let idx=0;idx<2;idx++){
  state=startSocialWave(state,10,0);
  assert.throws(()=>earlySocialQualification(state,true),/active wave/);
  state=finishSocialWave(state,Object.fromEntries(state.current.matches.map((m,i)=>[m.id,{a:11,b:6+i}])));
 }
 assert.throws(()=>earlySocialQualification(state,false));
 const pending=earlySocialQualification(state,true);
 assert.equal(pending.waves.length,2);
 assert.equal(pending.bracket.length,0);
 assert.equal(pending.pendingKnockout.qualifiers.length,8);
 assert.deepEqual(pending.results,state.results);
 const table=socialTable(pending);
 for(let i=1;i<table.length;i++)if(table[i].played){
  assert.ok(table[i-1].wins*table[i].played>=table[i].wins*table[i-1].played);
 }
 const players=pending.pendingKnockout.draft.map(m=>[m.pair1.player1.id,m.pair1.player2.id,m.pair2.player1.id,m.pair2.player2.id]);
 assert.throws(()=>publishSocialKnockout(pending,players.map(m=>m.map(()=>players[0][0]))));
 const published=publishSocialKnockout(pending,players);
 assert.equal(published.waves[2].title,'Semi-finals');
});

test('fair wave options match the engine across all supported field and court counts',async()=>{
 const {makeSocialSetup,socialQualificationOptions}=await import('../src/lib/socialTournivalExperience.mjs');
 for(let n=8;n<=16;n++)for(const courts of [2,3,4]){
  const names=Array.from({length:n},(_,i)=>'Sample '+(i+1)).join('\n');
  for(const plan of socialQualificationOptions(n,courts)){
   const state=makeSocialSetup({...DEFAULT_SOCIAL,names,courts,qualificationBasis:'waves',qualificationWaves:plan.waves});
   assert.equal(state.waves.length,plan.waves);
   assert.equal(state.settings.games,plan.games);
   for(const w of state.waves)assert.equal(w.courts.length*4+w.bench.length,n);
   for(const id of state.ids)assert.equal(state.waves.filter(w=>!w.bench.includes(id)).length,plan.games);
  }
 }
 assert.equal(socialQualificationOptions(10,2).some(p=>p.waves===4),false);
 assert.throws(()=>makeSocialSetup({...DEFAULT_SOCIAL,qualificationBasis:'waves',qualificationWaves:4}),/supported wave count/);
 const fixture=makeSocialTrialFixture(), ask=body=>fixture.handle({user:owner,body});
 const {body:{event,revision}}=await ask({action:'create_rehearsal'});
 const result=await ask({action:'setup',event,revision,settings:{...DEFAULT_SOCIAL,qualificationBasis:'waves',qualificationWaves:3,games:6}});
 assert.equal(result.status,200);
 assert.equal(result.body.state.settings.games,2);
 assert.deepEqual(result.body.state.waves.map(w=>w.courts.length),[2,2,1]);
 assert.deepEqual(result.body.state.waves.map(w=>w.bench.length),[2,2,6]);
});

test('only authorised timing edits save without recreating a named existing draw',async()=>{
 const {makeSocialSetup,forecastSocial,socialTimedMinutes}=await import('../src/lib/socialTournivalExperience.mjs');
 const f=makeSocialTrialFixture(), ask=(body,user=owner)=>f.handle({user,body});
 const {body:{event,revision}}=await ask({action:'create_rehearsal'});
 const initial=await ask({action:'setup',event,revision,settings:{...DEFAULT_SOCIAL,names:DEFAULT_SOCIAL.names.replace('Alex','Sample Named Player'),seedMode:'blend'}});
 const before=initial.body.state, rev=initial.body.revision;
 const timing={action:'update_timing',event,revision:rev,timing:{semiMinutes:8,finalMinutes:12}};
 assert.equal((await ask(timing,stranger)).status,404);
 assert.equal((await ask({...timing,revision:rev-1})).status,409);
 assert.equal((await ask({...timing,timing:{names:'No'}})).status,422);
 assert.equal((await ask({...timing,timing:{semiMinutes:200}})).status,422);
 const saved=await ask(timing), state=saved.body.state;
 assert.equal(saved.status,200);
 assert.deepEqual({...state,settings:before.settings},before);
 assert.equal(socialTimedMinutes(state.settings,'qualification'),10);
 assert.equal(socialTimedMinutes(state.settings,'quarter'),8);
 assert.equal(socialTimedMinutes(state.settings,'semi'),8);
 assert.equal(socialTimedMinutes(state.settings,'medals'),12);
 assert.deepEqual(forecastSocial(state).lengths,[10,10,10,10,10,8,12]);
 const points=makeSocialSetup({...DEFAULT_SOCIAL,format:'first_15_by2',pointWave:14,earlyWave:17,medalWave:24});
 assert.deepEqual(forecastSocial(points).lengths,[14,14,14,14,14,17,24]);
 const started=await ask({action:'start',event,revision:saved.body.revision,minutes:6});
 assert.equal(started.body.state.current.minutes,6);
 assert.equal((await ask({...timing,revision:started.body.revision})).status,422);
});

