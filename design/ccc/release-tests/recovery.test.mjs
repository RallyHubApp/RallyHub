import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSessionPrivateRoom,PAID_REHEARSAL_SCOPE as scope,PAID_REHEARSAL_ACCOUNT as account} from '../../../base44/shared/memberSessionPrivateRoom.mjs';
import {createYellowPaidSessionProvider} from '../../../design/ccc/hosted/yellowPaidSessionProvider.mjs';
const service={type:'service'},auth=userId=>({type:'authenticated',userId});
const id='s1',personIds=['a','b'];
const scoped={tenant_id:scope.tenantId,club_id:scope.clubId};
const seed={accounts:{host:{role:'host',active:true,canManageBookings:true},...Object.fromEntries(personIds.map(id=>[id,{role:'member',active:true}]))},
 groups:[{...scope,id:'group',active:true,personIds}],
 sessions:[{...scope,id,active:true,status:'registration_open',title:'Private example',hostUserId:'host',invitationGroupId:'group',startsAt:400,capacity:1,feeMinor:550,currency:'EUR',holdMs:80,updatedAt:10,revision:0,queueSequence:0,outbox:[],processed:[],rows:Object.fromEntries(personIds.map(id=>[id,{personId:id,status:'invited'}]))}],merchant:account,
 members:Object.fromEntries(personIds.map(id=>[id,{access:{...scoped,id:'access-'+id,user_id:id,person_id:id,status:'active',permission_bundle:'member',relationship_type:'member'},person:{id,tenant_id:scope.tenantId,linked_user_id:id,full_name:'Rehearsal '+id},membership:{...scoped,id:'membership-'+id,person_id:id,membership_season:scope.season,membership_status:'paid_active',relationship_type:'member'}}]))};
const json=body=>({ok:true,json:async()=>body});
async function setup({listOverride,detailOverride,detailStatus='EXPIRED'}={}){
 let state=null,now=20,posts=0,lookups=0,gets=0,ref=null;
 const room=createMemberSessionPrivateRoom({scope,clock:()=>now,paidRehearsal:true,storage:{get:async()=>structuredClone(state),put:async(k,s)=>{state=structuredClone(s)}}});
 assert.equal((await room.initialize(seed,service)).status,200);
 const actor=Object.fromEntries(['checkoutContext','claimCheckout','recordCheckout','paymentContext','recoverDiscoveredCheckout','settleProviderProof'].map(m=>[m,args=>room[m](args,service)]));
 const raw=()=>({id:'checkout-id',checkout_reference:ref,merchant_code:account.merchantAccountId,amount:5.5,currency:'EUR',status:detailStatus,valid_until:new Date(100).toISOString(),transactions:[]});
 const fetchImpl=async(url,params)=>{
  const u=new URL(url);
  if(params.method==='POST'){posts++;ref=JSON.parse(params.body).checkout_reference;throw Error('lost response after provider creation')}
  if(u.pathname==='/v0.1/checkouts'){lookups++;assert.equal(u.searchParams.get('checkout_reference'),ref);return json(listOverride?listOverride(raw()):[raw()])}
  if(u.pathname==='/v0.1/checkouts/checkout-id'){gets++;return json(detailOverride?detailOverride(raw()):raw())}
  throw Error('unexpected provider call');
 };
 const provider=verifiedUserId=>createYellowPaidSessionProvider({actor,verifiedUserId,readSecret:async()=> 'synthetic-only',fetchImpl,returnOrigin:'https://yellow.example.test',clock:()=>now});
 assert.equal((await room.run({action:'respond',id,type:'accept',revision:0,operationId:'op-a'},auth('a'))).status,200);
 assert.equal((await room.run({action:'respond',id,type:'accept',revision:1,operationId:'op-b'},auth('b'))).status,200);
 assert.equal((await provider('a').prepare(id,2)).status,'review_required');assert.equal(posts,1);
 return {room,provider,advance:v=>now=v,state:()=>structuredClone(state),calls:()=>({posts,lookups,gets}),raw};
}
test('lost provider creation response: exact reference recovery after expiry, one POST ever and FIFO',async()=>{
 const x=await setup();assert.equal((await x.provider('a').reconcile(id)).status,'review_required');assert.deepEqual(x.calls(),{posts:1,lookups:0,gets:0});x.advance(100);
 assert.equal((await x.provider('a').reconcile(id)).status,'checkout_closed');
 assert.equal(x.state().sessions[0].rows.a.status,'expired');assert.equal(x.state().sessions[0].rows.b.status,'offered');
 assert.equal(Object.values(x.state().payments)[0].status,'closed_unpaid');assert.equal(Object.values(x.state().payments)[0].checkoutUrl,undefined);
 assert.deepEqual(x.calls(),{posts:1,lookups:1,gets:1});assert.equal((await x.provider('a').reconcile(id)).status,'checkout_closed');assert.deepEqual(x.calls(),{posts:1,lookups:1,gets:1});
});
test('wrong member cannot recover another member checkout',async()=>{
 const x=await setup();x.advance(100);assert.equal((await x.provider('b').reconcile(id)).status,'review_required');assert.deepEqual(x.calls(),{posts:1,lookups:0,gets:0});
 assert.equal(await x.room.recoverDiscoveredCheckout({verifiedUserId:'a',sessionId:id,proof:{recordId:Object.values(x.state().payments)[0].id}},auth('a')),null);
});
for(const [name,override] of [
 ['zero lookup rows',()=>[]],['duplicate lookup rows',r=>[r,r]],
 ['wrong reference',r=>[{...r,checkout_reference:'other'}]],['wrong merchant',r=>[{...r,merchant_code:'other'}]],
 ['wrong amount',r=>[{...r,amount:0.01}]],['wrong currency',r=>[{...r,currency:'GBP'}]]
]){
 test(name,async()=>{const x=await setup({listOverride:override});x.advance(100);assert.equal((await x.provider('a').reconcile(id)).status,'review_required');assert.equal(Object.values(x.state().payments)[0].status,'creating');assert.equal(x.state().sessions[0].rows.b.status,'waiting');assert.equal(x.calls().posts,1);assert.equal(x.calls().gets,0)});
}
test('recovered pending provider status does not release seat',async()=>{
 const x=await setup({detailStatus:'PENDING'});x.advance(100);assert.equal((await x.provider('a').reconcile(id)).status,'pending');
 assert.equal(x.state().sessions[0].rows.b.status,'waiting');assert.equal(Object.values(x.state().payments)[0].providerCheckoutId,'checkout-id');
});
test('provider detail changes to incompatible checkout after discovery; keep seat protected',async()=>{
 const x=await setup({detailOverride:r=>({...r,amount:0.01})});x.advance(100);assert.equal((await x.provider('a').reconcile(id)).status,'review_required');
 assert.equal(x.state().sessions[0].rows.b.status,'waiting');assert.equal(Object.values(x.state().payments)[0].status,'pending');
});
