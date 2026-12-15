import test from 'node:test';
import assert from 'node:assert/strict';
import {applyTournivalRefundToRegistration,isUnrefundedSumUpTransaction} from '../base44/functions/legacyTournamentManager/tournivalRefundGuards.mjs';
const tx={id:'id',merchant_code:'merchant',amount:21,currency:'EUR',status:'SUCCESSFUL',events:[]};
const payment={provider_transaction_id:'id',amount:21,currency:'EUR'};
test('only an exact unrefunded SumUp transaction with readable event history qualifies',()=>{
 assert.equal(isUnrefundedSumUpTransaction(tx,payment,'merchant'),true);
 for(const variant of [{status:'REFUNDED'},{events:[{type:'REFUND',status:'PENDING'}]},{events:[{type:'REFUND',status:'REFUNDED'}]},{events:[{type:'CHARGE_BACK'}]},{events:undefined},{transaction_events:[{event_type:'REFUND',status:'REFUNDED'}]},{transaction_events:[{event_type:'CHARGE_BACK'}]},{amount:20},{merchant_code:'other'},{id:'other'}]){
  assert.equal(isUnrefundedSumUpTransaction({...tx,...variant},payment,'merchant'),false);
 }
});
for(const initial of ['withdrawn','confirmed','transfer_pending']){
 test('settling from '+initial+' does not double release or revive roster',async()=>{
  let state=initial;const registrationWrites=[],tournamentWrites=[];
  const entities={TournivalRegistration:{updateMany:async(q,p)=>{if(q.registration_status!==state)return {updated:0};registrationWrites.push(p.$set);state=p.$set.registration_status??state;return {updated:1};}},Tournament:{updateMany:async(q,p)=>{tournamentWrites.push(p);return {updated:1};}}};
  const action=applyTournivalRefundToRegistration(entities,{id:'booking',player_id:'p'},{id:'event',tenant_id:'tenant'},'now');
  if(initial==='transfer_pending'){await assert.rejects(action,/reconciliation/);assert.equal(registrationWrites.length,0);assert.equal(tournamentWrites.length,0);return;}
  await action;assert.equal(state,'withdrawn');assert.equal(registrationWrites[0].payment_status,'refunded');
  assert.equal(tournamentWrites.length,initial==='confirmed'?1:0);
  if(initial==='withdrawn')assert.deepEqual(registrationWrites,[{payment_status:'refunded'}]);
 });
}
