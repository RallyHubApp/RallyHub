import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRoundRobinCompetition,applyRoundRobinCommand,roundRobinCourtState,roundRobinStandings} from '../src/lib/roundRobinCompetition.js';
import {reviewRoundRobinStoredResults,reviewKotcStoredResults,prepareStoredCompetitionDuprReview} from '../base44/functions/duprIntegration/storedCompetitionMatchReview.ts';
const players=Array.from({length:16},(_,i)=>({id:'player-'+i,full_name:'Rehearsal player '+(i+1)}));
const ids=players.map(p=>p.id),pairs=Array.from({length:8},(_,i)=>({player1_id:ids[i],player2_id:ids[i+8],pair_name:'Practice pair '+(i+1)}));
const event={id:'synthetic-round-robin',format:'Round Robin',partnership_type:'Fixed Partners',player_ids:ids,partner_pairs:pairs};
const singles={...event,id:'synthetic-singles',partnership_type:'Singles',player_ids:ids.slice(0,5),partner_pairs:[]};
const initial=(options={})=>createRoundRobinCompetition({tournament:event,players,courtCount:3,firstCourt:2,...options});
const command=(st,c)=>applyRoundRobinCommand(st,{...c,expectedRevision:st.revision},()=> '2026-12-11T12:00:00Z');
const finishLoop=(state)=>{
 let st=state;
 for(const m of st.matches){
  st=command(st,{kind:'allocate',matchId:m.id,court:st.courts[0]});
  st=command(st,{kind:'start',matchId:m.id});
  st=command(st,{kind:'score',matchId:m.id,a:11,b:6});
 }
 return command(st,{kind:'finalise'});
};
const identities=Object.fromEntries(ids.map((id,i)=>[id,{duprId:'MOCK'+i,verified:true,consent:true}]));
const ctx={event:{date:'2026-12-11',name:'Synthetic competition',scoringType:'SIDEOUT',clubAuthorised:true},identities};

