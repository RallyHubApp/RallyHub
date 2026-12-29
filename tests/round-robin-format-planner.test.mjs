import test from 'node:test';
import assert from 'node:assert/strict';
import {recommendRoundRobinFormats as plan} from '../src/lib/roundRobinFormatPlanner.js';
import {createRoundRobinCompetition as create,applyRoundRobinCommand as command,roundRobinStandings as standings} from '../src/lib/roundRobinCompetition.js';
import {reviewRoundRobinStoredResults} from '../base44/functions/duprIntegration/storedCompetitionMatchReview.ts';
const opts={playerCount:16,courtCount:4,booking:90,setupTakedown:15,warmUp:5,changeover:2,minutesPerWave:10};
test('four rotating players: three unique-partner games, one court, no fictional semi-final',()=>{
 const r=plan({...opts,playerCount:4,courtCount:1,mode:'Rotating Partners'});
 assert.equal(r.recommended.minGames,3);assert.equal(r.recommended.qualifyingMatches,3);assert.equal(r.recommended.qualificationWaves,3);
 assert.equal(plan({...opts,playerCount:4,courtCount:1,mode:'Rotating Partners',playoffs:true}).recommended,null);
});
test('16 players, eight pairs in two pools + cross-over semis and gold/bronze: five waves',()=>{
 const r=plan({...opts,playoffs:true});
 const p=r.options.find(p=>p.poolCount===2);
 assert.deepEqual(p.poolSizes,[4,4]);assert.equal(p.qualifyingMatches,12);assert.equal(p.playoffMatches,4);
 assert.equal(p.totalWaves,5);assert.equal(p.totalMinutes,78);assert.equal(p.spareMinutes,12);assert.equal(p.engineReady,true);
 const single=plan({...opts,courtCount:1,playoffs:true,booking:240}).options.find(p=>p.poolCount===2);
 assert.equal(single.totalWaves,16);
});
test('recommends a complete two-pool draw that fits without silently dropping matches',()=>{
 const r=plan(opts);
 assert.equal(r.recommended.poolCount,2);assert.equal(r.recommended.engineReady,true);
 assert.equal(r.recommended.qualifyingMatches,12);assert.equal(r.recommended.totalMinutes,54);
 assert.equal(plan({...opts,booking:10}).recommended,null);
});
test('odd singles pools schedule actual bye rounds; invalid doubles roster and timed rated play rejected',()=>{
 const p=plan({...opts,playerCount:5,courtCount:2,mode:'Singles'}).options.find(p=>p.poolCount===1);
 assert.equal(p.qualifyingMatches,10);assert.equal(p.qualificationWaves,5);assert.equal(p.minGames,4);
 assert.equal(plan({...opts,playerCount:15}).status,'invalid');
 assert.equal(plan({...opts,mode:'Rotating Partners',playerCount:9}).status,'invalid');
 assert.equal(plan({...opts,scoring:'timed_10',duprRated:true}).status,'invalid');
 assert.equal(plan({...opts,minutesPerWave:0}).status,'invalid');
});
test('hundreds of roster/court/time combinations never undercount pool fixtures or exceed booking when fit',()=>{
 let count=0;
 for(const n of [4,6,8,10,12,16,24,32,48,64,96,128])for(const courts of [1,2,3,4,8,20])for(const booking of [30,60,90,120,240]){
  const r=plan({...opts,playerCount:n,courtCount:courts,booking});
  if(r.recommended)assert.ok(r.recommended.totalMinutes<=booking);
  for(const p of r.options){
   assert.equal(p.poolSizes.reduce((a,b)=>a+b,0),n/2);
   assert.equal(p.qualifyingMatches,p.poolSizes.reduce((a,b)=>a+b*(b-1)/2,0));
   assert.ok(p.qualificationWaves*courts>=p.qualifyingMatches);
   assert.equal(p.fit,p.totalMinutes<=booking);
   count++;
  }
 }
 assert.ok(count>3000);
});
const fixture=n=>Array.from({length:n},(_,i)=>({id:'fake'+i,full_name:'Fictional '+i}));
function draw(n,pools,mode='Fixed Partners',rated=false){
 const players=fixture(n);const partner_pairs=Array.from({length:n/2},(_,i)=>({player1_id:players[2*i].id,player2_id:players[2*i+1].id,seed:i+1}));
 return create({players,courtCount:4,poolCount:pools,duprEnabled:rated,tournament:{id:'fictional-pool-test',format:'Round Robin',partnership_type:mode,player_ids:players.map(p=>p.id),partner_pairs}});
}
test('actual two-pool matches match the planner; no cross-pool repeats; group standings and DUPR review',()=>{
 let d=draw(16,2,'Fixed Partners',true);assert.deepEqual(d.poolEntries.map(p=>p.length),[4,4]);assert.equal(d.matches.length,12);
 const ids=new Map(d.entries.flatMap(e=>[[e.player1_id,e.id],[e.player2_id,e.id]]));
 assert.equal(new Set(d.matches.map(m=>m.id)).size,12);
 for(const m of d.matches){
  const pool=d.poolEntries[m.group-1];
  assert.ok([...m.team1_player_ids,...m.team2_player_ids].every(id=>pool.includes(ids.get(id))));
  for(const details of [{kind:'allocate',court:1},{kind:'start'},{kind:'score',a:11,b:6}])
   d=command(d,{...details,matchId:m.id,expectedRevision:d.revision});
 }
 d=command(d,{kind:'finalise',expectedRevision:d.revision});
 const ranks=standings(d);
 assert.equal(ranks.length,8);assert.ok(ranks.every(r=>r.played===3));assert.deepEqual(ranks.filter(r=>r.rank===1).map(r=>r.pool),[1,2]);
 const identities=Object.fromEntries(fixture(16).map((p,i)=>[p.id,{verified:true,consent:true,duprId:'MOCK'+i}]));
 const report=reviewRoundRobinStoredResults(d,{identities,event:{name:'Fictional event',date:'2026-12-29',scoringType:'SIDEOUT',clubAuthorised:true}});
 assert.equal(report.candidates.length,12);assert.equal(report.providerCalled,false);
 assert.equal(new Set(report.candidates.map(c=>c.identifier)).size,12);
});
test('larger draws work without touching existing single-pool format; constraints reject unsupported size',()=>{
 const d=draw(64,8);assert.equal(d.matches.length,48);assert.deepEqual(d.poolEntries.map(p=>p.length),Array(8).fill(4));
 assert.throws(()=>draw(64,1),/per pool/);
 const singles=draw(12,3,'Singles');assert.equal(singles.matches.length,18);
 const first=singles.matches.find(m=>m.group===1),second=singles.matches.find(m=>m.group===2);
 let state=command(singles,{kind:'allocate',matchId:first.id,court:1,expectedRevision:0});
 state=command(state,{kind:'allocate',matchId:second.id,court:2,expectedRevision:1});
 assert.throws(()=>command(state,{kind:'swapPlayers',playerIds:[first.team1_player_ids[0],second.team1_player_ids[0]],expectedRevision:2}),/different pools/);
});

