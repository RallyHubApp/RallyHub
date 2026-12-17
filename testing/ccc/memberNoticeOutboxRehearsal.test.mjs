import test from 'node:test';
import assert from 'node:assert/strict';
import {changeRehearsalNoticeOutbox} from '../../src/lib/ccc/memberNoticeOutboxRehearsal.mjs';
const scope={mode:'yellow',tenantId:'tenant',clubId:'clare',rehearsalId:'private'};
const empty=()=>({scope,revision:0,items:[]});
const apply=(state,type,values={})=>changeRehearsalNoticeOutbox(state,{type,key:'test-invitation-1',scope,revision:state.revision,...values});
const must=(state,type,values)=>{const run=apply(state,type,values);assert.equal(run.changed,true,run.reason);return run.state;};
const proof={attempt:1,deliveryRef:'fixture-1'};
test('round trip preserves stable intent and claim; missing receipt never authorizes a duplicate send',()=>{
 let state=must(empty(),'queue');
 state=JSON.parse(JSON.stringify(state));
 assert.equal(apply(state,'queue').reason,'duplicate_intent');
 let revision=state.revision;
 state=must(state,'claim',{...proof});
 assert.equal(apply(state,'claim',{revision,deliveryRef:'race'}).reason,'changed_since_read');
 // process restarted after claiming, before recording the provider outcome
 state=JSON.parse(JSON.stringify(state));
 assert.equal(apply(state,'claim',{deliveryRef:'after-crash'}).reason,'reconcile_before_retry');
 state=must(state,'mark_unknown',proof);
 assert.equal(state.items[0].status,'unverified_provider_outcome');
 for(const x of ['receipt_missing','timeout','search_not_found'])
  assert.equal(apply(state,'record_known_unsent',{...proof,proof:x}).reason,'not_proven_unsent');
 assert.equal(apply(state,'claim',{deliveryRef:'blind-retry'}).reason,'reconcile_before_retry');
 state=must(state,'record_receipt',{...proof,proof:'simulator_acceptance',receiptId:'fixture-r'});
 assert.equal(state.items[0].status,'simulated_accepted');
 assert.equal(apply(state,'record_receipt',{...proof,proof:'simulator_acceptance',receiptId:'fixture-r'}).reason,'duplicate_receipt');
 assert.equal(apply(state,'claim',{deliveryRef:'after-accepted'}).reason,'reconcile_before_retry');
});
test('definitive pre-accept rejection allows a bounded retry with the same intent and new attempt identity',()=>{
 let state=must(empty(),'queue');
 for(let attempt=1;attempt<=3;attempt++){
  const p={attempt,deliveryRef:'try-'+attempt};
  state=must(state,'claim',p);
  assert.equal(state.items.length,1);
  assert.equal(state.items[0].attempt,attempt);
  assert.equal(apply(state,'record_receipt',{...p,attempt:attempt-1,proof:'simulator_acceptance',receiptId:'stale'}).reason,'wrong_attempt');
  state=must(state,'record_known_unsent',{...p,proof:'simulator_definitive_pre_accept_rejection'});
 }
 assert.equal(apply(state,'claim',{deliveryRef:'fourth'}).reason,'retry_limit');
});
test('wrong scope, wrong receipt reference and receipt reuse cannot advance an intent',()=>{
 let state=empty();
 for(const x of [{...scope,mode:'red'},{...scope,clubId:'other'},{...scope,rehearsalId:'other'}])
  assert.equal(apply(state,'queue',{scope:x}).reason,'wrong_scope');
 state=must(state,'queue');
 state=must(state,'claim',proof);
 assert.equal(apply(state,'record_receipt',{...proof,deliveryRef:'wrong',proof:'simulator_acceptance',receiptId:'fixture-r'}).reason,'wrong_attempt');
 state=must(state,'record_receipt',{...proof,proof:'simulator_acceptance',receiptId:'fixture-r'});
 state=must(state,'queue',{key:'test-invitation-2'});
 assert.equal(apply(state,'claim',{key:'test-invitation-2',...proof}).reason,'delivery_ref_in_use');
 state=must(state,'claim',{key:'test-invitation-2',deliveryRef:'fixture-2'});
 assert.equal(apply(state,'record_receipt',{key:'test-invitation-2',attempt:1,deliveryRef:'fixture-2',
  proof:'simulator_acceptance',receiptId:'fixture-r'}).reason,'receipt_not_verified');
});
