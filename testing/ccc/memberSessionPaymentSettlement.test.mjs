import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSessionPaymentSettlement} from '../../base44/shared/memberSessionPaymentSettlement.mjs';

const scope={tenantId:'tenant',clubId:'club',mode:'yellow'};
function fixture(){
 const p={...scope,id:'payment',personId:'member',sessionId:'session',status:'pending',amountMinor:550,
  currency:'EUR',paymentOperationId:'accept',provider:'sumup',providerCheckoutId:'checkout',checkoutReference:'reference',merchantAccountId:'merchant'};
 const s={...scope,id:'session',capacity:1,feeMinor:550,currency:'EUR',holdMs:50,startsAt:100,
  eligiblePersonIds:['member'],rows:{member:{personId:'member',status:'payment_due',expiresAt:50,acceptOperationId:'accept'}},
  outbox:[],queueSequence:0,processed:[],revision:2,updatedAt:10};
 const a={...scope,provider:'sumup',merchantAccountId:'merchant',credentialSecretName:'TEST_ONLY'};
 const provider={provider:'sumup',normalizedStatus:'paid',merchantAccountId:'merchant',transactionId:'transaction',
  raw:{id:'checkout',merchant_code:'merchant',amount:5.5,currency:'EUR',checkout_reference:'reference'}};
 const state={p,s,a,provider,providerCalls:0,commits:0,allowWrite:true,now:20};
 state.settle=createMemberSessionPaymentSettlement({clock:()=>state.now,loadCheckout:async()=>({payment:p,session:s}),
  resolveAccount:async()=>a,retrievePayment:async(...args)=>{assert.deepEqual(args,['sumup','checkout',a]);state.providerCalls++;return provider},
  commit:async(_,saved,next,id)=>{assert.equal(saved.session.revision,2);assert.equal(id,'transaction');
   state.commits++;state.next=next;return state.allowWrite;}});
 return state;
}
test('verified SumUp checkout confirms the correct booking and queues one receipt',async()=>{
 const f=fixture();
 assert.deepEqual(await f.settle(scope,'payment'),{status:'booking_confirmed'});
 assert.equal(f.next.rows.member.status,'confirmed');
 assert.equal(f.next.outbox.filter(n=>n.kind==='booking_confirmation').length,1);
});
test('wrong provider account, checkout, reference, amount or currency never changes the booking',async()=>{
 for(const bad of [
  f=>f.a.clubId='wrong',f=>f.p.sessionId='wrong',f=>f.provider.raw.id='wrong',f=>f.provider.raw.checkout_reference='wrong',
  f=>f.provider.raw.merchant_code='wrong',f=>f.provider.raw.amount=5.51,f=>f.provider.raw.currency='GBP',
  f=>f.provider.transactionId='',f=>f.provider.normalizedStatus='failed'
 ]){
  const f=fixture();bad(f);
  assert.deepEqual(await f.settle(scope,'payment'),{status:'review_required'});
  assert.equal(f.commits,0);
 }
});
test('late and cancelled checkouts remain under review, never generate a booked receipt',async()=>{
 for(const change of [f=>{f.now=55},f=>{f.s.rows.member.cancelRequested=true},f=>{f.now=101}]){
  const f=fixture();change(f);
  assert.deepEqual(await f.settle(scope,'payment'),{status:'payment_review'});
  assert.ok(!f.next.outbox.some(n=>n.kind==='booking_confirmation'));
 }
});
test('pending, duplicate and competing callbacks do not claim a new confirmation',async()=>{
 const pending=fixture();pending.provider.normalizedStatus='pending';
 assert.deepEqual(await pending.settle(scope,'payment'),{status:'pending'});
 assert.equal(pending.commits,0);
 const duplicate=fixture();
 duplicate.p.status='paid';duplicate.p.providerTransactionId='transaction';duplicate.s.rows.member.paymentReference='transaction';
 assert.deepEqual(await duplicate.settle(scope,'payment'),{status:'already_recorded'});
 assert.equal(duplicate.providerCalls,0);
 const race=fixture();race.allowWrite=false;
 assert.deepEqual(await race.settle(scope,'payment'),{status:'retry_read'});
});