test('reuses classic round robin for five singles and eight fixed partnerships',()=>{
 const doubles=initial(),s=initial({tournament:singles});
 assert.equal(doubles.matches.length,28);assert.equal(s.matches.length,10);
 assert.equal(new Set(doubles.matches.map(m=>JSON.stringify([m.team1_player_ids,m.team2_player_ids].map(ids=>ids.join('|')).sort()))).size,28);
 for(const id of singles.player_ids)assert.equal(s.matches.filter(m=>[...m.team1_player_ids,...m.team2_player_ids].includes(id)).length,4);
 assert.throws(()=>initial({tournament:{...event,partner_pairs:[...pairs.slice(0,7),pairs[0]]}}),/one complete entry/);
});
test('existing match shape feeds three physical courts and queues the fourth game',()=>{
 let st=initial();const [a,b,c,d]=st.matches;
 for(const [i,m] of [a,b,c].entries())st=command(st,{kind:'allocate',matchId:m.id,court:i+2});
 assert.deepEqual(roundRobinCourtState(st).availableCourts,[]);
 assert.throws(()=>command(st,{kind:'allocate',matchId:d.id,court:5}),/free physical court/);
 assert.throws(()=>command(st,{kind:'allocate',matchId:d.id,court:2}),/free physical court/);
 st=command(st,{kind:'defer',matchId:b.id});st=command(st,{kind:'allocate',matchId:d.id,court:3});
 st=command(st,{kind:'start',matchId:d.id});
 assert.throws(()=>command(st,{kind:'defer',matchId:d.id}),/unstarted/);
 st=command(st,{kind:'score',matchId:d.id,a:11,b:6});
 assert.deepEqual(roundRobinCourtState(st).availableCourts,[3]);
 assert.throws(()=>applyRoundRobinCommand(st,{kind:'start',expectedRevision:0,matchId:a.id}),/changed/);
 assert.throws(()=>command(st,{kind:'finalise'}),/every match/);
});
test('whole round robin finalises, ranks by existing win count, and keeps equal records tied',()=>{
 const st=finishLoop(initial({tournament:singles}));
 assert.equal(st.status,'Completed');assert.equal(st.revision,31);assert.equal(st.matches.every(m=>m.status==='Completed'),true);
 const standings=roundRobinStandings(st);
 assert.equal(standings.length,5);assert.equal(standings.every(r=>r.played===4),true);
 assert.equal(standings.reduce((n,r)=>n+r.wins,0),10);
 for(let i=1;i<standings.length;i++)if(standings[i].wins===standings[i-1].wins)assert.equal(standings[i].rank,standings[i-1].rank);
});
test('official test-shaped singles and doubles use existing validator; nothing is sent',()=>{
 const open=initial({duprEnabled:true}),off=finishLoop(initial());
 assert.equal(reviewRoundRobinStoredResults(open,ctx).gate,'event_not_finalised');
 assert.equal(reviewRoundRobinStoredResults(off,ctx).gate,'event_not_opted_in');
 assert.equal(reviewRoundRobinStoredResults(finishLoop(open),{...ctx,event:{...ctx.event,clubAuthorised:false}}).gate,'club_authorisation_required');
 const doubles=reviewRoundRobinStoredResults(finishLoop(open),ctx);
 assert.equal(doubles.candidates.length,28);assert.equal(doubles.providerCalled,false);assert.equal(doubles.mode,'review_only');
 assert.equal(doubles.candidates.every(x=>x.format==='DOUBLES'&&x.teamA.player2&&x.teamB.player2),true);
 const one=reviewRoundRobinStoredResults(finishLoop(initial({tournament:singles,duprEnabled:true})),ctx);
 assert.equal(one.candidates.length,10);assert.equal(one.candidates.every(x=>x.format==='SINGLES'&&!x.teamA.player2),true);
 assert.equal(one.providerCalled,false);
 assert.throws(()=>initial({duprEnabled:true,matchFormat:'timed_10'}),/point-scored/);
 assert.throws(()=>initial({duprEnabled:true,sandbox:true}),/point-scored/);
});
test('missing consent or links block only the affected matches',()=>{
 const final=finishLoop(initial({duprEnabled:true}));
 let r=reviewRoundRobinStoredResults(final,{...ctx,identities:{...identities,[ids[0]]:{...identities[ids[0]],consent:false}}} );
 assert.equal(r.candidates.length,21);assert.equal(r.excluded.every(x=>x.reason==='player_consent_missing'),true);
 r=reviewRoundRobinStoredResults(final,{...ctx,identities:{...identities,[ids[0]]:{...identities[ids[0]],verified:false}}});
 assert.equal(r.candidates.length,21);assert.equal(r.excluded.every(x=>x.reason==='verified_dupr_id_missing'),true);
 r=reviewRoundRobinStoredResults(final,{...ctx,identities:{...identities,[ids[0]]:{...identities[ids[0]],duprId:identities[ids[8]].duprId}}});
 assert.equal(r.candidates.length,21);assert.equal(r.excluded.every(x=>x.reason==='duplicate_dupr_identity'),true);
});
test('report keys remain stable after correction; acknowledged or uncertain attempts never reappear',()=>{
 const st=finishLoop(initial({duprEnabled:true})), first=reviewRoundRobinStoredResults(st,ctx);
 const [a,b]=first.candidates;
 const next={...st,matches:st.matches.map((m,i)=>i?m:{...m,scores:[{team1:11,team2:8}]})};
 const v=reviewRoundRobinStoredResults(next,{...ctx,prior:{[a.identifier]:'submitted',[b.identifier]:'needs_reconciliation'}});
 assert.equal(v.candidates.length,26);assert.deepEqual(v.excluded.map(x=>x.reason),['already_reported','reconcile_existing_attempt']);
});
test('KOTC uses the same review only for opted-in finalised first-to matches',()=>{
 const session={id:'practice-kotc',tenant_id:'fictional-tenant',club_id:'fictional-club',status:'completed',scoring_mode:'first_to',score_target:11,win_by_two:false};
 const scope={session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id};
 const rounds=[{...scope,id:'practice-round',round_number:1,status:'completed'}];
 const party=ids.slice(0,4).map((id,i)=>({id:'participant-'+i,player_id:id,...scope}));
 const match={id:'practice-match',status:'completed',...scope,round_id:'practice-round',round_number:1,team_a_participant_ids:party.slice(0,2).map(p=>p.id),
   team_b_participant_ids:party.slice(2).map(p=>p.id),team_a_score:11,team_b_score:8,winner_side:'A'};
 assert.equal(reviewKotcStoredResults(session,[match],party,ctx).gate,'event_not_opted_in');
 const ready={...ctx,event:{...ctx.event,reportingEnabled:true},rounds};
 const r=reviewKotcStoredResults(session,[match],party,ready);
 assert.equal(r.candidates.length,1);assert.equal(r.providerCalled,false);
 assert.ok(r.candidates[0].identifier.startsWith('RH-KOTC-'));
 assert.equal(reviewKotcStoredResults({...session,scoring_mode:'timed'},[match],party,ready).excluded[0].reason,'non_points_scoring');
 assert.equal(reviewKotcStoredResults({...session,scoring_mode:'first_court_to_target'},[match],party,ready).excluded[0].reason,'non_points_scoring');
 assert.equal(reviewKotcStoredResults({...session,test_mode:true},[match],party,ready).gate,'unrated_environment');
 assert.equal(reviewKotcStoredResults(session,[{...match,status:'live'}],party,ready).excluded[0].reason,'score_unconfirmed');
 assert.equal(reviewKotcStoredResults(session,[{...match,session_id:'other'}],party,ready).gate,'no_matches');
});
test('shared review rejects invalid formats, dates and duplicate source identifiers',()=>{
 const event={id:'test',date:'2026-12-11',name:'Test',scoringType:'RALLY',clubAuthorised:true,finalised:true,reportingEnabled:true};
 const rows=[{id:'one'},{id:'one'}];
 assert.equal(prepareStoredCompetitionDuprReview({source:'RR',event,rows}).gate,'unsafe_match_identifiers');
 assert.equal(prepareStoredCompetitionDuprReview({source:'Unknown',event,rows}).gate,'unsupported_format');
 assert.equal(prepareStoredCompetitionDuprReview({source:'KOTC',event:{...event,date:'2026-02-31'},rows}).gate,'event_metadata_or_scoring_type_missing');
});

