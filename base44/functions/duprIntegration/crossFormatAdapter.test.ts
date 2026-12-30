import {strict as assert} from 'node:assert';
const assertEquals=(a:unknown,b:unknown)=>assert.deepEqual(a,b);
import {validPoints,nativeMatch,kotcMatch,interclubMatch,prepareCrossFormat} from './crossFormatAdapter.ts';
const event={id:'event1',name:'Test club night',date:'2026-12-30',location:'Ennis',
 format:'Round Robin',completed:true,optedIn:true,rehearsal:false,matchType:'RALLY' as const,
 source:{kind:'PARTNER' as const}};
const identities=Object.fromEntries(['a','b','c','d'].map((id,i)=>[id,{duprId:'TEST0'+i,verified:true,consented:true}]));
const n={id:'rr1',status:'Completed',team1_player_ids:['a','b'],team2_player_ids:['c','d'],scores:[{team1:11,team2:8}],finishMethod:'normal'};
const k={id:'k1',status:'completed',team_a_participant_ids:['a','b'],team_b_participant_ids:['c','d'],team_a_score:11,team_b_score:8,result_method:'normal'};
const i={id:'i1',status:'completed',club_a_participant_ids:['a','b'],club_b_participant_ids:['c','d'],score_a:11,score_b:8};
const rule='first_11_by1';
Deno.test('native Round Robin and Compass produce the same preserved score contract',()=>{
 for(const format of ['Round Robin','Compass Draw']){
  const out=prepareCrossFormat({...event,format},[nativeMatch(n,rule)],identities);
  assertEquals(out.excluded,[]);assertEquals(out.matches[0].teamA,{player1:'TEST00',player2:'TEST01',game1:11});
  assertEquals(out.matches[0].teamB.game1,8);
 }
});
Deno.test('KOTC and Interclub preserve recorded sides; club needs explicit authority',()=>{
 assertEquals(prepareCrossFormat({...event,format:'King of the Court'},[kotcMatch(k,rule)],identities).matches.length,1);
 const e={...event,format:'Interclub',source:{kind:'CLUB' as const,clubId:'1234',authorised:true}};
 const out=prepareCrossFormat(e,[interclubMatch(i,rule)],identities);
 assertEquals(out.matches[0].clubId,1234);assertEquals(out.matches[0].matchSource,'CLUB');
 assertEquals(prepareCrossFormat({...e,source:{...e.source,authorised:false}},[interclubMatch(i,rule)],identities).matches.length,0);
});
Deno.test('rehearsal, opt-out, unfinished, missing metadata and invalid sources never prepare results',()=>{
 for(const change of [{rehearsal:true},{optedIn:false},{completed:false},{date:'2026-02-30'},{matchType:'unknown'},{format:'Other'}]){
  assertEquals(prepareCrossFormat({...event,...change} as any,[nativeMatch(n,rule)],identities).matches.length,0);
 }
});
Deno.test('timed, tied, non-final, showcase and invalid scoring are excluded',()=>{
 for(const m of [nativeMatch(n,'timed_10'),nativeMatch({...n,scores:[{team1:8,team2:8}]},rule),
  nativeMatch({...n,status:'Scheduled'},rule),nativeMatch({...n,is_showcase:true},rule),
  kotcMatch({...k,result_method:'timed_serving_tiebreak'},rule)]){
  assertEquals(prepareCrossFormat(event,[m],identities).matches.length,0);
 }
 assert(validPoints(12,10,'first_11_by2'));assert(!validPoints(12,9,'first_11_by2'));
 assert(!validPoints(11,10,'first_11_by2'));assert(!validPoints(12,10,'first_11_by1'));
});
Deno.test('unverified, unconsented, duplicate identity or duplicate match blocked',()=>{
 for(const ids of [{...identities,a:{...identities.a,verified:false}},
  {...identities,b:{...identities.b,consented:false}},
  {...identities,b:{...identities.b,duprId:identities.a.duprId}}]){
  assertEquals(prepareCrossFormat(event,[nativeMatch(n,rule)],ids).matches.length,0);
 }
 assertEquals(prepareCrossFormat(event,[nativeMatch(n,rule),nativeMatch(n,rule)],identities).matches.length,0);
 assertEquals(prepareCrossFormat(event,[nativeMatch({...n,team2_player_ids:['a','d']},rule)],identities).matches.length,0);
});
