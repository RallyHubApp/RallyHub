import test from 'node:test';
import assert from 'node:assert/strict';
import {makeMonitor} from '../base44/functions/socialTournivalAdminMonitor/core.mjs';
import {makeSocialTrialFixture,owner,allowed,stranger} from './fixtures/nativeSocialTrials.mjs';
import {DEFAULT_SOCIAL} from '../src/lib/socialTournivalExperience.mjs';
const date=Date.parse('2026-12-11T16:55:00Z');
test('monitor is admin-only, projects the exact saved scores, never writes and never returns secrets',async()=>{
 const f=makeSocialTrialFixture(), call=(user,body)=>f.handle({user,body});
 await call(owner,{action:'host_approval',email:allowed.email,decision:'approved'});
 const event=(await call(allowed,{action:'new_tournament',title:'Synthetic Boxing Day'})).body.event;
 let s=(await call(allowed,{action:'setup',event,revision:0,settings:{...DEFAULT_SOCIAL,name:'Synthetic Boxing Day',format:'timed'}})).body;
 const privateEvent=(await call(owner,{action:'create_rehearsal',title:'Private'})).body.event;
 let reads=0;
 const monitor=makeMonitor({clock:()=>date,
  listRows:async(now,limit,skip)=>{reads++;assert.equal(limit,21);return [...f.rows.values()].slice(skip,skip+limit);},
  findRow:async(id)=>{reads++;return f.rows.get(id);},hostNames:async()=>new Map([[allowed.id,'Synthetic host']])});
 for(const user of [null,allowed,stranger])for(const body of [{action:'list'},{action:'detail',event},{action:'list',role:'admin'}])assert.ok([401,403].includes((await monitor({user,body})).status));
 assert.equal(reads,0);
 const admin=body=>monitor({user:owner,body});
 const before=JSON.stringify([...f.rows]);
 const list=await admin({action:'list'});
 assert.equal(list.status,200);assert.equal(list.body.events.length,1);assert.equal(list.body.events[0].status,'No round started');
 assert.equal(list.body.events[0].host,'Synthetic host');assert.equal(list.body.events[0].saved,0);
 assert.equal((await admin({action:'detail',event:privateEvent})).status,404);
 for(const action of ['save_court','revoke_host','reset_rehearsal','host_approval','finish','start','new_tournament'])assert.equal((await admin({action,event})).status,400);
 assert.equal((await admin({action:'list',page:-1})).status,400);
 assert.equal((await admin({action:'detail',event:'invalid'})).status,400);
 assert.equal(JSON.stringify([...f.rows]),before);
 s=(await call(allowed,{action:'start',event,revision:s.revision,minutes:10})).body;
 f.advance(11*60000);
 const c=s.state.current,w=s.state.waves[s.state.index];
 s=(await call(allowed,{action:'save_court',event,revision:s.revision,waveIndex:s.state.index,startedAt:c.startedAt,matchId:w.courts[0].id,score:{a:11,b:7}})).body;
 assert.ok(s.state);
 const marked=JSON.stringify([...f.rows]);
 const detail=(await admin({action:'detail',event})).body.event;
 assert.equal(detail.saved,1);assert.equal(detail.confirmed,0);assert.deepEqual(detail.waves[0].courts[0].score,{a:11,b:7});assert.equal(detail.waves[0].courts[0].status,'Saved');
 for(const forbidden of ['player_hash','state_json','court_grants_json','owner_user_id','guestHandoff','host_user_id','guest-'])assert.equal(JSON.stringify(detail).includes(forbidden),false);
 assert.equal(JSON.stringify([...f.rows]),marked);
 s=(await call(allowed,{action:'save_court',event,revision:s.revision,waveIndex:s.state.index,startedAt:c.startedAt,matchId:w.courts[1].id,score:{a:11,b:6}})).body;
 const all=await admin({action:'detail',event});assert.equal(all.body.event.status,'Scores saved; awaiting wave confirmation');
 s=(await call(allowed,{action:'advance_scored_wave',event,revision:s.revision,waveIndex:s.state.index,startedAt:c.startedAt})).body;
 assert.equal((await admin({action:'detail',event})).body.event.confirmed,2);
 assert.equal((await admin({action:'detail',event})).body.event.status,'Between waves');
 const denied=await call(owner,{action:'load',event});assert.equal(denied.status,404);
});
test('list pagination, malformed state, revoked and expired events fail safely',async()=>{
 const row=i=>({event_slug:i.toString(16).padStart(32,'0'),trial_kind:'rallyhub_social_tournival',host_user_id:'test',title:'Synthetic '+i,rehearsal:false,revoked:false,expiration_ms:date+1000,revision:0,state_json:'',updated_date:'2026-12-11T00:00:00'});
 const rows=Array.from({length:22},(_,i)=>row(i+1));rows[0].state_json='bad';rows[1].revoked=true;rows[2].expiration_ms=date;
 const m=makeMonitor({clock:()=>date,listRows:async(n,l,s)=>rows.slice(s,s+l),findRow:async id=>rows.find(r=>r.event_slug===id),hostNames:async()=>new Map()});
 const a=await m({user:owner,body:{action:'list'}});assert.equal(a.body.events.length,18);assert.equal(a.body.events[0].status,'Data unavailable');assert.equal(a.body.next,true);
 const b=await m({user:owner,body:{action:'list',page:1}});assert.equal(b.body.events.length,2);assert.equal(b.body.next,false);
 for(const r of rows.slice(1,3))assert.equal((await m({user:owner,body:{action:'detail',event:r.event_slug}})).status,404);
});

