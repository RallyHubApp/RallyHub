import {strict as assert} from 'node:assert';
import {handlePlayerUat} from './playerUat.ts';
import {unsealTokens} from './uatCore.ts';
function setup(eligible=true){
 const rows:any[]=[],calls:string[]=[];
 const table={filter:async(q:any)=>rows.filter(r=>Object.entries(q).every(([k,v])=>r[k]===v)),
  create:async(v:any)=>{const r={...v,id:'link1'};rows.push(r);return r;},
  update:async(id:string,v:any)=>Object.assign(rows.find(r=>r.id===id),v)};
 const b:any={asServiceRole:{entities:{DuprPlayerUatLink:table}}};
 const deps:any={secret:()=> 'synthetic-test-secret-12345',partner:async()=> 'synthetic-partner',
  request:async(url:string,opts:any)=>{
   calls.push(url);
   if(url.endsWith('/public/user/info'))return {status:'SUCCESS',results:[{duprId:'ABC123',fullName:'Test Player'}]};
   if(url.endsWith('/subscription/active'))return {status:'SUCCESS',result:{subscriptions:[{entitlements:{tournaments:eligible?['BASIC_L1']:[]}}]}};
   if(url.endsWith('/subscribe/webhook-event'))return {status:'SUCCESS'};
   throw Error('Unexpected request');
  }};
 const call=async(action:string,body:any={},user:any={id:'u1'})=>{
  const r=await handlePlayerUat(action,body,b,user,deps);return {status:r!.status,body:await r!.json()};
 };
 return {rows,calls,b,deps,call};
}
Deno.test('player-owned SSO verifies identity and entitlement, encrypts tokens and subscribes without exposing secrets',async()=>{
 const x=setup(),r=await x.call('uat_player_connect',{accessToken:'test-access',refreshToken:'test-refresh',duprId:'FORGED'});
 assert.equal(r.status,200);assert.equal(r.body.duprId,'ABC123');assert.equal(r.body.eligible,true);
 assert.equal(JSON.stringify(r.body).includes('test-access'),false);
 assert.deepEqual(await unsealTokens(x.rows[0].encrypted_token_pair,x.deps.secret()),{accessToken:'test-access',refreshToken:'test-refresh'});
 assert.equal((await x.call('uat_player_subscribe')).body.subscribed,true);
 assert.equal((await x.call('uat_player_subscribe')).body.subscribed,true);assert.equal(x.calls.filter(u=>u.endsWith('/subscribe/webhook-event')).length,1);
 assert.equal((await x.call('uat_player_status',{}, {id:'other'})).body.connected,false);
 assert.equal((await x.call('uat_player_connect',{accessToken:'other',refreshToken:'other'},{id:'u2'})).status,409);
});
Deno.test('ineligible accounts remain visibly ineligible and malformed tokens never call provider',async()=>{
 const x=setup(false);assert.equal((await x.call('uat_player_connect',{accessToken:'',refreshToken:''})).status,400);assert.equal(x.calls.length,0);
 const r=await x.call('uat_player_connect',{accessToken:'a',refreshToken:'b'});assert.equal(r.body.eligible,false);
});