test('existing Tournival generator gives unique partners in pods of 4 and 8',async()=>{
 const {createRotatingRoundRobinCompetition}=await import('../src/lib/roundRobinCompetition.js');
 for(const [size,n,count] of [[4,3,12],[8,5,20],[8,7,28],[16,5,20]]){
  const st=createRotatingRoundRobinCompetition({tournament:{...event,partnership_type:'Rotating Partners'},players,courtCount:4,groupSize:size,games:n,duprEnabled:true});
  assert.equal(st.matches.length,count);
  for(const id of ids){
   const partners=st.matches.flatMap(m=>[m.team1_player_ids,m.team2_player_ids]).filter(side=>side.includes(id));
   assert.equal(partners.length,n);assert.equal(new Set(partners.map(p=>p.find(x=>x!==id))).size,n);
  }
  const done=finishLoop(st);
  assert.equal(roundRobinStandings(done).every(row=>row.played===n),true);
  const report=reviewRoundRobinStoredResults(done,ctx);
  assert.equal(report.candidates.length,count);assert.equal(report.providerCalled,false);
 }
});
test('booking allowance uses the existing KOTC round estimate and never changes play',async()=>{
 const {estimateRoundRobinBooking}=await import('../src/lib/roundRobinCompetition.js');
 assert.deepEqual(estimateRoundRobinBooking({waves:4}),{availableMinutes:70,estimatedWaves:4,waves:4,total:82,spare:8,overrun:0});
 assert.equal(estimateRoundRobinBooking({waves:5}).overrun,8);
 assert.equal(estimateRoundRobinBooking({booking:180,waves:7,minutesPerWave:16}).spare,36);
});