test('rolling points qualification reports saved matches independently of wave completion',async()=>{
 const f=makeSocialTrialFixture(),call=(user,body)=>f.handle({user,body});
 await call(owner,{action:'host_approval',email:allowed.email,decision:'approved'});
 const event=(await call(allowed,{action:'new_tournament',title:'Synthetic points'})).body.event;
 let s=(await call(allowed,{action:'setup',event,revision:0,settings:{...DEFAULT_SOCIAL,name:'Synthetic points',format:'first_11_by2'}})).body;
 s=(await call(allowed,{action:'start_rolling',event,revision:s.revision})).body;
 const m=s.state.rollingQualification.matches.find(m=>m.status==='playing');
 s=(await call(allowed,{action:'save_rolling_court',event,revision:s.revision,court:m.court,matchId:m.id,matchRevision:m.revision,score:{a:11,b:6}})).body;
 const before=JSON.stringify([...f.rows]);
 const monitor=makeMonitor({clock:()=>date,listRows:async()=>[...f.rows.values()],findRow:async id=>f.rows.get(id),hostNames:async()=>new Map()});
 const item=(await monitor({user:owner,body:{action:'detail',event}})).body.event;
 assert.equal(item.status,'Rolling qualification in progress');
 assert.equal(item.saved,1);assert.equal(item.confirmed,1);
 assert.ok(item.waves.flatMap(w=>w.courts).some(c=>c.score?.a===11&&c.score?.b===6));
 assert.ok(item.waves.flatMap(w=>w.courts).some(c=>c.status==='In play'));
 assert.equal(JSON.stringify([...f.rows]),before);
});

test('completed independent event displays exact names, pairings, resting players, standings and podium; no raw identifiers',async()=>{
 const f=makeSocialTrialFixture(),call=(user,body)=>f.handle({user,body});
 await call(owner,{action:'host_approval',email:allowed.email,decision:'approved'});
 const event=(await call(allowed,{action:'new_tournament',title:'Named synthetic tournament'})).body.event;
 let s=(await call(allowed,{action:'setup',event,revision:0,settings:{...DEFAULT_SOCIAL,names:'Ava\nBea\nCora\nDee\nEve\nFay\nGia\nHope\nIvy',games:4,name:'Named synthetic tournament',format:'timed'}})).body;
 const post=async(action,extras={})=>{const r=await call(allowed,{action,event,revision:s.revision,...extras});assert.equal(r.status,200,JSON.stringify(r.body));s=r.body;};
 const monitor=makeMonitor({clock:()=>date,listRows:async()=>[...f.rows.values()],findRow:async id=>f.rows.get(id),hostNames:async()=>new Map()});
 const detail=async()=> (await monitor({user:owner,body:{action:'detail',event}})).body.event;
 assert.equal((await detail()).roster.length,9);assert.equal((await detail()).podium.length,0);
 for(let i=0;i<7;i++){
  if(s.state.pendingKnockout){const players=s.state.pendingKnockout.draft.map(m=>[m.pair1.player1.id,m.pair1.player2.id,m.pair2.player1.id,m.pair2.player2.id]);await post('publish_knockout',{players});}
  const w=s.state.waves[s.state.index];await post('start',{minutes:10});f.advance(11*60000);await post('finish',{scores:Object.fromEntries(w.courts.map(m=>[m.id,{a:11,b:6}]))});
 }
 assert.equal(s.state.done,true);const before=JSON.stringify([...f.rows]),item=await detail();
 const board=(await call(allowed,{action:'player_preview',event})).body.board;
 assert.deepEqual(item.roster,board.players.map(p=>p.name));assert.deepEqual(item.podium,board.medals);
 assert.deepEqual(item.qualification.map(x=>[x.name,x.played,x.wins,x.diff]),board.standings.map(x=>[x.name,x.played,x.wins,x.diff]));
 assert.equal(item.confirmed,13);
 assert.deepEqual(item.waves[0].resting,board.waves[0].bench);
 assert.deepEqual(item.waves[0].courts[0].teamA,board.waves[0].courts[0].teams[0]);
 assert.deepEqual(item.waves.at(-1).courts[0].teamB,board.waves.at(-1).courts[0].teams[1]);
 assert.equal(item.waves.at(-1).courts[0].winner,board.waves.at(-1).courts[0].result.winner);
 assert.equal(JSON.stringify(item).includes('guest-'),false);
 const list=(await monitor({user:owner,body:{action:'list'}})).body.events[0];assert.equal(list.roster,undefined);assert.equal(list.podium,undefined);assert.equal(list.qualification,undefined);
 assert.equal(JSON.stringify([...f.rows]),before);
});
