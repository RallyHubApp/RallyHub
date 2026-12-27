import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSocialTrialFixture,owner,allowed,stranger} from './fixtures/nativeSocialTrials.mjs';
import {currentSocialHostIds} from '../src/lib/socialTournivalTrialService.mjs';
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

test('Social roster order cannot enable blend; saved manual seeds are scoped, independent and used',async()=>{
 const {effectiveSocialSeedMode,socialSeedsConfirmed,socialTable}=await import('../src/lib/socialTournivalExperience.mjs');
 const {proposeSeedStandingBlendPairs}=await import('../src/lib/tournivalKnockoutCourtEditor.js');
 const f=makeSocialTrialFixture(), ask=(body,user=owner)=>f.handle({user,body});
 let {body:snap}=await ask({action:'create_rehearsal'});const event=snap.event;
 const call=async(action,extras={},user=owner)=>{const r=await ask({action,event,revision:snap.revision,...extras},user);if(r.status===200)snap=r.body;return r;};
 assert.equal((await call('setup',{settings:{...DEFAULT_SOCIAL,seedMode:'blend',originalSeedOrder:['fake']}})).status,200);
 const before=snap.state;assert.equal(effectiveSocialSeedMode(before),'standings');
 assert.equal((await call('set_seed_mode',{mode:'blend'})).status,422);
 const order=[...before.ids].reverse();
 assert.equal((await call('confirm_seed_order',{order,reviewed:order.slice(1),confirmed:true})).status,422);
 assert.equal((await call('confirm_seed_order',{order:order.map(()=>order[0]),reviewed:order,confirmed:true})).status,422);
 assert.equal((await call('confirm_seed_order',{order,reviewed:order,confirmed:true},stranger)).status,404);
 assert.equal((await call('confirm_seed_order',{order,reviewed:order,confirmed:true},null)).status,401);
 const old=snap.revision;
 assert.equal((await call('confirm_seed_order',{order,reviewed:order,confirmed:true})).status,200);
 assert.equal((await ask({action:'set_seed_mode',event,revision:old,mode:'blend'})).status,409);
 assert.equal((await call('set_seed_mode',{mode:'blend'})).status,200);
 assert.equal(socialSeedsConfirmed(snap.state),true);
 assert.deepEqual((await call('load')).body.state.originalSeedOrder,order);
 assert.deepEqual(snap.state.waves,before.waves);
 assert.deepEqual(snap.state.ids,before.ids);
 assert.deepEqual(snap.state.results,before.results);
 assert.deepEqual(snap.state.guests,before.guests);
 const player=(await ask({action:'player_preview',event})).body.board;
 assert.equal(JSON.stringify(player).includes('originalSeedOrder'),false);
 for(let i=0;i<5;i++){
  const w=snap.state.waves[i];
  assert.equal((await call('start',{minutes:10})).status,200);
  assert.equal((await call('confirm_seed_order',{order,reviewed:order,confirmed:true})).status,422);
  assert.equal((await call('finish',{scores:Object.fromEntries(w.courts.map(m=>[m.id,{a:11,b:6}]))})).status,200);
 }
 assert.equal(snap.state.pendingKnockout.seedMode,'blend');
 const actual=snap.state.pendingKnockout.draft.flatMap(m=>[m.pair1,m.pair2]).map(p=>[p.player1.id,p.player2.id].sort().join('|')).sort();
 const expected=proposeSeedStandingBlendPairs(socialTable(snap.state).slice(0,8),order).map(p=>[p.player1.id,p.player2.id].sort().join('|')).sort();
 assert.deepEqual(actual,expected);
});

