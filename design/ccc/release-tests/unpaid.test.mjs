import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSessionTransactionalStore} from '../../../base44/shared/memberSessionTransactionalStore.mjs';
import {createMemberSessionIsolatedGateway} from '../../../base44/shared/memberSessionIsolatedGateway.mjs';
import {createMemberSessionCheckout} from '../../../base44/shared/memberSessionCheckout.mjs';
import {createAuthoritativeMemberSessionPaymentSettlement} from '../../../base44/shared/memberSessionPaymentSettlement.mjs';
const scope={tenantId:'tenant',clubId:'club',rehearsalId:'private',season:'2027',mode:'yellow'};
const scoped={tenant_id:'tenant',club_id:'club'};
const merchant={...scope,provider:'sumup',merchantAccountId:'merchant',credentialSecretName:'TEST_ONLY'};
const personIds=['a','b','c'];
const seed={accounts:{host:{role:'host',active:true,canManageBookings:true},...Object.fromEntries(personIds.map(id=>[id,{role:'member',active:true}]))},
 groups:[{...scope,id:'group',active:true,personIds}],
 sessions:[{...scope,id:'s1',active:true,status:'registration_open',title:'Private example',hostUserId:'host',invitationGroupId:'group',startsAt:400,capacity:1,feeMinor:550,currency:'EUR',holdMs:80,updatedAt:10,revision:1,queueSequence:0,outbox:[],processed:[],rows:Object.fromEntries(personIds.map(id=>[id,{personId:id,status:'invited'}]))}],
 merchant,members:Object.fromEntries(personIds.map(id=>[id,{
 access:{...scoped,id:'access-'+id,user_id:id,person_id:id,status:'active',permission_bundle:'member',relationship_type:'member'},
 person:{id,tenant_id:'tenant',linked_user_id:id,full_name:'Rehearsal '+id},
 membership:{...scoped,id:'membership-'+id,person_id:id,membership_season:'2027',membership_status:'paid_active',relationship_type:'member'},
 }]))};
