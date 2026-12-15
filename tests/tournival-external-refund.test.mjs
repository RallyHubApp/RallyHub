import test from 'node:test';
import assert from 'node:assert/strict';
import {matchingFullSumUpRefund,confirmSumUpRefundReceipt,inspectSumUpRefundReceipt,settleExternalTournivalRefund} from '../base44/functions/legacyTournamentManager/tournivalExternalRefund.mjs';
const date='2026-12-15T11:35:22.000Z';
const pay={id:'payment',provider_transaction_id:'tx',provider_account_id:'merchant',amount:21,currency:'EUR',payment_status:'paid'};
const event={id:12345,transaction_id:'tx',type:'REFUND',status:'REFUNDED',amount:21,timestamp:date};
const tx={id:'tx',merchant_code:'merchant',currency:'EUR',amount:21,status:'REFUNDED',events:[event]};
const receipt={transaction_data:{transaction_id:'tx',merchant_code:'merchant',currency:'EUR',amount:'21.00',
 events:[{...event,amount:'-21.00',receipt_no:'RF123'}]}};
const proof={receiptNumber:'RF123',providerRefundEventId:'12345',completedAt:date};
test('full external refund must verify exact merchant, event, receipt and amount twice',()=>{
 assert.equal(matchingFullSumUpRefund(tx,pay,'merchant'),event);
 for(const variant of [{merchant_code:'other'},{id:'other'},{status:'PENDING'},{status:'SUCCESSFUL',events:[]},{status:'SUCCESSFUL',events:[{...event,status:'PENDING'}]},{status:'SUCCESSFUL',events:[{...event,amount:20}]},{events:[{...event,amount:20}]},{events:[{...event,status:'PENDING'}]},{events:[event,{...event,id:321}]}]){
  assert.equal(matchingFullSumUpRefund({...tx,...variant},pay,'merchant'),null);
 }
 const merchantObservedSale={...tx,status:'SUCCESSFUL'};
 const exactRefund=matchingFullSumUpRefund(merchantObservedSale,pay,'merchant');
 assert.equal(exactRefund,event);
 assert.deepEqual(confirmSumUpRefundReceipt(receipt,exactRefund,pay,'merchant'),proof);
 assert.equal(confirmSumUpRefundReceipt({transaction_data:{...receipt.transaction_data,events:[]}},exactRefund,pay,'merchant'),null);
 for(const variant of [{transaction_id:'other'},{merchant_code:'other'},{events:[{...event,receipt_no:''}]},{events:[{...event,id:4,receipt_no:'RF123'}]}]){
  assert.equal(confirmSumUpRefundReceipt({transaction_data:{...receipt.transaction_data,...variant}},event,pay,'merchant'),null);
 }
});
function setup(){
 let payment={...pay},reg={id:'reg',registration_status:'withdrawn',payment_status:'paid',payment_record_id:'payment'},writes=0,failRegistration=false;
 const ledger=[];
 const matches=(q,r)=>Object.entries(q).every(([k,v])=>v?.$in?v.$in.includes(r[k]):v===null?r[k]==null:v===r[k]);
 Object.assign(payment,{tenant_id:'tenant',club_id:'club'});Object.assign(reg,{tenant_id:'tenant',club_id:'club',tournament_id:'tournament'});
 const e={
  PaymentRecord:{updateMany:async(q,p)=>{if(!matches(q,payment))return {updated:0};Object.assign(payment,p.$set);return {updated:1};}},
  PaymentRefund:{filter:async()=>ledger,create:async(obj)=>{const entry={id:'refund',...obj};ledger.push(entry);return entry;}},
  TournivalRegistration:{updateMany:async(q,p)=>{if(failRegistration){failRegistration=false;throw Error('interrupted');}if(!matches(q,reg))return {updated:0};assert.deepEqual(p.$set,{payment_status:'refunded'});writes++;Object.assign(reg,p.$set);return {updated:1};}}
 };
 const run=()=>settleExternalTournivalRefund(e,{scope:{tenant_id:'tenant',club_id:'club'},tournamentId:'tournament',reg:{...reg},payment:{...payment},proof,userId:'admin'});
 return {run,payment,reg,ledger,failOnce(){failRegistration=true;},writes:()=>writes};
}
test('interrupted after ledger creation resumes from the same receipt without duplicate audit or roster edits',async()=>{
 const f=setup();f.failOnce();
 await assert.rejects(f.run(),/interrupted/);assert.equal(f.ledger.length,1);assert.equal(f.payment.payment_status,'paid');
 await f.run();const retry=await f.run();
 assert.equal(f.ledger.length,1);assert.equal(retry.alreadyRecorded,true);
 assert.equal(f.payment.amount_refunded,21);assert.equal(f.reg.registration_status,'withdrawn');assert.equal(f.reg.payment_status,'refunded');
});
test('simultaneous reconciliation creates at most one ledger row',async()=>{
 const f=setup();const results=await Promise.allSettled([f.run(),f.run()]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(f.ledger.length,1);
});

test('receipt failure returns only an allowlisted reason and never includes provider data',()=>{
 const result=inspectSumUpRefundReceipt({transaction_data:{...receipt.transaction_data,merchant_code:'not-for-logs'}},event,pay,'merchant');
 assert.deepEqual(result,{proof:null,reason:'receipt_merchant_mismatch'});
 const missing=inspectSumUpRefundReceipt({transaction_data:{...receipt.transaction_data,events:[]}},event,pay,'merchant');
 assert.deepEqual(missing,{proof:null,reason:'receipt_event_id_missing'});
});

test('omitted receipt merchant can rely on exact returned merchant profile or exact authenticated GET mid scope only',()=>{
 const naked={transaction_data:{...receipt.transaction_data,merchant_code:undefined}};
 const scope={merchantCode:'merchant',transactionId:'tx',eventId:event.id};
 assert.deepEqual(inspectSumUpRefundReceipt(naked,event,pay,'merchant').reason,'receipt_merchant_missing');
 assert.deepEqual(inspectSumUpRefundReceipt({...naked,merchant_data:{merchant_profile:{merchant_code:'merchant'}}},event,pay,'merchant').proof,proof);
 assert.deepEqual(inspectSumUpRefundReceipt(naked,event,pay,'merchant',scope).proof,proof);
 assert.equal(inspectSumUpRefundReceipt(naked,event,pay,'merchant',{...scope,eventId:555}).proof,null);
 assert.equal(inspectSumUpRefundReceipt({...naked,merchant_data:{merchant_profile:{merchant_code:'other'}}},event,pay,'merchant',scope).proof,null);
 assert.equal(inspectSumUpRefundReceipt({...receipt,merchant_data:{merchant_profile:{merchant_code:'other'}}},event,pay,'merchant',scope).proof,null);
 assert.equal(inspectSumUpRefundReceipt({transaction_data:{...naked.transaction_data,transaction_id:undefined}},event,pay,'merchant',scope).proof,null);
 assert.equal(inspectSumUpRefundReceipt({transaction_data:{...naked.transaction_data,events:[]}},event,pay,'merchant',scope).proof,null);
});
