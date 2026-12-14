import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isUnplayedPreparedDraw} from '../base44/shared/tournivalDraftEditing.mjs';
const seed={drawPreparedAt:'2026-12-14T20:00:00Z',rounds:[{}],results:{},matches:[{status:'playing',actualMatchStartedAt:null,startedAt:3}]};
test('called to court is not commenced; a prepared draw can be reopened',()=>assert.equal(isUnplayedPreparedDraw(seed),true));
test('actual start, scores, completed matches and knockout block reopening',()=>{
 for(const patch of [{actualStartedAt:'now'},{results:{1:{2:{scoreA:11}}}},{matches:[{actualMatchStartedAt:'now'}]},{matches:[{result:{scoreA:11}}]},{matches:[{status:'completed'}]},{knockoutState:{}},{status:'Completed'},{status:'Cancelled'},{drawPreparedAt:null}])
  assert.equal(isUnplayedPreparedDraw({...seed,...patch}),false,JSON.stringify(patch));
});

import fs from 'node:fs';
import ts from 'typescript';
const source=fs.readFileSync('base44/functions/legacyTournamentManager/entry.ts','utf8');
const start=source.indexOf("    if(action==='set_tournival_player_publishing')");
const end=source.indexOf("    if (action === 'get_state'",start);
assert(start>0&&end>start,'publication function block is available');
const compiled=ts.transpileModule('async function handler(action,body,tournament,base44,user,clean,decodeSportState,audit,isUnplayedPreparedDraw){'+source.slice(start,end)+'}',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const handler=new Function(compiled+';return handler;')();
const setup=()=>({tournament:{id:'event',tenant_id:'tenant',format:'Tournival',status:'In Progress',tournival_player_stage:'fixtures',tournival_state:'unchanged-sport'},body:{stage:'registration',stageOnly:true,confirmPublication:true,reopenDraw:true,expectedSportRevision:7},writes:[],audits:[]});
function run(sc,sporting,body={}){
 const entities={
  TournivalSession:{filter:async q=>{assert.deepEqual(q,{tournament_id:'event',tenant_id:'tenant'});return [{state_json:'authoritative-state'}]}},
  Tournament:{updateMany:async(q,p)=>{sc.writes.push({q,p});return {updated:1}}}
 };
 return handler('set_tournival_player_publishing',{...sc.body,...body},sc.tournament,{asServiceRole:{entities}},{id:'organiser'},(v,n)=>String(v??'').slice(0,n),async()=>sporting,async(...a)=>sc.audits.push(a),isUnplayedPreparedDraw);
}
test('real handler changes visibility only after an explicit pre-start reopen',async()=>{
 const sc=setup(),r=await run(sc,{...seed,revision:7});
 assert.equal(r.status,200);
 assert.deepEqual(sc.writes,[{q:{id:'event',tenant_id:'tenant',tournival_player_stage:'fixtures',status:'In Progress',tournival_state:'unchanged-sport'},p:{$set:{tournival_player_stage:'registration'}}}]);
 assert.equal(sc.audits.length,1);
});
test('real handler refuses start, stale revision, wrong stage or no confirmation without writing',async()=>{
 for(const [body,patch,stage,status] of [
  [{},{actualStartedAt:'now'},'fixtures',409],
  [{expectedSportRevision:6},{},'fixtures',409],
  [{},{},'results',409],
  [{confirmPublication:false},{},'fixtures',400],
  [{},{matches:[{result:{scoreA:11}}]},'fixtures',409],
 ]){
  const sc=setup();sc.tournament.tournival_player_stage=stage;
  assert.equal((await run(sc,{...seed,revision:7,...patch},body)).status,status);
  assert.deepEqual(sc.writes,[]);assert.deepEqual(sc.audits,[]);
 }
});

test('a prematurely selected Live visibility can be reopened before commencement',async()=>{
 const sc=setup();sc.tournament.tournival_player_stage='live';
 assert.equal((await run(sc,{...seed,revision:7})).status,200);
 assert.equal(sc.writes[0].q.tournival_player_stage,'live');
 assert.deepEqual(sc.writes[0].p,{$set:{tournival_player_stage:'registration'}});
});
