import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSessionCheckout,createSumUpReferenceLookup,createSumUpMemberCheckoutTransport} from '../../base44/shared/memberSessionCheckout.mjs';
import {createMemberSessionPaymentSettlement} from '../../base44/shared/memberSessionPaymentSettlement.mjs';

const scope={tenantId:'tenant',clubId:'club',rehearsalId:'private',mode:'yellow'};
const hostUrl='https://checkout.sumup.com/pay/private-token';
const raw={id:'checkout',checkout_reference:'test-reference',merchant_code:'merchant',amount:5.5,currency:'EUR',status:'PENDING',hosted_checkout_url:hostUrl,valid_until:new Date(100).toISOString()};
function setup(){
 const f={now:20,account:{...scope,provider:'sumup',merchantAccountId:'merchant',credentialSecretName:'TEST_ONLY'},
  creations:0,lookups:0,referenceCalls:0,recorded:0,reply:null,canExpose:true,skew:false,fail:false};
 const identity={scope,personId:'member',accountId:'user',actorMark:'actor',accessMark:'access',masterMark:'member'};
 const session={...scope,id:'session',revision:4,startsAt:500,feeMinor:550,currency:'EUR',capacity:1,holdMs:80,updatedAt:10,
  eligiblePersonIds:['member'],rows:{member:{personId:'member',status:'payment_due',expiresAt:100,acceptOperationId:'accept'}},
  outbox:[],queueSequence:0,processed:[]};
 const port={purpose:'private-yellow-member-checkouts',
  claim:async(s,guards,intent)=>{
   assert.deepEqual(s,scope);
   assert.deepEqual(guards,{accountId:'user',actorMark:'actor',accessMark:'access',masterMark:'member',snapshotMark:'bundle',sessionRevision:4});
   if(f.skew)return null;
   if(f.payment)return {outcome:'existing',payment:{...f.payment}};
   f.payment={...intent,id:'record',status:'creating'};
   return {outcome:'claimed',payment:{...f.payment}};
  },
  recordProviderCheckout:async(s,_guards,expected,checkout)=>{
   assert.deepEqual(s,scope);assert.equal(expected.checkoutReference,f.payment.checkoutReference);
   f.recorded++;f.payment={...f.payment,...checkout,status:'pending'};
   return {saved:true,canExpose:f.canExpose};
  }
 };
 const start=createMemberSessionCheckout({repository:port,resolveAccount:async()=>f.account,
  trustedReturnOrigin:'https://yellow.example.test',redirectUrl:'https://yellow.example.test/app/play',
  clock:()=>f.now,makeReference:()=>++f.referenceCalls===1?'test-reference':'unused-reference',
  createCheckout:async c=>{
   assert.equal(f.payment.status,'creating');assert.equal(c.reference,f.payment.checkoutReference);
   assert.equal(c.amount,5.5);assert.equal(c.holdUntil,100);assert.equal(c.account.credentialSecretName,'TEST_ONLY');
   f.creations++;if(f.gate)await f.gate;
   if(f.fail)throw Error('response lost');
   return {provider:'sumup',checkoutId:'checkout',checkoutUrl:f.link??hostUrl,reference:c.reference,
    providerStatus:'PENDING',merchantAccountId:'merchant'};
  },
  lookupByReference:async(a,reference)=>{
   assert.equal(a.merchantAccountId,'merchant');assert.equal(reference,'test-reference');f.lookups++;
   return f.reply??[];
  }});
 Object.assign(f,{identity,session,start:()=>start({identity,session,snapshotMark:'bundle'})});
 return f;
}
test('one claim yields one hosted checkout and a repeat uses the same saved checkout',async()=>{
 const f=setup();const expected={status:'checkout_ready',url:hostUrl,expiresAt:100};
 assert.deepEqual(await f.start(),expected);
 assert.deepEqual(await f.start(),expected);
 assert.equal(f.creations,1);assert.equal(f.recorded,1);
});
test('concurrent clicks and timeout reconcile by the original reference without creating again',async()=>{
 const f=setup();let release;f.gate=new Promise(r=>{release=r});f.fail=true;
 const first=f.start();await new Promise(r=>setImmediate(r));
 assert.equal((await f.start()).status,'review_required');
 release();
 assert.equal((await first).status,'review_required');
 assert.equal((await f.start()).status,'review_required');
 f.reply=[raw];
 assert.equal((await f.start()).status,'checkout_ready');
 assert.equal(f.creations,1);assert.equal(f.lookups,3);
});
test('forged destinations, stale holds, changed access, and mismatched merchants do not expose a link',async()=>{
 for(const bad of [
  f=>f.link='https://checkout.sumup.com.example.test/pay/fake',
  f=>f.link='https://checkout.sumup.com@elsewhere.test/pay/fake',
  f=>f.identity.scope={...scope,mode:'red'},
  f=>f.now=100,f=>f.account.clubId='other',f=>f.canExpose=false,f=>f.skew=true,
  f=>f.session.rows.member.cancelRequested=true,
 ]){
  const f=setup();bad(f);
  assert.notEqual((await f.start()).status,'checkout_ready');
 }
 const f=setup();f.fail=true;await f.start();
 for(const reply of [[{...raw,amount:6}],[{...raw,merchant_code:'other'}],[{...raw,checkout_reference:'wrong'}],[{...raw,valid_until:new Date(101).toISOString()}],[raw,raw]]){
  f.reply=reply;
  assert.equal((await f.start()).status,'review_required');
 }
 assert.equal(f.creations,1);assert.equal(f.recorded,0);
});
test('a checkout recovered as already paid can settle through the verified-payment path without showing the pay link',async()=>{
 const f=setup();f.fail=true;await f.start();f.reply=[{...raw,status:'PAID'}];
 assert.equal((await f.start()).status,'review_required');
 assert.equal(f.payment.providerCheckoutId,'checkout');
 let next;
 const settle=createMemberSessionPaymentSettlement({loadCheckout:async()=>({payment:f.payment,session:f.session}),
  resolveAccount:async()=>f.account,retrievePayment:async()=>({provider:'sumup',merchantAccountId:'merchant',transactionId:'transaction',
   normalizedStatus:'paid',raw:{...raw,status:'PAID'}}),
  commit:async(_scope,_saved,s)=>{next=s;return true},clock:()=>f.now});
 assert.equal((await settle(scope,'record')).status,'booking_confirmed');
 assert.equal(next.rows.member.status,'confirmed');
 assert.equal(next.outbox.filter(n=>n.kind==='booking_confirmation').length,1);
});
test('exact reference lookup uses only the configured merchant credential without following redirects',async()=>{
 const f=setup();let calls=0;
 const lookup=createSumUpReferenceLookup({readSecret:async name=>{assert.equal(name,'TEST_ONLY');return 'fixture';},
  fetchImpl:async(url,request)=>{calls++;
   assert.equal(url.toString(),'https://api.sumup.com/v0.1/checkouts?checkout_reference=test-reference');
   assert.equal(request.redirect,'error');assert.equal(request.headers.Authorization,'Bearer fixture');
   return Response.json([raw]);}});
 assert.deepEqual(await lookup(f.account,'test-reference'),[raw]);
 assert.equal(calls,1);
 await assert.rejects(lookup(f.account,'extra?invalid'));
 assert.equal(calls,1);
});


test('member-only SumUp request gives the provider the exact held-seat expiry',async()=>{
 const f=setup();let calls=0;
 const input={provider:'sumup',account:f.account,reference:'test-reference',amount:5.5,currency:'EUR',
  holdUntil:100,redirectUrl:'https://yellow.example.test/app/play'};
 let reply=raw;
 const post=createSumUpMemberCheckoutTransport({clock:()=>f.now,readSecret:async(name)=>{
  assert.equal(name,'TEST_ONLY');return 'fixture';
 },fetchImpl:async(url,request)=>{
  calls++;assert.equal(url,'https://api.sumup.com/v0.1/checkouts');
  assert.equal(request.method,'POST');assert.equal(request.redirect,'error');
  const body=JSON.parse(request.body);
  assert.equal(body.valid_until,new Date(100).toISOString());
  assert.equal(body.checkout_reference,'test-reference');
  assert.deepEqual(body.hosted_checkout,{enabled:true});
  return Response.json(reply,{status:201});
 }});
 assert.equal((await post(input)).checkoutId,'checkout');
 reply={...raw,valid_until:undefined};
 await assert.rejects(post(input),/expiry/);
 f.now=100;
 await assert.rejects(post(input),/unavailable/);
 assert.equal(calls,2);
});
