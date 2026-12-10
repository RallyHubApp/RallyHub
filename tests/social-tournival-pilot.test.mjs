import test from 'node:test';
import assert from 'node:assert/strict';
import {generateQualificationFixtures,validateTournivalScore,createKnockoutPairs,createKnockoutBracket} from '../src/lib/tournivalEngine.js';
import {indexTournivalMatches,scheduleTournivalCourts,recordTournivalResult,verifyCourtIntegrity} from '../src/lib/tournivalScheduler.js';
import {reviewQualification,resolveQualificationTies} from '../src/lib/tournivalQualificationReview.js';
import {buildKnockoutState} from '../src/lib/tournivalKnockoutDraft.js';
import {validateTournivalStateTransition} from '../base44/functions/legacyTournamentManager/tournivalStateValidation.ts';
import {validateSocialTournivalPilot} from '../base44/functions/legacyTournamentManager/socialTournivalPilot.ts';

const guestIds=(count,scope='social-pilot')=>Array.from({length:count},(_,i)=>scope+':guest-'+(i+1));
const make=(count,courts,games=4,knockoutPairs=count>=16?8:4)=>{
 const ids=guestIds(count);
 const rounds=generateQualificationFixtures(ids,courts,games);
 const state={playerIds:ids,seedOrder:ids,numRounds:games,qualificationGames:games,numCourts:courts,
  matchFormat:'first_11_by1',rounds,matches:indexTournivalMatches(rounds),results:{},
  knockoutPairs,status:'In Progress'};
 return {ids,state};
};
const roundTrip=state=>JSON.parse(JSON.stringify(state));
const score=(a=11,b=6)=>({scoreA:a,scoreB:b,winner:a>b?'A':'B'});

test('ten guests save five qualification waves on two courts and finish through bronze and podium',()=>{
 const {ids,state}=make(10,2);
 const legacy=validateTournivalStateTransition(null,{...state,mode:'social'},{playerIds:ids});
 assert.equal(legacy.valid,false);
 assert.equal(legacy.error,'Draw must contain exactly the configured qualification rounds.');
 let persisted=roundTrip(state);
 const check=(next)=>{
  const outcome=validateSocialTournivalPilot(persisted,next,ids);
  assert.equal(outcome.valid,true,outcome.error);
  persisted=roundTrip(next);
 };
 assert.equal(validateSocialTournivalPilot(null,persisted,ids).valid,true);
 assert.equal(persisted.rounds.length,5);
 assert.equal(persisted.matches.length,10);
 assert(persisted.rounds.every(w=>w.courts.length===2&&w.bench.length===2));
 assert(ids.every(id=>persisted.rounds.filter(w=>w.bench.includes(id)).length===1));
 for(let step=0;step<5;step++){
  const scheduled=scheduleTournivalCourts(persisted.matches,{courts:2,at:1_000_000*step}).matches;
  verifyCourtIntegrity(scheduled,2);
  assert.equal(scheduled.filter(m=>m.status==='playing').length,2);
  check({...persisted,matches:scheduled});
  for(const [offset,m] of persisted.matches.filter(m=>m.status==='playing').entries()){
   const result=offset?score(7,11):score(11,4+step);
   const completed=recordTournivalResult(persisted.matches,{matchId:m.id,expectedRevision:m.revision,
    idempotencyKey:'pilot:'+m.id,scoreA:result.scoreA,scoreB:result.scoreB},validateTournivalScore);
   check({...persisted,matches:completed.matches,results:{...persisted.results,[m.round]:{
    ...(persisted.results[m.round]||{}),[m.order+1]:completed.match.result}}});
  }
 }
 const review=reviewQualification(persisted);
 assert.deepEqual(review.errors,[]);
 assert.equal(review.completed,10);
 assert(review.ranked.every(p=>p.played===4));
 const qualifiers=resolveQualificationTies(review).ranked.slice(0,8);
 assert.equal(qualifiers.length,8);
 const pairs=createKnockoutPairs(qualifiers,ids);
 const knockout=buildKnockoutState(pairs);
 assert.equal(knockout.bracket.length,2);
 assert(knockout.bracket.every(m=>m.stage==='SF'));
 check({...persisted,knockoutState:knockout});
 const semis=knockout.bracket.map((m,i)=>({...m,result:i?score(7,11):score(11,5)}));
 const winner=m=>m.result.winner==='A'?m.pair1:m.pair2;
 const loser=m=>m.result.winner==='A'?m.pair2:m.pair1;
 const [finalPairing]=createKnockoutBracket(semis.map(winner),true);
 const final={id:'Final_0',stage:'Final',pair1:finalPairing.pair1,pair2:finalPairing.pair2,result:null};
 const bronze={id:'3rd_0',stage:'3rd',pair1:loser(semis[0]),pair2:loser(semis[1]),result:null};
 check({...persisted,knockoutState:{...knockout,currentStage:'Final',bracket:[...semis,final,bronze]}});
 const gold={...final,result:score()},third={...bronze,result:score(8,11)};
 assert.equal(validateSocialTournivalPilot(persisted,{...persisted,status:'Completed',knockoutState:{
  ...persisted.knockoutState,bracket:[...semis,gold,bronze]}},ids).valid,false);
 check({...persisted,status:'Completed',knockoutState:{...persisted.knockoutState,bracket:[...semis,gold,third]}});
 const podium=[winner(gold),loser(gold),winner(third)].flatMap(p=>[p.player1.id,p.player2.id]);
 assert.equal(new Set(podium).size,6);
 assert(podium.every(id=>qualifiers.some(p=>p.id===id)));
});

test('same ten-player ceiling on a third court',()=>{
 const {ids,state}=make(10,3);
 assert.equal(validateSocialTournivalPilot(null,state,ids).valid,true);
 assert.equal(state.rounds.length,5);
 assert(state.rounds.every(w=>w.courts.length===2));
});

test('a guest ID from another event cannot be accepted',()=>{
 const {ids,state}=make(10,2);
 assert.equal(validateSocialTournivalPilot(null,state,guestIds(10,'other-event')).valid,false);
 const foreign={...state,playerIds:[...ids.slice(0,-1),'other-event:guest-10']};
 assert.equal(validateSocialTournivalPilot(null,foreign,ids).valid,false);
});

test('rejects invalid bracket sizes and mismatched or shortened draws',()=>{
 const {ids,state}=make(10,2);
 assert.equal(validateSocialTournivalPilot(null,{...state,knockoutPairs:8},ids).valid,false);
 assert.equal(validateSocialTournivalPilot(null,{...state,rounds:state.rounds.slice(0,4)},ids).valid,false);
 assert.equal(validateSocialTournivalPilot(null,{...state,matches:state.matches.slice(1)},ids).valid,false);
 assert.throws(()=>make(10,2,3),/not feasible/);
});

test('supported club formats retain the existing default validation',()=>{
 for(const players of [16,20,24]){
  const {ids,state}=make(players,4);
  assert.equal(validateTournivalStateTransition(null,state,{playerIds:ids}).valid,true);
 }
});
