import test from 'node:test';
import assert from 'node:assert/strict';
import {createRehearsalCentreWorker} from '../../src/lib/ccc/memberNoticeCentreWorkerRehearsal.mjs';
const scope={mode:'yellow',tenantId:'tenant',clubId:'clare',rehearsalId:'private'};
const key='scope-occurrence-purpose-member';
function setup(outcome){
 let saved={scope,revision:0,items:[]}, refs=0, calls=0, reads=0, attemptRecord=null, evidence=null, loseWrite=false;
 const controls={repo:{purpose:'isolated-rehearsal-centre',
  read:async()=>{reads++;return JSON.parse(JSON.stringify(saved));},
  compareAndSwap:async(_,revision,next)=>{
   if(saved.revision!==revision || (loseWrite && next.items.some(i=>i.status==='simulated_accepted')))return false;
   saved=JSON.parse(JSON.stringify(next));return true;
  }},
  sim:{purpose:'synthetic-notice-provider',attempt:async claim=>{
   calls++;attemptRecord=claim;
   assert.equal(saved.items[0].status,'sending','provider cannot be called before claim commit');
   assert.equal(saved.items[0].deliveryRef,claim.deliveryRef);
   return outcome(claim,calls);
  },inspect:async()=>evidence?.(attemptRecord)},
  silenceReceiptWrite:enable=>{loseWrite=enable;},
  proof:fn=>{evidence=fn;},
  verify:()=>({saved,calls,reads}),
  worker:()=>createRehearsalCentreWorker({repository:controls.repo,simulator:controls.sim,makeRef:()=>String(++refs)})};
 return controls;
}
const accepted=(claim)=>({...claim,kind:'acceptance',receiptId:'fixture-only'});
test('two Centre workers both read one queue; only one atomic claim reaches the synthetic provider',async()=>{
 const f=setup(accepted);
 const a=f.worker(),b=f.worker();
 assert.equal((await a.enqueue(scope,key)).status,'queued');
 assert.equal(await b.enqueue(scope,key),'duplicate_intent');
 const states=await Promise.all([a.run(scope,key),b.run(scope,key)]);
 assert.equal(states.filter(s=>s.status==='simulated_accepted').length,1);
 assert.equal(f.verify().calls,1);
 assert.equal(f.verify().saved.items.length,1);
});
test('timeout, missing receipt and mismatched proof never resend; late matching receipt repairs the same claim',async()=>{
 const f=setup(()=>{throw Error('timeout');});
 assert.equal((await f.worker().enqueue(scope,key)).status,'queued');
 assert.equal((await f.worker().run(scope,key)).status,'unverified_provider_outcome');
 assert.equal(await f.worker().run(scope,key),'reconcile_before_retry');
 assert.equal(await f.worker().reconcile(scope,key),'no_pending_attempt');
 f.proof(c=>({...accepted(c),deliveryRef:'another-attempt'}));
 assert.equal(await f.worker().reconcile(scope,key),'no_pending_attempt');
 f.proof(accepted);
 assert.equal((await f.worker().reconcile(scope,key)).status,'simulated_accepted');
 assert.equal(f.verify().calls,1);
});
test('provider accepted but receipt commit lost: a restarted worker inspects rather than resends',async()=>{
 const f=setup(accepted);
 await f.worker().enqueue(scope,key);
 f.silenceReceiptWrite(true);
 assert.equal(await f.worker().run(scope,key),'changed_since_read');
 assert.equal(f.verify().saved.items[0].status,'sending');
 assert.equal(await f.worker().run(scope,key),'reconcile_before_retry');
 f.silenceReceiptWrite(false);f.proof(accepted);
 assert.equal((await f.worker().reconcile(scope,key)).status,'simulated_accepted');
 assert.equal(f.verify().calls,1);
});
test('verified pre-accept rejection alone makes the same intent retryable; other scopes never reach simulator',async()=>{
 const f=setup((c,n)=>n===1?({...c,kind:'definitive_pre_accept_rejection'}):accepted(c));
 assert.equal(await f.worker().enqueue({...scope,mode:'red'},key),'wrong_scope');
 assert.equal(f.verify().reads,0);
 await f.worker().enqueue(scope,key);
 assert.equal(await f.worker().run({...scope,clubId:'other'},key),'wrong_scope');
 assert.equal((await f.worker().run(scope,key)).status,'known_unsent');
 const result=await f.worker().run(scope,key);
 assert.equal(result.status,'simulated_accepted');assert.equal(result.attempt,2);
 assert.equal(f.verify().calls,2);assert.equal(f.verify().saved.items.length,1);
});