test('one court and four players form one rated doubles match; venue controls are not format defaults',()=>{
 const solo={...event,partner_pairs:pairs.slice(0,2)};
 let st=initial({tournament:solo,courtCount:1,firstCourt:7,duprEnabled:true});
 assert.equal(st.matches.length,1);assert.deepEqual(st.courts,[7]);
 const m=st.matches[0];
 st=command(st,{kind:'allocate',matchId:m.id,court:7});
 st=command(st,{kind:'start',matchId:m.id});
 st=command(st,{kind:'score',matchId:m.id,a:11,b:6});
 st=command(st,{kind:'finalise'});
 const review=reviewRoundRobinStoredResults(st,ctx);
 assert.equal(review.candidates.length,1);assert.equal(review.candidates[0].format,'DOUBLES');assert.equal(review.providerCalled,false);
 for(const count of [2,3,4,6])assert.equal(initial({courtCount:count}).courts.length,count);
});

test('unstarted court moves and rotating/singles position swaps keep the draw whole and protect results',()=>{
 const players=Array.from({length:8},(_,i)=>({id:'s'+i,full_name:'Synthetic '+i}));
 const create=type=>createRoundRobinCompetition({tournament:{id:'isolated',format:'Round Robin',partnership_type:type,player_ids:players.map(p=>p.id),partner_pairs:[0,2,4,6].map(i=>({player1_id:'s'+i,player2_id:'s'+(i+1)}))},players,courtCount:3,firstCourt:2});
 let state=create('Singles');
 const apply=(kind,matchId,details={})=>applyRoundRobinCommand(state,{kind,matchId,expectedRevision:state.revision,...details});
 const [one,two,three]=state.matches;
 state=apply('allocate',one.id,{court:2});state=apply('allocate',two.id,{court:3});state=apply('allocate',three.id,{court:4});
 state=apply('moveCourt',one.id,{court:3});
 assert.equal(state.matches.find(x=>x.id===one.id).court,3);
 assert.equal(state.matches.find(x=>x.id===two.id).court,2);
 const a=one.team1_player_ids[0],b=two.team1_player_ids[0];
 state=apply('swapPlayers',null,{playerIds:[a,b]});
 assert.deepEqual(state.matches[0].team1_player_ids,[b]);
 assert.equal(state.matches[0].team1_names,players.find(p=>p.id===b).full_name);
 assert.equal(new Set(state.matches.map(x=>[...x.team1_player_ids,...x.team2_player_ids].sort().join(','))).size,28);
 state=apply('start',one.id);
 assert.throws(()=>apply('moveCourt',two.id,{court:3}),/progress/);
 assert.throws(()=>apply('swapPlayers',null,{playerIds:[a,b]}),/assigned|started/);
 state=apply('score',one.id,{a:11,b:6});
 const complete=state.matches[0];
 state=apply('moveCourt',two.id,{court:3});
 assert.deepEqual(state.matches[0],complete);
 assert.throws(()=>apply('moveCourt',one.id,{court:4}),/unstarted/);
 assert.throws(()=>applyRoundRobinCommand(state,{kind:'moveCourt',matchId:two.id,expectedRevision:state.revision-1,court:2}),/Refresh/);
 state=create('Fixed Partners');
 state=apply('allocate',state.matches[0].id,{court:2});state=apply('allocate',state.matches[1].id,{court:3});
 assert.throws(()=>apply('swapPlayers',null,{playerIds:['s0','s2']}),/partners stay together/);
});
