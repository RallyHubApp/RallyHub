import {strict as assert} from 'node:assert';
import {handlePlayerUat,publicPlayerLink,acceptsPlayerTokens} from './playerUat.ts';
Deno.test('player output never exposes tokens or unverified links',()=>{
 const data=publicPlayerLink({status:'connected',dupr_id:'ABC123',verified_at:'now',
  encrypted_token_pair:'secret',webhook_subscribed:true,rating_snapshot_json:'{"singles":3.2,"doubles":null}'});
 assert.equal(data.connected,true);assert.equal((data as any).encrypted_token_pair,undefined);
 assert.equal((data as any).singles,3.2);assert.deepEqual(publicPlayerLink({status:'revoked'}),{connected:false});
 assert(!acceptsPlayerTokens({accessToken:'x'}));assert(!acceptsPlayerTokens({accessToken:'x'.repeat(8001),refreshToken:'y'}));
});
Deno.test('player status requires auth and queries only the current owner',async()=>{
 const queries:any[]=[];
 const b={asServiceRole:{entities:{DuprPlayerUatLink:{filter:async(q:any)=>{queries.push(q);return []}}}}};
 const denied=await handlePlayerUat('uat_player_status',{},b,null);
 assert.equal(denied?.status,401);assert.equal(queries.length,0);
 const res=await handlePlayerUat('uat_player_status',{owner_user_id:'other'},b,{id:'self'});
 assert.deepEqual(queries,[{owner_user_id:'self'}]);
 assert.deepEqual(await res?.json(),{success:true,environment:'uat',connected:false});
});
Deno.test('duplicate links and malformed tokens fail before provider calls',async()=>{
 const dup={asServiceRole:{entities:{DuprPlayerUatLink:{filter:async()=>[{id:'1'},{id:'2'}]}}}};
 assert.equal((await handlePlayerUat('uat_player_status',{},dup,{id:'self'}))?.status,409);
 const empty={asServiceRole:{entities:{DuprPlayerUatLink:{filter:async()=>[]}}}};
 assert.equal((await handlePlayerUat('uat_player_connect',{accessToken:'x'},empty,{id:'self'}))?.status,400);
});