test('legacy implicit blend is never silently used and a confirmed roster change invalidates seeds',async()=>{
 const {makeSocialSetup,confirmSocialSeeds,changeSocialSeedMode,socialSeedsConfirmed,startSocialWave,finishSocialWave,
  needsSocialKnockoutRebuild,rebuildSocialKnockoutFromStandings,publishSocialKnockout}=await import('../src/lib/socialTournivalExperience.mjs');
 const start=makeSocialSetup(DEFAULT_SOCIAL), order=start.ids;
 const confirmed=confirmSocialSeeds(start,order,order,true);
 assert.equal(socialSeedsConfirmed({...confirmed,guests:{...confirmed.guests,[order[0]]:'New player'}}),false);
 assert.equal(socialSeedsConfirmed(makeSocialSetup({...DEFAULT_SOCIAL,names:DEFAULT_SOCIAL.names.replace('Alex','New player')})),false);
 assert.equal(changeSocialSeedMode(confirmed,'blend').settings.seedMode,'blend');
 let legacy={...start,settings:{...start.settings,seedMode:'blend'}};
 for(let i=0;i<5;i++){
  legacy=startSocialWave(legacy,10,0);
  legacy=finishSocialWave(legacy,Object.fromEntries(legacy.current.matches.map(m=>[m.id,{a:11,b:6}])));
 }
 assert.equal(legacy.pendingKnockout.seedMode,'standings');
 delete legacy.pendingKnockout.seedMode;
 assert.equal(needsSocialKnockoutRebuild(legacy),true);
 assert.throws(()=>publishSocialKnockout(legacy,[]),/Rebuild/);
 const rebuilt=rebuildSocialKnockoutFromStandings(legacy,true);
 assert.deepEqual(rebuilt.results,legacy.results);
 assert.deepEqual(rebuilt.waves,legacy.waves);
 assert.equal(rebuilt.pendingKnockout.seedMode,'standings');
});

async function completedForHandoff(f){
 const ask=(user,body)=>f.handle({user,body});
 const snap=(await ask(owner,{action:'create_rehearsal'})).body;
 const event=snap.event;
 const setup=await ask(owner,{action:'setup',event,revision:0,settings:DEFAULT_SOCIAL});
 const row=f.rows.get(event);
 f.rows.set(event,{...row,state_json:JSON.stringify({...setup.body.state,done:true})});
 return {ask,event};
}

test('one committed guest per completed rehearsal, same account retries recover and different account is rejected',async()=>{
 const f=makeSocialTrialFixture(),{ask,event}=await completedForHandoff(f);
 const request={action:'create_guest_event',event,revision:1,email:allowed.email};
 const race=await Promise.all([ask(owner,request),ask(owner,request)]);
 assert.equal(race.filter(x=>x.status===201).length,1);
 assert.ok(race.every(x=>[200,201,202].includes(x.status)));
 assert.equal(f.rows.size,2);
 const recovery=await ask(owner,request);assert.equal(recovery.status,200);
 assert.equal(recovery.body.event,race.find(x=>x.status===201).body.event);
 assert.equal((await ask(owner,{...request,email:stranger.email})).status,409);
 assert.equal((await ask(allowed,request)).status,404);
 assert.equal((await ask(owner,{action:'load',event})).body.guestHandoff.event,recovery.body.event);
 const guest=recovery.body.event;
 await ask(allowed,{action:'setup',event:guest,revision:0,settings:DEFAULT_SOCIAL});
 const issued=await ask(allowed,{action:'issue_player',event:guest,revision:1});
 assert.equal(issued.status,200); const old=issued.body.playerToken;
 const refreshed=await ask(allowed,{action:'load',event:guest});
 assert.equal(refreshed.body.playerLinkActive,true);
 assert.equal(refreshed.body.playerToken,undefined);
 assert.equal((await ask(allowed,{action:'issue_player',event:guest,revision:2})).status,409);
 assert.equal((await ask(null,{action:'player_public',token:old})).status,200);
 const newLink=await ask(allowed,{action:'issue_player',event:guest,revision:2,confirmedReplace:true});
 assert.equal(newLink.status,200);
 assert.equal((await ask(null,{action:'player_public',token:old})).status,404);
 assert.equal((await ask(null,{action:'player_public',token:newLink.body.playerToken})).status,200);
});

