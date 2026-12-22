import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSessionPrivateRoom} from '../../base44/shared/memberSessionPrivateRoom.mjs';

const scope={tenantId:'tenant',clubId:'club',rehearsalId:'private',season:'2027',mode:'yellow'};
const scoped={tenant_id:'tenant',club_id:'club'};
const service={type:'service'};
const auth=userId=>({type:'authenticated',userId});
const id='s1';
const seed={accounts:{a:{active:true,role:'member'},b:{active:true,role:'member'},host:{active:true,role:'host'}},
 groups:[{...scope,id:'group',active:true,personIds:['a','b']}],
 sessions:[{...scope,id,active:true,status:'registration_open',title:'Private Monday',hostUserId:'host',invitationGroupId:'group',
  startsAt:6000,capacity:1,feeMinor:0,currency:'EUR',holdMs:80,updatedAt:10,revision:0,queueSequence:0,outbox:[],processed:[],
  rows:{a:{personId:'a',status:'invited'},b:{personId:'b',status:'invited'}}}],
 members:Object.fromEntries(['a','b'].map(personId=>[personId,{
  access:{...scoped,id:'access-'+personId,user_id:personId,person_id:personId,status:'active',permission_bundle:'member',relationship_type:'member'},
  person:{id:personId,tenant_id:'tenant',linked_user_id:personId,full_name:'Practice '+personId},
  membership:{...scoped,id:'membership-'+personId,person_id:personId,membership_season:'2027',membership_status:'paid_active',relationship_type:'member'},
 }]))};
const respond=personId=>({action:'respond',id,type:'accept',revision:0,operationId:'op-'+personId});
function setup(){
 let record,delay,reject=false;
 const storage={async get(){return structuredClone(record)},async put(_key,next){
  if(delay)await delay;
  if(reject){reject=false;throw Error('write failed');}
  record=structuredClone(next);
 }};
 return {room:()=>createMemberSessionPrivateRoom({storage,scope,clock:()=>20}),pauseWith:p=>delay=p,failNext:()=>reject=true};
}
test('isolated room serializes two real requests over a delayed durable write, then reloads the one saved place',async()=>{
 const f=setup(),r=f.room();
 assert.equal((await r.initialize(seed,auth('host'))).status,403);
 assert.equal((await r.initialize(seed,service)).body.created,true);
 assert.equal((await r.initialize(seed,service)).body.created,false);
 assert.equal((await r.run(respond('a'),{type:'anonymous',userId:'a'})).status,403);
 assert.equal((await r.run({action:'host_roster',activityId:id,role:'admin'},auth('a'))).status,404);
 let release;f.pauseWith(new Promise(resolve=>release=resolve));
 const one=r.run(respond('a'),auth('a')),two=r.run(respond('b'),auth('b'));
 release();
 assert.deepEqual((await Promise.all([one,two])).map(x=>x.status),[200,409]);
 const after=f.room();
 assert.equal((await after.run({action:'host_roster',activityId:id},auth('host'))).body.roster.booked,1);
 assert.equal((await after.run({action:'checkout',id,revision:1},auth('a'))).status,503);
});
test('failed durable write never returns a booking success and retry still works',async()=>{
 const f=setup(),r=f.room();await r.initialize(seed,service);
 f.failNext();
 assert.equal((await r.run(respond('a'),auth('a'))).status,503);
 assert.equal((await f.room().run({action:'host_roster',activityId:id},auth('host'))).body.roster.booked,0);
 assert.equal((await r.run(respond('a'),auth('a'))).status,200);
});