test('DUPR KOTC review follows actual locked rounds, excludes shared first-court, timed, malformed and cross-tenant rounds',async()=>{
 const {reviewKotcStoredResults}=await import('../base44/functions/duprIntegration/storedCompetitionMatchReview.ts');
 const session={id:'synthetic-kotc',tenant_id:'qa-tenant',club_id:'qa-club',status:'completed',scoring_mode:'first_to',score_target:11};
 const scope={session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id};
 const make=(i,mode,extra={})=>({...scope,id:'round-'+i,round_number:i,status:'completed',scoring_start_command_id:'start-'+i,scoring_profile_json:JSON.stringify({version:1,mode,target:mode==='timed'?null:11,winByTwo:false,cap:null}),...extra});
 const rounds=[make(1,'first_to'),make(2,'timed'),make(3,'first_court_to_target'),make(4,'first_to',{tenant_id:'foreign'}),make(5,'first_to',{scoring_profile_json:'bad'}),make(6,'first_to',{scoring_start_command_id:null}),make(7,'first_to',{status:'proposed'})];
 const participants=fixture(4).map((p,i)=>({...scope,id:'part-'+i,player_id:p.id}));
 const matches=rounds.map((r,i)=>({...scope,id:'match-'+(i+1),round_id:r.id,round_number:r.round_number,status:'completed',team_a_participant_ids:['part-0','part-1'],team_b_participant_ids:['part-2','part-3'],team_a_score:11,team_b_score:6,winner_side:'A'}));
 const identities=Object.fromEntries(fixture(4).map((p,i)=>[p.id,{verified:true,consent:true,duprId:'MOCK'+i}]));
 const c={event:{reportingEnabled:true,name:'Fictional KOTC',date:'2026-12-29',scoringType:'SIDEOUT',clubAuthorised:true},identities,rounds};
 const review=reviewKotcStoredResults(session,matches,participants,c);
 assert.equal(review.candidates.length,1);assert.ok(review.candidates[0].identifier.endsWith('match-1'));assert.equal(review.providerCalled,false);
 assert.deepEqual(review.excluded.map(x=>x.reason),['non_points_scoring','non_points_scoring','round_scoring_unverified','round_scoring_unverified','round_scoring_unverified','round_scoring_unverified']);
 assert.equal(reviewKotcStoredResults(session,matches,participants,{...c,rounds:[]}).candidates.length,0);
 const timedDefault={...session,scoring_mode:'timed'};
 assert.equal(reviewKotcStoredResults(timedDefault,matches,participants,c).candidates.length,1);
});

