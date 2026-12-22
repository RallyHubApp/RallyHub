import test from 'node:test';
import assert from 'node:assert/strict';
import {createSumUpMemberPaymentEvidenceReader as reader} from '../../base44/shared/memberSessionSumUpEvidence.mjs';
function fixture(){
 const tx={id:'tx-one',transaction_code:'CODE-1',merchant_code:'merchant',amount:5.5,currency:'EUR',status:'SUCCESSFUL',simple_status:'SUCCESSFUL',events:[],transaction_events:[]};
 const checkout={id:'checkout',checkout_reference:'reference',merchant_code:'merchant',amount:5.5,currency:'EUR',status:'PAID',transactions:[structuredClone(tx)]};
 const calls=[];const account={provider:'sumup',merchantAccountId:'merchant',credentialSecretName:'TEST_ONLY'};
 const f={checkout,tx,calls,account,checkoutHttp:200,txHttp:200};
 f.read=reader({readSecret:async name=>{assert.equal(name,'TEST_ONLY');return 'fake-key';},fetchImpl:async(url,options)=>{
   calls.push({url,method:options.method,redirect:options.redirect});assert.equal(options.headers.Authorization,'Bearer fake-key');
   return new Response(JSON.stringify(calls.length===1?checkout:tx),{status:calls.length===1?f.checkoutHttp:f.txHttp});}});
 return f;
}
test('paid only after exactly one linked authoritative successful transaction',async()=>{
 const f=fixture();let p=await f.read('sumup','checkout',f.account);assert.equal(p.normalizedStatus,'paid');assert.equal(p.transactionId,'tx-one');
 assert.deepEqual(f.calls,[{url:'https://api.sumup.com/v0.1/checkouts/checkout',method:'GET',redirect:'error'},{url:'https://api.sumup.com/v2.1/merchants/merchant/transactions?id=tx-one',method:'GET',redirect:'error'}]);
 assert.doesNotMatch(JSON.stringify(p),/fake-key|transaction_events/);
});
test('pending does not make transaction lookup or confirm',async()=>{const f=fixture();f.checkout.status='PENDING';assert.equal((await f.read('sumup','checkout',f.account)).normalizedStatus,'pending');assert.equal(f.calls.length,1);});
for(const [name,mutate] of [
 ['wrong checkout id',f=>f.checkout.id='other'],['wrong checkout merchant',f=>f.checkout.merchant_code='other'],['missing ref',f=>delete f.checkout.checkout_reference],
 ['incorrect amount format',f=>f.checkout.amount='5.50'],['failed checkout',f=>f.checkout.status='FAILED'],['expired checkout',f=>f.checkout.status='EXPIRED'],
 ['no successful transaction',f=>f.checkout.transactions[0].status='FAILED'],['duplicate successful transactions',f=>f.checkout.transactions.push({...f.checkout.transactions[0],id:'tx-two'})],
 ['linked transaction mismatch',f=>f.checkout.transactions[0].merchant_code='other'],['linked amount mismatch',f=>f.checkout.transactions[0].amount=5.51],['linked currency mismatch',f=>f.checkout.transactions[0].currency='GBP'],
 ['authoritative ID mismatch',f=>f.tx.id='other'],['transaction code mismatch',f=>f.tx.transaction_code='OTHER'],['authoritative merchant mismatch',f=>f.tx.merchant_code='other'],['authoritative amount mismatch',f=>f.tx.amount=5.51],['authoritative currency mismatch',f=>f.tx.currency='GBP'],
 ['refunded transaction',f=>f.tx.status='REFUNDED'],['refund pending',f=>f.tx.transaction_events=[{event_type:'REFUND',status:'REFUND_PENDING'}]],['chargeback event',f=>f.tx.events=[{type:'CHARGE_BACK',status:'SUCCESSFUL'}]],
 ['refund failed needs review',f=>f.tx.simple_status='REFUND_FAILED'],['partial refund amount',f=>f.tx.refunded_amount=1],['provider unavailable',f=>f.txHttp=503]
]) test(name+' fails closed',async()=>{const f=fixture();mutate(f);assert.equal((await f.read('sumup','checkout',f.account)).normalizedStatus,'unknown');});

