import {strict as assert} from 'node:assert';
import {prepareLegacyFormat,LEGACY_FORMATS} from './legacyFormatAdapter.ts';
const identities:any=Object.fromEntries(['a','b','c','d'].map((id,i)=>[id,{duprId:'ABC00'+i,verified:true,consented:true}]));
const event={id:'event1',name:'Test',date:'2026-12-30',location:'Court',completed:true,optedIn:true,rehearsal:false,matchType:'RALLY',source:{kind:'PARTNER'}};
const match={id:'m1',status:'Completed',team1_player_ids:['a','b'],team2_player_ids:['c','d'],winner_team:'team1',scheduled_time:'2026-12-30T12:00:00Z',scores:[{team1:11,team2:8},{team1:9,team2:11},{team1:11,team2:7}]};
Deno.test('all legacy formats preserve genuine multiple games without score conversion',()=>{
 for(const format of LEGACY_FORMATS){
  const r=prepareLegacyFormat({...event,format},[match],identities,'first_11_by1',3);
  assert.equal(r.matches.length,1,format);assert.equal(r.matches[0].teamA.game3,11);assert.equal(r.matches[0].teamB.game2,11);
 }
});
Deno.test('missing rules, byes, timed results, invalid scores and incomplete series are excluded',()=>{
 const e={...event,format:'Ladder League'};
 assert.equal(prepareLegacyFormat(e,[match],identities,'timed_10',3).matches.length,0);
 for(const m of [{...match,team2_player_ids:[]},{...match,scores:[{team1:11,team2:8}]},{...match,winner_team:'team2'},{...match,scheduled_time:null},{...match,status:'Cancelled'},{...match,scores:[{team1:12,team2:8},{team1:11,team2:8}]}]){
  assert.equal(prepareLegacyFormat(e,[m],identities,'first_11_by1',3).matches.length,0);
 }
 assert.equal(prepareLegacyFormat(e,[match],{...identities,a:{...identities.a,consented:false}},'first_11_by1',3).matches.length,0);
});
