import test from 'node:test';
import assert from 'node:assert/strict';
import {replaceQualificationPlayer as replaceLive} from '../src/lib/tournivalRosterRehearsal.js';
import {replaceQualificationPlayer as replaceRehearsal} from '../base44/functions/legacyTournamentManager/rosterReplacement.js';
import {activeQualificationLeaderboard,effectiveSeedOrder,reviewQualification,usesTwentyPlayerKnockoutPreview} from '../src/lib/tournivalQualificationReview.js';

const fixture=()=>{
 const players=Array.from({length:20},(_,i)=>'seed-'+(i+1));
 const outgoing=players[7];
 const rounds=Array.from({length:4},(_,i)=>{
  const rotate=(players.length+i*3)%players.length;
  const ids=[...players.slice(rotate),...players.slice(0,rotate)];
  const courts=Array.from({length:5},(_,j)=>({
   courtNumber:j+1,teamA:[ids[4*j],ids[4*j+1]],teamB:[ids[4*j+2],ids[4*j+3]]
  }));
  return {roundNumber:i+1,courts,bench:[]};
 });
 const matches=rounds.flatMap(r=>r.courts.map((c,i)=>({
  ...c,id:r.roundNumber+'-'+i,round:r.roundNumber,order:i,
  status:r.roundNumber===1&&i<4?'playing':'waiting',court:r.roundNumber===1&&i<4?i+1:null,
  actualMatchStartedAt:null,revision:0
 })));
 return {outgoing,state:{playerIds:players,seedOrder:[...players],rounds,matches,knockoutPairs:8,numRounds:4,
  seedOrderLocked:true,seedOrderConfirmed:true,results:{},currentRound:1}};
};

for(const [path,replace] of [['live host',replaceLive],['yellow rehearsal function',replaceRehearsal]]){
 test(path+' permanent substitution changes only the correct fixture participants and exact seed',()=>{
  const {outgoing,state}=fixture();
  const original=structuredClone(state);
  const next=replace(state,outgoing,'incoming',{reason:'replace'});
  const swap=ids=>ids.map(id=>id===outgoing?'incoming':id);
  assert.deepEqual(next.seedOrder,swap(original.seedOrder));
  assert.equal(next.seedOrder[7],'incoming');
  assert.equal(next.seedOrder.length,20);
  assert.equal(usesTwentyPlayerKnockoutPreview(next),true);
  assert.deepEqual(effectiveSeedOrder(next),next.seedOrder);
  assert.deepEqual(next.matches.map(m=>m.id),original.matches.map(m=>m.id));
  assert.equal(next.matches.filter(m=>[...m.teamA,...m.teamB].includes('incoming')).length,4);
  for(const [i,m] of original.matches.entries()){
   assert.deepEqual(next.matches[i],[...m.teamA,...m.teamB].includes(outgoing)?
    {...m,teamA:swap(m.teamA),teamB:swap(m.teamB),revision:m.revision+1}:m);
  }
  assert.deepEqual(next.results,original.results);
  assert.deepEqual(next.withdrawnPlayerIds,[outgoing]);
  assert.deepEqual(state,original);
  assert.equal(next.seedOrderConfirmed,true);
  assert.equal(next.seedOrderLocked,true);
  assert.equal(next.currentRound,original.currentRound);
 });
 test(path+' temporary cover does not transfer a seed',()=>{
  const {outgoing,state}=fixture();
  const next=replace(state,outgoing,'incoming',{games:1,reason:'temporary'});
  assert.deepEqual(next.seedOrder,state.seedOrder);
  assert.equal(next.matches.filter(m=>[...m.teamA,...m.teamB].includes('incoming')).length,1);
  assert.deepEqual(next.withdrawnPlayerIds,[]);
 });
 test(path+' reserve handover carries the slot; later permanent swap keeps the same slot',()=>{
  const {outgoing,state}=fixture();
  const first=replace(state,outgoing,'reserve',{reason:'reserve'});
  const next=replace(first,'reserve','incoming',{reason:'replace'});
  assert.equal(next.seedOrder[7],'incoming');
  assert.deepEqual(effectiveSeedOrder(next),next.seedOrder);
  assert.deepEqual(next.withdrawnPlayerIds,[outgoing,'reserve']);
  assert.equal(usesTwentyPlayerKnockoutPreview(next),true);
 });
 test(path+' preserves completed fixtures and rejects an active fixture',()=>{
  const {outgoing,state}=fixture();
  const played=state.matches.find(m=>[...m.teamA,...m.teamB].includes(outgoing));
  played.actualMatchStartedAt=123;
  assert.throws(()=>replace(state,outgoing,'incoming'),/Resolve active matches/);
  played.status='completed';
  played.result={scoreA:11,scoreB:7,winner:'A'};
  state.results={1:{[played.courtNumber]:played.result}};
  const next=replace(state,outgoing,'incoming');
  assert.equal(next.seedOrder[7],'incoming');
  assert.deepEqual(next.matches.find(m=>m.id===played.id),played);
  assert.deepEqual(next.results,state.results);
 });
}

test('standings omit a withdrawn replacement, keep the same active ranking and never display an opaque player ID',()=>{
 const {outgoing,state}=fixture(),incoming='abcdef0123456789abcdef01';
 const next=replaceLive(state,outgoing,incoming,{reason:'replace'});
 next.matchFormat='first_11_by1';
 next.results=Object.fromEntries(next.rounds.map(r=>[r.roundNumber,Object.fromEntries(r.courts.map(c=>[c.courtNumber,{scoreA:11,scoreB:6,winner:'A'}]))]));
 next.matches=next.matches.map(m=>({...m,status:'completed',result:next.results[m.round][m.courtNumber]}));
 const snapshot=structuredClone(next);
 const names=Object.fromEntries(state.playerIds.filter(id=>id!==outgoing).map(id=>[id,'Name for '+id]));
 const unavailable=activeQualificationLeaderboard(next,{...names,[incoming]:incoming});
 assert.equal(unavailable.find(r=>r.id===incoming).name,'Player name unavailable');
 const map={...names,[incoming]:'Incoming Example'};
 const rows=activeQualificationLeaderboard(next,map), review=reviewQualification(next,map);
 assert.equal(rows.length,20);
 assert.equal(rows.some(r=>r.id===outgoing),false);
 assert.equal(rows.find(r=>r.id===incoming).name,'Incoming Example');
 assert.equal(rows.find(r=>r.id===incoming).played,4);
 assert.deepEqual(review.errors,[]);
 assert.deepEqual(rows,review.ranked);
 assert.equal(activeQualificationLeaderboard({...next,playerIds:undefined},map,next.playerIds).length,20);
 assert.deepEqual(next,snapshot);
});
