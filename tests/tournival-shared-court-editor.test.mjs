import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeFourQuarterFinals,proposeSeedOnlyQuarterFinals,quarterFinalSlots,quarterFinalTapSwap,toggleQuarterFinalPair,moveQuarterFinalCourt} from '../src/lib/tournivalKnockoutCourtEditor.js';
import {buildKnockoutState,knockoutDraftErrors,safeKnockoutFallback} from '../src/lib/tournivalKnockoutDraft.js';
import {knockoutOperation} from '../base44/functions/legacyTournamentManager/knockoutOperation.ts';
const f=n=>{const seeds=Array.from({length:n},(_,i)=>'seed-'+i),players=seeds.slice(0,16).map((id,i)=>({id,name:'Synthetic Player '+i}));return {seeds,players,draft:proposeFourQuarterFinals(players,seeds)}};
const ids=pair=>[pair.player1.id,pair.player2.id];
const court=(state,n)=>state.placement[n-1].map(seed=>ids(state.pairs.find(p=>p.seed===seed)));
test('20 and 24 players get four courts of the same top 16; 24-player default stays protected',()=>{
 for(const n of [20,24]){
  const {seeds,players,draft}=f(n);
  assert.deepEqual(knockoutDraftErrors(draft.pairs,players,seeds),[]);
  assert.equal(quarterFinalSlots(draft).length,16);
  assert.equal(draft.placement.length,4);
  assert.deepEqual(new Set(draft.pairs.flatMap(ids)),new Set(players.map(p=>p.id)));
  if(n===24)assert.deepEqual(draft.pairs,safeKnockoutFallback(players,seeds));
 }
});
test('normal swap, lock a pair, move that intact team and undo without changing other courts',()=>{
 const {draft}=f(20),s=quarterFinalSlots(draft),original=structuredClone(draft);
 const changed=quarterFinalTapSwap(draft,s[0].id,s[2].id);
 assert.equal(quarterFinalSlots(changed)[0].participant_id,s[2].participant_id);
 assert.equal(quarterFinalSlots(changed)[2].participant_id,s[0].participant_id);
 const locked=toggleQuarterFinalPair(draft,s[0].seed);
 const moved=quarterFinalTapSwap(locked,s[0].id,s[8].id);
 assert.equal(moved.pairs,locked.pairs);
 assert.deepEqual(court(moved,3),[court(draft,1)[0],court(draft,3)[1]]);
 assert.deepEqual(court(moved,1),[court(draft,3)[0],court(draft,1)[1]]);
 assert.deepEqual(court(moved,2),court(draft,2));assert.deepEqual(court(moved,4),court(draft,4));
 const movedCourt=moveQuarterFinalCourt(moved,2,1);
 assert.deepEqual(court(movedCourt,2),court(moved,3));
 assert.deepEqual(movedCourt.locks,[s[0].seed]);
 assert.deepEqual(draft,original);
 assert.deepEqual(toggleQuarterFinalPair(movedCourt,s[0].seed).locks,[]);
});
test('lock the exact court order, advance those winners and losers, and reject bad placements',()=>{
 const {draft}=f(20),moved=moveQuarterFinalCourt(draft,3,0);
 const bracket=buildKnockoutState(moved.pairs,[],moved.placement);
 assert.deepEqual(bracket.bracket.map(m=>[m.pair1.seed,m.pair2.seed]),moved.placement);
 assert.throws(()=>buildKnockoutState(moved.pairs,[],[[1,8],[4,5],[3,6],[1,7]]),/exactly one/);
 let state={knockoutState:bracket,numCourts:4,status:'Group Complete',matchFormat:'first_11_by1'};
 for(const [i,m] of bracket.bracket.entries()){
  state=knockoutOperation(state,{kind:'start',matchId:m.id,court:i+1},'synthetic-host');
  state=knockoutOperation(state,{kind:'result',matchId:m.id,scoreA:11,scoreB:6},'synthetic-host');
 }
 const sf=state.knockoutState.bracket.filter(m=>m.stage==='SF');
 assert.deepEqual(sf.map(m=>[m.pair1.seed,m.pair2.seed]),[[moved.placement[0][0],moved.placement[1][0]],[moved.placement[2][0],moved.placement[3][0]]]);
 for(const [i,m] of sf.entries()){
  state=knockoutOperation(state,{kind:'start',matchId:m.id,court:i+1},'synthetic-host');
  state=knockoutOperation(state,{kind:'result',matchId:m.id,scoreA:11,scoreB:8},'synthetic-host');
 }
 const gold=state.knockoutState.bracket.find(m=>m.stage==='Final'),bronze=state.knockoutState.bracket.find(m=>m.stage==='3rd');
 assert.deepEqual([gold.pair1.seed,gold.pair2.seed],[sf[0].pair1.seed,sf[1].pair1.seed]);
 assert.deepEqual([bronze.pair1.seed,bronze.pair2.seed],[sf[0].pair2.seed,sf[1].pair2.seed]);
});


// A synthetic seed-only fixture intentionally reverses the results order.
test('seed-only rehearsal fixes the same teams and court draw when standings are shuffled',()=>{
 const {seeds,players}=f(20);
 const a=proposeSeedOnlyQuarterFinals(players,seeds);
 const changed=players.slice().reverse().map((p,i)=>({...p,points:100-i,wins:i}));
 const b=proposeSeedOnlyQuarterFinals(changed,seeds);
 assert.deepEqual(a.pairs.map(ids),b.pairs.map(ids));
 assert.deepEqual(a.placement,b.placement);
 assert.equal(quarterFinalSlots(a).length,16);
 assert.equal(a.placement[0].includes(1),true);
 assert.equal(a.placement[3].includes(2),true);
 assert.deepEqual(knockoutDraftErrors(a.pairs,players,seeds),[]);
 assert.notDeepEqual(a.pairs.map(ids),proposeSeedOnlyQuarterFinals(players.slice(0,15).concat({id:seeds[19],name:'New qualifier'}),seeds).pairs.map(ids));
});