test('ambiguous guest creation fails closed without a second insert',async()=>{
 const f=makeSocialTrialFixture({dropGuestInsert:true}),{ask,event}=await completedForHandoff(f);
 const request={action:'create_guest_event',event,revision:1,email:allowed.email};
 assert.equal((await ask(owner,request)).status,202);
 assert.equal((await ask(owner,request)).status,202);
 assert.equal((await ask(owner,{action:'load',event})).body.guestHandoff.status,'pending');
 assert.equal(f.rows.size,1);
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


test('Social Compass shares all four main Tournival court paths and publishes only confirmed placements',async()=>{
 const names=Array.from({length:16},(_,i)=>'Player '+(i+1)).join('\n');
 const settings={...DEFAULT_SOCIAL,names,courts:4,knockoutPairs:8,playoffFormat:'compass',games:2};
 const f=makeSocialTrialFixture(), ask=(body,user=owner)=>f.handle({user,body});
 assert.equal((await ask({action:'host_approval',email:allowed.email,decision:'approved'})).status,200);
 const newEvent=await ask({action:'new_tournament',title:'Compass gates'},allowed);
 assert.equal(newEvent.status,201);
 let snap=newEvent.body;const event=snap.event;
 const call=async(action,extras={})=>{const r=await ask({action,event,revision:snap.revision,...extras},allowed);if(r.status===200)snap=r.body;return r;};
 assert.equal((await call('setup',{settings:{...settings,courts:3}})).status,422);
 assert.equal((await call('setup',{settings:{...settings,knockoutPairs:4}})).status,422);
 assert.equal((await call('setup',{settings:{...settings,names:names.split('\n').slice(0,12).join('\n')}})).status,422);
 assert.equal((await call('setup',{settings})).status,200);
 assert.equal(snap.state.settings.playoffFormat,'compass');
 const token=(await call('issue_player')).body.playerToken;
 const board=async()=>{const r=await ask({action:'player_public',token},null);assert.equal(r.status,200);return r.body.board;};
 assert.deepEqual((await board()).plannedKnockouts,['Compass quarter-finals','Cup and Plate semi-finals','Compass placement finals']);
 const play=async()=>{
  assert.equal((await call('start',{minutes:10})).status,200);
  const c=snap.state.current;
  assert.equal(c.matches.length,4);
  f.advance(10*60*1000);
  for(const [i,m] of c.matches.entries()){
   assert.equal((await call('save_court',{waveIndex:snap.state.index,startedAt:c.startedAt,matchId:m.id,score:{a:11,b:6+i}})).status,200);
   if(i===2)assert.equal((await call('advance_scored_wave',{waveIndex:snap.state.index,startedAt:c.startedAt})).status,422);
  }
  assert.equal((await call('advance_scored_wave',{waveIndex:snap.state.index,startedAt:c.startedAt})).status,200);
 };
 await play();await play();
 assert.equal((await board()).waves.length,2);
 const pairs=snap.state.pendingKnockout.draft.map(m=>[m.pair1.player1.id,m.pair1.player2.id,m.pair2.player1.id,m.pair2.player2.id]);
 assert.equal((await call('publish_knockout',{players:pairs})).status,200);
 await play();
 let waves=(await board()).waves;
 assert.deepEqual(waves.at(-1).courts.map(m=>m.compassPath),['cup','cup','plate','plate']);
 assert.deepEqual(waves.at(-1).courts[2].players,waves.at(-2).courts[0].players.slice(2).concat(waves.at(-2).courts[1].players.slice(2)));
 await play();
 waves=(await board()).waves;
 assert.deepEqual(waves.at(-1).courts.map(m=>m.stage),['Final','3rd','5th','7th']);
 assert.equal((await board()).medals.length,0);
 await play();
 assert.equal(snap.state.done,true);
 const full=await board();
 assert.deepEqual(full.medals.map(m=>m.medal),['Gold','Silver','Bronze']);
 for(const wave of full.waves){
  assert.equal(wave.courts.length,4);
  assert.equal(new Set(wave.courts.flatMap(m=>m.players)).size,16);
  assert.deepEqual(wave.bench,[]);
 }
 const clone=await ask({action:'new_tournament',title:'Another Compass',fromEvent:event,copyPlayers:true},allowed);
 assert.equal(clone.status,201);
 assert.equal(clone.body.defaults.playoffFormat,'compass');
 assert.equal(clone.body.state,null);
});

test('setup and seed order stay private and separate until creating or replacing the draw',async()=>{
 const f=makeSocialTrialFixture(),ask=(user,body)=>f.handle({user,body});
 let snap=(await ask(owner,{action:'create_rehearsal'})).body;
 const event=snap.event;
 const post=async(action,extras={})=>{
  const r=await ask(owner,{event,action,revision:snap.revision,...extras});
  if(r.status===200)snap=r.body;
  return r;
 };
 assert.equal((await post('save_event_setup',{settings:DEFAULT_SOCIAL})).status,200);
 assert.equal(snap.state,null);
 assert.equal((await ask(owner,{action:'player_preview',event})).body.board.waves.length,0);
 assert.equal((await ask(allowed,{action:'load',event})).status,404);
 assert.equal((await post('create_saved_draw')).status,422);
 assert.equal((await post('start')).status,422);
 const order=DEFAULT_SOCIAL.names.split('\n').map((_,i)=>event+':guest-'+(i+1)).reverse();
 assert.equal((await post('confirm_seed_order',{order,reviewed:order,confirmed:true})).status,200);
 assert.equal((await post('set_seed_mode',{mode:'blend'})).status,200);
 assert.equal((await ask(owner,{action:'load',event})).body.setupDraft.mode,'blend');
 assert.equal((await post('create_saved_draw')).status,200);
 assert.deepEqual(snap.state.originalSeedOrder,order);
 assert.equal(snap.state.settings.seedMode,'blend');
 assert.equal(snap.setupDraft,null);
 const old=snap.state;
 const settings={...DEFAULT_SOCIAL,names:DEFAULT_SOCIAL.names.replace('Alex','Replacement')};
 assert.equal((await post('save_event_setup',{settings})).status,200);
 assert.deepEqual(snap.state,old);
 assert.equal(snap.setupDraft.order,null);
 assert.equal((await post('create_saved_draw',{withoutSeeds:true})).status,422);
 assert.equal((await post('create_saved_draw',{withoutSeeds:true,replaceConfirmed:true})).status,200);
 assert.equal(snap.state.settings.seedMode,'standings');
 assert.ok(Object.values(snap.state.guests).includes('Replacement'));
 assert.equal(snap.state.originalSeedOrder,undefined);
});

test('Social approval register and revoke are admin-only and retain only current grants',async()=>{
 const f=makeSocialTrialFixture(),ask=(user,body)=>f.handle({user,body});
 const list={action:'list_host_approvals'};
 assert.equal((await ask(null,list)).status,401);
 assert.equal((await ask(allowed,list)).status,404);
 assert.deepEqual((await ask(owner,list)).body.hosts,[]);
 assert.equal((await ask(owner,{action:'host_approval',email:allowed.email,decision:'approved'})).status,200);
 assert.deepEqual((await ask(owner,list)).body.hosts,[{id:allowed.id,name:allowed.email,email:allowed.email}]);
 const event=(await ask(allowed,{action:'new_tournament',title:'Private test'})).body.event;
 assert.equal((await ask(owner,{action:'host_approval',email:allowed.email,decision:'revoked'})).status,200);
 assert.deepEqual((await ask(owner,list)).body.hosts,[]);
 assert.equal((await ask(allowed,{action:'load',event})).status,404);
 assert.deepEqual(currentSocialHostIds([
  {account_id:'a',decision:'approved',created_date:'2026-12-10'},
  {account_id:'b',decision:'approved',created_date:'2026-12-11'},
  {account_id:'a',decision:'revoked',created_date:'2026-12-11'},
  {account_id:'a',decision:'approved',created_date:'2026-12-12'},
  {account_id:'b',decision:'revoked',created_date:'2026-12-11'},
 ]),['a']);
});

test('history allows only an approved owner to discard unused drafts or delete non-active events with explicit confirmation and current revision',async()=>{
 const f=makeSocialTrialFixture(),ask=(user,body)=>f.handle({user,body});
 await ask(owner,{action:'host_approval',email:allowed.email,decision:'approved'});
 await ask(owner,{action:'host_approval',email:stranger.email,decision:'approved'});
 const make=async title=>(await ask(allowed,{action:'new_tournament',title})).body;
 const draft=await make('Old setup'),ready=await make('Saved draw'),other=(await ask(stranger,{action:'new_tournament',title:'Other host'})).body;
 const map=async()=>Object.fromEntries((await ask(allowed,{action:'my_tournaments'})).body.events.map(e=>[e.event,e]));
 assert.equal((await map())[draft.event].stage,'draft');
 const remove=(event,revision=0,action='discard_tournament',user=allowed,confirmed=true)=>ask(user,{action,event,revision,confirmed});
 assert.equal((await remove(draft.event,0,'discard_tournament',allowed,false)).status,422);
 assert.equal((await remove(draft.event,1)).status,409);
 assert.equal((await remove(other.event)).status,404);
 assert.equal((await remove(draft.event,0,'delete_tournament',stranger)).status,404);
 assert.equal((await remove(draft.event,0,'delete_tournament',owner)).status,404);
 assert.equal((await remove(draft.event,0,'discard_tournament',null)).status,401);
 let s=(await ask(allowed,{action:'save_event_setup',event:draft.event,revision:0,settings:DEFAULT_SOCIAL})).body;
 assert.equal((await map())[draft.event].canDiscard,true);
 assert.equal((await remove(draft.event,s.revision)).status,200);
 assert.equal((await ask(allowed,{action:'load',event:draft.event})).status,404);
 assert.equal((await map())[draft.event],undefined);
 s=(await ask(allowed,{action:'setup',event:ready.event,revision:0,settings:{...DEFAULT_SOCIAL,format:'timed'}})).body;
 assert.equal((await map())[ready.event].stage,'ready');
 const issued=await ask(allowed,{action:'issue_player',event:ready.event,revision:s.revision});s=issued.body;
 assert.equal((await map())[ready.event].canDiscard,false);
 assert.equal((await remove(ready.event,s.revision)).status,409);
 assert.equal((await ask(null,{action:'player_public',token:issued.body.playerToken})).status,200);
 const post=async(action,extras={})=>{const r=await ask(allowed,{action,event:ready.event,revision:s.revision,...extras});assert.equal(r.status,200);s=r.body;};
 await post('start',{minutes:10});
 assert.equal((await map())[ready.event].canDelete,false);
 assert.equal((await remove(ready.event,s.revision,'delete_tournament')).status,409);
 f.advance(11*60000);
 await post('finish',{scores:Object.fromEntries(s.state.waves[s.state.index].courts.map(m=>[m.id,{a:11,b:6}]))});
 assert.equal((await map())[ready.event].stage,'in_progress');
 assert.equal((await map())[ready.event].canDelete,true);
 assert.equal((await remove(ready.event,s.revision-1,'delete_tournament')).status,409);
 assert.equal((await remove(ready.event,s.revision,'discard_tournament')).status,409);
 for(let i=1;i<7;i++){
  if(s.state.pendingKnockout){const players=s.state.pendingKnockout.draft.map(m=>[m.pair1.player1.id,m.pair1.player2.id,m.pair2.player1.id,m.pair2.player2.id]);await post('publish_knockout',{players});}
  const w=s.state.waves[s.state.index];await post('start',{minutes:10});f.advance(11*60000);await post('finish',{scores:Object.fromEntries(w.courts.map(m=>[m.id,{a:11,b:6}]))});
 }
 assert.equal((await map())[ready.event].stage,'completed');
 const before=f.rows.get(ready.event).state_json;
 assert.equal((await remove(ready.event,s.revision,'delete_tournament')).status,200);
 assert.equal(f.rows.get(ready.event).state_json,before);
 assert.equal(f.rows.get(ready.event).revoked,true);
 assert.equal(f.rows.get(ready.event).player_hash,'');
 assert.equal(f.rows.get(ready.event).court_grants_json,'[]');
 assert.equal((await ask(null,{action:'player_public',token:issued.body.playerToken})).status,404);
 assert.equal((await ask(allowed,{action:'load',event:ready.event})).status,404);
 assert.equal((await map())[ready.event],undefined);
 assert.ok(f.rows.get(other.event)&&!f.rows.get(other.event).revoked);
 const remaining=await make('Retained draft');
 await ask(owner,{action:'host_approval',email:allowed.email,decision:'revoked'});
 assert.equal((await remove(remaining.event)).status,404);
});