test('two pools cross over to semis, gold and bronze; all 16 scores eligible for review and qualification standings unchanged',async()=>{
 const {roundRobinQualifierReview,roundRobinPodium}=await import('../src/lib/roundRobinKnockout.js');
 const players=fixture(16);const partner_pairs=Array.from({length:8},(_,i)=>({player1_id:players[2*i].id,player2_id:players[2*i+1].id,seed:i+1}));
 let s=create({players,courtCount:4,poolCount:2,duprEnabled:true,playoffMode:'semis_gold_bronze',tournament:{id:'qa-knockout',format:'Round Robin',partnership_type:'Fixed Partners',player_ids:players.map(p=>p.id),partner_pairs}});
 const cmd=(kind,details={})=>{s=command(s,{kind,expectedRevision:s.revision,...details});};
 assert.throws(()=>cmd('generatePlayoffs'),/Confirm every qualification/);
 assert.throws(()=>cmd('finalise'),/knockout/);
 const finish=(m,a=11,b=6)=>{cmd('allocate',{matchId:m.id,court:1});cmd('start',{matchId:m.id});cmd('score',{matchId:m.id,a,b});};
 const strength=id=>Number(id.replace('fake',''));
 for(const m of s.matches){const a=strength(m.team1_player_ids[0]),b=strength(m.team2_player_ids[0]);finish(m,a<b?11:6,a<b?6:11);}
 const qualification=standings(s),r=roundRobinQualifierReview(s);
 assert.ok(r.every(p=>!p.requiresReview));
 cmd('generatePlayoffs');
 const semi=s.matches.filter(m=>m.stage==='Semi-final');
 assert.deepEqual(semi[0].knockoutEntryIds,[r[0].rows[0].id,r[1].rows[1].id]);
 assert.deepEqual(semi[1].knockoutEntryIds,[r[1].rows[0].id,r[0].rows[1].id]);
 assert.throws(()=>cmd('generatePlayoffs'),/No qualification/);
 finish(semi[0]);assert.equal(s.matches.length,14);
 finish(semi[1],6,11);assert.equal(s.matches.length,16);
 const gold=s.matches.find(m=>m.id==='rr-ko-gold'),bronze=s.matches.find(m=>m.id==='rr-ko-bronze');
 assert.deepEqual(gold.knockoutEntryIds,[semi[0].knockoutEntryIds[0],semi[1].knockoutEntryIds[1]]);
 finish(gold);assert.equal(roundRobinPodium(s),null);
 finish(bronze,6,11);assert.equal(roundRobinPodium(s).length,4);
 assert.deepEqual(standings(s),qualification);
 cmd('finalise');assert.equal(s.status,'Completed');
 const identities=Object.fromEntries(players.map((p,i)=>[p.id,{verified:true,consent:true,duprId:'MOCK'+i}]));
 const review=reviewRoundRobinStoredResults(s,{identities,event:{name:'Fictional playoff',date:'2026-12-29',scoringType:'SIDEOUT',clubAuthorised:true}});
 assert.equal(review.candidates.length,16);assert.equal(review.providerCalled,false);
 assert.equal(review.candidates.filter(c=>c.bracket==='Gold final').length,1);
});
test('exact ties require a documented host choice, may not displace a higher-ranked entry',async()=>{
 const {roundRobinQualifierReview}=await import('../src/lib/roundRobinKnockout.js');
 const players=fixture(8);const partner_pairs=Array.from({length:4},(_,i)=>({player1_id:players[2*i].id,player2_id:players[2*i+1].id,seed:i+1}));
 let s=create({players,courtCount:2,playoffMode:'semis_gold_bronze',tournament:{id:'tie-test',format:'Round Robin',partnership_type:'Fixed Partners',player_ids:players.map(p=>p.id),partner_pairs}});
 const cmd=(kind,details={})=>{s=command(s,{kind,expectedRevision:s.revision,...details});};
 const winners=new Set(['0>2','2>4','4>0','0>6','2>6','4>6']);
 for(const m of s.matches){
  const a=m.team1_player_ids[0].replace('fake',''),b=m.team2_player_ids[0].replace('fake','');
  const win=winners.has(a+'>'+b);
  cmd('allocate',{matchId:m.id,court:1});cmd('start',{matchId:m.id});cmd('score',{matchId:m.id,a:win?11:6,b:win?6:11});
 }
 const [r]=roundRobinQualifierReview(s);assert.equal(r.requiresReview,true);
 const ids=r.rows.map(x=>x.id);
 assert.throws(()=>cmd('generatePlayoffs'),/record the reason/);
 assert.throws(()=>cmd('generatePlayoffs',{tieReason:'Reviewed',qualifierOrderByPool:{1:[ids[3],ids[0],ids[1],ids[2]]}}),/Only tied/);
 cmd('generatePlayoffs',{tieReason:'Host reviewed tied teams and recorded the agreed draw.',qualifierOrderByPool:{1:[ids[2],ids[1],ids[0],ids[3]]}});
 assert.equal(s.playoff.phase,'semis');assert.ok(s.playoff.decision.tieReason);
});