function platform({failCreate=false}={}){
 let state=null, now=20, writes=0, calls=0, serial=0;
 const raw={read:()=>structuredClone(state),transact:(_,f)=>{const r=f(structuredClone(state));if(r.next){state=r.next;writes++}return r.value}};
 const clock=()=>now;
 const store=createMemberSessionTransactionalStore(raw,{clock,uuid:()=> 'pay-'+(++serial)});
 store.initialize(scope,seed);
 const startCheckout=createMemberSessionCheckout({repository:store.checkoutRepository,resolveAccount:store.resolveAccount,
   trustedReturnOrigin:'https://yellow.example.test',redirectUrl:'https://yellow.example.test/app/play',clock,
   makeReference:()=> 'stable-reference',lookupByReference:async()=>[],
   createCheckout:async request=>{calls++;if(failCreate)throw Error('timeout');return {provider:'sumup',reference:request.reference,merchantAccountId:'merchant',providerStatus:'PENDING',checkoutUrl:'https://checkout.sumup.com/pay/private-token',checkoutId:'checkout-id'};}});
 const route=createMemberSessionIsolatedGateway({scope,store,clock,startCheckout,authenticate:async r=>({authenticated:true,accountId:r.headers.get('x-test-account'),tenantId:'tenant',clubId:'club'})});
 const call=async(id,body)=>{const r=await route(new Request('https://yellow.example.test/bookings',{method:'POST',headers:{'x-test-account':id},body:JSON.stringify(body)}));return {status:r.status,...await r.json()}};
 const respond=(id,type,revision,operationId)=>call(id,{action:'respond',id:'s1',type,revision,operationId});
 const advance=v=>now=v;
 return {store,call,respond,advance,clock,state:()=>structuredClone(state),writes:()=>writes,calls:()=>calls};
}
const checkout=(overrides={})=>({id:'checkout-id',checkout_reference:'stable-reference',merchant_code:'merchant',amount:5.5,currency:'EUR',status:'EXPIRED',valid_until:new Date(100).toISOString(),transactions:[],...overrides});
const attempt=(overrides={})=>({id:'tx-one',transaction_code:'TXONE',status:'FAILED',merchant_code:'merchant',amount:5.5,currency:'EUR',...overrides});
const json=body=>({ok:true,json:async()=>body});
function reader(x,body,tx=attempt(),opts={}){
 const fetchCalls=[];
 const settle=createAuthoritativeMemberSessionPaymentSettlement({loadCheckout:x.store.loadCheckout,resolveAccount:x.store.resolveAccount,commit:x.store.commitSettlement,commitUnpaid:x.store.commitUnpaidSettlement,clock:x.clock,
 readSecret:async()=> 'synthetic-only',fetchImpl:async(url,params)=>{fetchCalls.push(url.toString());assert.equal(params.redirect,'error');assert.equal(params.method,'GET');if(url.toString().includes('/checkouts/'))return json(body);return json(tx)},...opts});
 return {settle,fetchCalls};
}
async function hold(x,create=true){
 assert.equal((await x.respond('a','accept',1,'accept-a')).status,200);
 assert.equal((await x.respond('b','accept',2,'accept-b')).status,200);
 if(create)await x.call('a',{action:'checkout',id:'s1',revision:3});
}
const find=(x,id)=>x.state().sessions[0].rows[id];
test('abandoned no-claim checkout frees seat only after expiry and promotes FIFO',async()=>{
 const x=platform();await hold(x,false);assert.equal(find(x,'b').status,'waiting');x.advance(99);
 x.store.runDueInvitations(scope);assert.equal(find(x,'a').status,'payment_due');x.advance(100);
 x.store.runDueInvitations(scope);assert.equal(find(x,'a').status,'expired');assert.equal(find(x,'b').status,'offered');assert.equal(x.calls(),0);
 const notice=x.state().sessions[0].outbox.filter(n=>n.kind==='waitlist_place_available');assert.equal(notice.length,1);assert.equal(notice[0].personId,'b');
});
test('member cancels before any checkout claim, scheduler releases safely',async()=>{
 const x=platform();await hold(x,false);assert.equal((await x.respond('a','cancel',3,'cancel-a')).status,200);
 x.advance(21);x.store.runDueInvitations(scope);assert.equal(find(x,'a').status,'cancelled');assert.equal(find(x,'b').status,'offered');
});
test('an uncertain provider create claim is not released without proof',async()=>{
 const x=platform({failCreate:true});await hold(x);assert.equal(x.calls(),1);x.advance(100);x.store.runDueInvitations(scope);x.store.runDueInvitations(scope);
 assert.equal(find(x,'a').status,'payment_review');assert.equal(find(x,'b').status,'waiting');assert.equal(Object.values(x.state().payments)[0].status,'creating');
});
test('authoritative terminal expired checkout releases seat, no confirmation or receipt, replay idempotent',async()=>{
 const x=platform();await hold(x);x.advance(100);
 const {settle,fetchCalls}=reader(x,checkout());assert.equal((await settle(scope,'pay-1')).status,'checkout_closed');
 assert.equal(find(x,'a').status,'expired');assert.equal(find(x,'a').paymentReceipt,undefined);assert.equal(find(x,'b').status,'offered');
 assert.equal(Object.values(x.state().payments)[0].status,'closed_unpaid');assert.equal(Object.values(x.state().payments)[0].checkoutUrl,undefined);
 const writes=x.writes();assert.equal((await settle(scope,'pay-1')).status,'checkout_closed');assert.equal(x.writes(),writes);assert.equal(fetchCalls.length,1);
});
test('expired checkout with terminal failed attempt requires authoritative matching transaction',async()=>{
 const x=platform();await hold(x);x.advance(100);const {settle,fetchCalls}=reader(x,checkout({transactions:[attempt()]}));
 assert.equal((await settle(scope,'pay-1')).status,'checkout_closed');assert.equal(fetchCalls.length,2);
});
for(const [name,body,tx] of [
 ['failed checkout is nonterminal',checkout({status:'FAILED'}),attempt()],
 ['pending checkout past expiry is nonterminal',checkout({status:'PENDING'}),attempt()],
 ['missing attempt history',checkout({transactions:undefined}),attempt()],
 ['mismatched expiry',checkout({valid_until:new Date(110).toISOString()}),attempt()],
 ['wrong reference',checkout({checkout_reference:'wrong'}),attempt()],
 ['wrong merchant',checkout({merchant_code:'wrong'}),attempt()],
 ['wrong amount',checkout({amount:1}),attempt()],
 ['successful transaction cannot close unpaid',checkout({transactions:[attempt({status:'SUCCESSFUL'})]}),attempt({status:'SUCCESSFUL'})],
 ['pending transaction cannot close unpaid',checkout({transactions:[attempt({status:'PENDING'})]}),attempt({status:'PENDING'})],
 ['refunded transaction cannot close unpaid',checkout({transactions:[attempt({status:'REFUNDED'})]}),attempt({status:'REFUNDED'})],
 ['authoritative detail disagrees',checkout({transactions:[attempt()]}),attempt({status:'SUCCESSFUL'})],
 ['prior successful event incompatible',checkout({transactions:[attempt()]}),attempt({events:[{status:'SUCCESSFUL'}]})],
 ['checkout top-level transaction reference incompatible',checkout({transaction_id:'tx-one'}),attempt()],
 ['duplicate attempt records',checkout({transactions:[attempt(),attempt()]}),attempt()],
 ]){
 test(name,async()=>{const x=platform();await hold(x);x.advance(100);const {settle}=reader(x,body,tx);const before=x.state();const result=await settle(scope,'pay-1');assert.ok(['review_required','pending'].includes(result.status));assert.deepEqual(x.state(),before);assert.equal(find(x,'b').status,'waiting')});
}
test('expired proof before hold deadline does not release',async()=>{
 const x=platform();await hold(x);x.advance(99);assert.equal((await reader(x,checkout()).settle(scope,'pay-1')).status,'review_required');assert.equal(find(x,'b').status,'waiting');
});
test('unpaid commit stale race fails closed, no premature offer',async()=>{
 const x=platform();await hold(x);x.advance(100);
 const {settle}=reader(x,checkout(),attempt(),{commitUnpaid:async(scope,saved,next)=>{x.store.runDueInvitations(scope);return x.store.commitUnpaidSettlement(scope,saved,next)}});
 assert.equal((await settle(scope,'pay-1')).status,'retry_read');assert.equal(find(x,'a').status,'payment_review');assert.equal(find(x,'b').status,'waiting');
 assert.equal((await reader(x,checkout()).settle(scope,'pay-1')).status,'checkout_closed');assert.equal(find(x,'b').status,'offered');
});
test('actual verified payment path remains paid, never released as unpaid',async()=>{
 const x=platform();await hold(x);x.advance(50);
 const paid=attempt({status:'SUCCESSFUL',simple_status:'SUCCESSFUL'});const c=checkout({status:'PAID',transactions:[paid],transaction_id:paid.id,transaction_code:paid.transaction_code});
 assert.equal((await reader(x,c,paid).settle(scope,'pay-1')).status,'booking_confirmed');assert.equal(find(x,'a').status,'confirmed');assert.equal(find(x,'a').paymentReceipt.amountMinor,550);
 x.advance(100);assert.equal((await reader(x,checkout()).settle(scope,'pay-1')).status,'already_recorded');assert.equal(find(x,'a').status,'confirmed');assert.equal(find(x,'b').status,'waiting');
});
