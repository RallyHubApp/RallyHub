import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {makeHandler,hashPlayerToken} from './api.mjs';
import {DEFAULT_SOCIAL} from '../../src/lib/socialTournivalExperience.mjs';
const EVENT='0123456789abcdef'.repeat(2),OTHER='fedcba9876543210'.repeat(2),TIME=1777777777000;
function fixture(){
 let time=TIME;
 const initial=(eventSlug,host)=>({id:'entity-'+host,event_slug:eventSlug,title:'Private family rehearsal',
  host_user_id:host,host_expires_ms:TIME+7200000,revoked:false,revision:0,state_json:''});
 const rows=[initial(EVENT,'account-a'),initial(OTHER,'account-b')];
 const counts={host:0,player:0,writes:0};
 const auth=new Map([['host-auth','account-a'],['other-auth','account-b'],['operator-auth','operator']]);
 const handle=makeHandler({
  authenticate:async request=>{
   const user=auth.get(request.headers.get('authorization'));
   return user?{id:user,role:user==='operator'?'admin':'user'}:null;
  },
  findHostEvent:async slug=>{counts.host++;return structuredClone(rows.find(r=>r.event_slug===slug));},
  findPlayerEvent:async hash=>{counts.player++;return structuredClone(rows.find(r=>r.player_hash===hash));},
  writeHostEvent:async (row,user,at,patch)=>{
   const target=rows.find(r=>r.id===row.id&&r.event_slug===row.event_slug&&r.host_user_id===user&&
    r.revision===row.revision&&r.host_expires_ms>at&&!r.revoked);
   if(!target)return false;
   counts.writes++;
   Object.assign(target,patch);return true;
  },
  now:()=>time,
 });
 const post=(body,account='host-auth')=>handle(new Request('https://localhost/api/socialPilot',{
  method:'POST',headers:{'content-type':'application/json',...(account?{authorization:account}:{})},body:JSON.stringify(body)
 }));
 return {rows,counts,handle,post,advance:ms=>{time+=ms;}};
}
export {fixture,EVENT,OTHER};
test('entity rejects generic access from ordinary and anonymous app users',async()=>{
 const schema=JSON.parse(await readFile(new URL('./SocialPilotEvent.jsonc',import.meta.url),'utf8'));
 for(const action of ['read','create','update','delete'])assert.deepEqual(schema.rls[action],{user_condition:{role:'admin'}});
});
test('anonymous writes look up no data; another or even operator account cannot use the event grant',async()=>{
 const {post,handle,counts}=fixture();
 for(const a of ['load','setup','start','finish','issue_player'])
  assert.equal((await post({action:a,event:EVENT,revision:0},null)).status,401);
 assert.deepEqual(counts,{host:0,player:0,writes:0});
 for(const principal of ['operator-auth','other-auth']){
  const wrong=await post({action:'load',event:EVENT},principal);
  const missing=await post({action:'load',event:'f'.repeat(32)},principal);
  assert.equal(wrong.status,404);
  assert.deepEqual(await wrong.json(),await missing.json());
 }
 assert.equal((await post({action:'load',event:OTHER})).status,404);
 assert.equal((await handle(new Request('https://localhost/api/socialPilot'))).status,405);
 assert.equal((await post({action:'player',token:''},null)).status,404);
 assert.equal((await post({action:'player',token:'f'.repeat(48)},null)).status,404);
 assert.equal(counts.writes,0);
});
test('one setup per revision, bounded input, and no editable player projection',async()=>{
 const {rows,post,counts}=fixture();
 const call=(action,body={})=>post({action,event:EVENT,...body});
 const setup=await Promise.all([1,2].map(()=>call('setup',{revision:0,settings:DEFAULT_SOCIAL})));
 assert.deepEqual(setup.map(x=>x.status).sort(),[200,409]);
 assert.equal(counts.writes,1);
 let snapshot=await setup.find(r=>r.status===200).json();
 assert.equal(snapshot.state.rounds.length,5);
 assert.equal(snapshot.revision,1);
 const issuance=await call('issue_player',{revision:1});const link=await issuance.json();
 assert.equal(issuance.status,200);
 assert.equal(await hashPlayerToken(link.playerToken),rows[0].player_hash);
 assert.equal(JSON.stringify(rows).includes(link.playerToken),false);
 const publicResponse=await post({action:'player',token:link.playerToken},null);
 const board=(await publicResponse.json()).board;
 assert.equal(publicResponse.status,200);
 assert.match(publicResponse.headers.get('cache-control'),/no-store/);
 assert.equal(board.players.length,10);
 assert.equal(board.waves.length,5);
 assert.doesNotMatch(JSON.stringify(board),/account-a|host_|revision|(?:0123456789abcdef){2}/);
 assert.equal((await post({action:'setup',token:link.playerToken,event:EVENT,revision:2},null)).status,401);
 assert.equal((await call('start',{revision:2,minutes:{}})).status,422);
 snapshot=await (await call('start',{revision:2,minutes:8})).json();
 assert.equal(snapshot.state.current.minutes,8);
 assert.equal((await call('finish',{revision:3,scores:{invalid:{a:8,b:2}}})).status,422);
 for(let i=0;i<7;i++){
  const wave=snapshot.state.waves[snapshot.state.index];
  const scores=Object.fromEntries(wave.courts.map(m=>[m.id,{a:8,b:i===0?8:4,serving:'B'}]));
  const save=await call('finish',{revision:snapshot.revision,scores});
  assert.equal(save.status,200);
  snapshot=await save.json();
  if(!snapshot.state.done){
   const start=await call('start',{revision:snapshot.revision,minutes:10});
   assert.equal(start.status,200);
   snapshot=await start.json();
  }
 }
 const latest=(await (await post({action:'player',token:link.playerToken},null)).json()).board;
 assert.equal(latest.medals.length,3);
 assert.deepEqual(latest.waves[0].courts[0].result,{scoreA:8,scoreB:8,winner:'B',method:'timed_serving_tiebreak'});
 assert.equal(rows[1].revision,0);
});
test('player rotation, revocation and expiry deny future reads and edits',async()=>{
 const {post,rows,advance}=fixture();
 const call=(action,body={})=>post({action,event:EVENT,...body});
 await call('setup',{revision:0,settings:DEFAULT_SOCIAL});
 const first=(await (await call('issue_player',{revision:1})).json()).playerToken;
 const next=(await (await call('issue_player',{revision:2})).json()).playerToken;
 const read=token=>post({action:'player',token},null);
 assert.notEqual(first,next);
 assert.equal((await read(first)).status,404);
 assert.equal((await read(next)).status,200);
 rows[0].revoked=true;
 assert.equal((await read(next)).status,404);
 assert.equal((await call('load')).status,404);
 rows[0].revoked=false;
 advance(7200000);
 assert.equal((await read(next)).status,404);
 assert.equal((await call('start',{revision:3,minutes:10})).status,404);
});
