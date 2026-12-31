import {PILOT,loadPilotPlayerLinks} from './playerPreflight.ts';
import {strict as assert} from 'node:assert';
const admin={email:PILOT[0].email,role:'admin'};
function fixture(override:any={}) {
 const users=PILOT.map((p,i)=>({id:'u'+i,email:p.email}));
 const links=users.map((u,i)=>({id:'l'+i,owner_user_id:u.id,dupr_id:'ID000'+i,status:'connected',encrypted_token_pair:'synthetic'}));
 let reads=0;
 const b={asServiceRole:{entities:{User:{filter:async()=>{reads++;return override.users||users}},DuprPlayerUatLink:{filter:async()=>{reads++;return override.links||links}}}}};
 return {b,users,links,reads:()=>reads};
}
Deno.test('pilot uses four distinct player-owned links in fixed order',async()=>{const f=fixture();const r=await loadPilotPlayerLinks(f.b,admin);assert.deepEqual(r?.map(x=>x.slot),PILOT.map(x=>x.slot));assert.equal(r?.length,4);assert.equal(f.reads(),2)});
Deno.test('other admins and ordinary users cannot read pilot links',async()=>{const f=fixture();assert.equal(await loadPilotPlayerLinks(f.b,{email:'other@example.com',role:'admin'}),null);assert.equal(await loadPilotPlayerLinks(f.b,{...admin,role:'user'}),null);assert.equal(f.reads(),0)});
Deno.test('missing, duplicate and cross-owner links rejected',async()=>{const f=fixture();await assert.rejects(()=>loadPilotPlayerLinks(fixture({links:f.links.slice(0,3)}).b,admin));await assert.rejects(()=>loadPilotPlayerLinks(fixture({links:[...f.links.slice(0,3),{...f.links[3],owner_user_id:'u0'}]}).b,admin));await assert.rejects(()=>loadPilotPlayerLinks(fixture({links:f.links.map((x,i)=>i===3?{...x,dupr_id:f.links[0].dupr_id}:x)}).b,admin))});