test('paid rehearsal is pinned to synthetic merchant and separate scope; claim commits before return',async()=>{
 const {PAID_REHEARSAL_ACCOUNT,PAID_REHEARSAL_SCOPE}=await import('../../base44/shared/memberSessionPrivateRoom.mjs');
 let record,fail=false;
 const storage={async get(){return structuredClone(record)},async put(_key,next){if(fail){fail=false;throw Error('disk failed')}record=structuredClone(next)}};
 assert.throws(()=>createMemberSessionPrivateRoom({storage,scope,paidRehearsal:true}),/Incorrect paid rehearsal scope/);
 const fixture=structuredClone(seed),p=PAID_REHEARSAL_SCOPE;
 fixture.groups=fixture.groups.map(g=>({...g,...p}));
 fixture.sessions=fixture.sessions.map(s=>({...s,...p,feeMinor:550}));
 fixture.merchant={...PAID_REHEARSAL_ACCOUNT};
 for(const m of Object.values(fixture.members)){
   m.person.tenant_id=p.tenantId;
   for(const r of [m.membership,m.access]){r.tenant_id=p.tenantId;r.club_id=p.clubId;}
 }
 const room=()=>createMemberSessionPrivateRoom({storage,scope:p,clock:()=>20,paidRehearsal:true});
 let r=room();
 assert.equal((await r.initialize({...fixture,merchant:{...fixture.merchant,merchantAccountId:'live'}},service)).status,400);
 assert.equal((await r.initialize(fixture,service)).status,200);
 assert.equal((await r.run(respond('a'),auth('a'))).status,200);
 assert.equal((await r.run({action:'my_sessions'},auth('a'))).body.sessions[0].checkoutAvailable,true);
 assert.equal((await r.run({action:'checkout',id,revision:1},auth('a'))).status,503);
 assert.equal(await r.checkoutContext({verifiedUserId:'a',id,revision:1},auth('a')),null);
 assert.equal(await r.checkoutContext({verifiedUserId:'b',id,revision:1},service),null);
 const c=await r.checkoutContext({verifiedUserId:'a',id,revision:1},service);
 assert.deepEqual(Object.keys(c.session.rows),['a']);
 const {identity:i,session:s,snapshotMark}=c;
 const guard={accountId:'a',actorMark:i.actorMark,accessMark:i.accessMark,masterMark:i.masterMark,snapshotMark,sessionRevision:s.revision};
 const intent={...p,provider:'sumup',merchantAccountId:fixture.merchant.merchantAccountId,amountMinor:550,currency:'EUR',sessionId:id,personId:'a',paymentOperationId:s.rows.a.acceptOperationId,holdUntil:s.rows.a.expiresAt,checkoutReference:'test-claim'};
 assert.equal(await r.claimCheckout({verifiedUserId:'b',guard,intent},service),null);
 fail=true;assert.equal(await r.claimCheckout({verifiedUserId:'a',guard,intent},service),null);
 assert.equal(Object.keys(record.payments).length,0);
 const claimed=await r.claimCheckout({verifiedUserId:'a',guard,intent},service);
 assert.equal(claimed.outcome,'claimed');
 assert.equal(Object.keys(record.payments).length,1);
 r=room();const c2=await r.checkoutContext({verifiedUserId:'a',id,revision:1},service);
 const guard2={...guard,actorMark:c2.identity.actorMark,accessMark:c2.identity.accessMark,masterMark:c2.identity.masterMark,snapshotMark:c2.snapshotMark};
 const repeat=await r.claimCheckout({verifiedUserId:'a',guard:guard2,intent:{...intent,checkoutReference:'other'}},service);
 assert.equal(repeat.outcome,'existing');assert.equal(repeat.payment.id,claimed.payment.id);
 const checkout={providerCheckoutId:'test-provider',checkoutUrl:'https://checkout.sumup.com/pay/test',providerStatus:'PENDING'};
 assert.equal(await r.recordCheckout({verifiedUserId:'b',guard,saved:claimed.payment,checkout},service),null);
 assert.deepEqual(await r.recordCheckout({verifiedUserId:'a',guard,saved:claimed.payment,checkout},service),{saved:true,canExpose:true});
 assert.equal(Object.values(record.payments)[0].providerCheckoutId,'test-provider');
 // Actual persisted payment can be reconciled only via server-owned RPC.
 const proof={provider:'sumup',merchantAccountId:fixture.merchant.merchantAccountId,normalizedStatus:'paid',transactionId:'synthetic-verified',
  raw:{id:'test-provider',merchant_code:fixture.merchant.merchantAccountId,checkout_reference:'test-claim',amount:5.5,currency:'EUR'}};
 assert.equal(await r.paymentContext({verifiedUserId:'a',sessionId:id},auth('a')),null);
 assert.equal(await r.paymentContext({verifiedUserId:'b',sessionId:id},service),null);
 assert.equal((await r.paymentContext({verifiedUserId:'a',sessionId:id},service)).paymentRecordId,claimed.payment.id);
 const request={verifiedUserId:'a',sessionId:id,paymentRecordId:claimed.payment.id,proof};
 assert.equal((await r.settleProviderProof(request,auth('a'))).status,'review_required');
 assert.equal((await r.settleProviderProof({...request,verifiedUserId:'b'},service)).status,'review_required');
 assert.equal((await r.settleProviderProof({...request,proof:{...proof,raw:{...proof.raw,amount:0.01}}},service)).status,'review_required');
 assert.equal((await r.run({action:'my_sessions'},auth('a'))).body.sessions[0].status,'payment_due');
 fail=true;assert.equal((await r.settleProviderProof(request,service)).status,'review_required');
 assert.equal((await room().run({action:'my_sessions'},auth('a'))).body.sessions[0].status,'payment_due');
 assert.equal((await room().settleProviderProof(request,service)).status,'booking_confirmed');
 assert.equal((await room().settleProviderProof(request,service)).status,'already_recorded');
 const saved=(await room().run({action:'my_sessions'},auth('a'))).body.sessions[0];
 assert.equal(saved.status,'confirmed');assert.equal(saved.paid,true);
 assert.equal(saved.paymentReceipt.amountMinor,550);
 assert.equal((await room().run({action:'my_sessions'},auth('b'))).body.sessions[0].paid,false);

});
