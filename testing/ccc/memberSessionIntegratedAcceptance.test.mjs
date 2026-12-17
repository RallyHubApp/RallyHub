import test from 'node:test';
import assert from 'node:assert/strict';
import {changeDraftAudience,changeSession} from '../../src/lib/ccc/memberSessionJourney.mjs';
import {projectSessionAudience} from '../../src/lib/ccc/memberSessionAudience.mjs';
import {planDueRehearsalInvitations} from '../../src/lib/ccc/memberWeeklyInvitationRehearsal.mjs';
import {createRehearsalBookingService} from '../../src/lib/ccc/memberSessionRehearsalService.mjs';
import {createRehearsalCentreWorker} from '../../src/lib/ccc/memberNoticeCentreWorkerRehearsal.mjs';

const scope={tenantId:'tenant-fixture',clubId:'clare-fixture',rehearsalId:'private',mode:'yellow'};
test('one rehearsal: draft audience → due invitations → member booking/payment → FIFO offer and receipt',async()=>{
 const earlyDraft={...scope,id:'early',revision:0,active:false,personIds:['a','outside','c']};
 const cleaned=changeDraftAudience(earlyDraft,{...scope,groupId:'early',expectedRevision:0,add:['b'],remove:['outside']},['a','b','c','outside']);
 assert.deepEqual(cleaned.personIds,['a','c','b']);
 const groups=[{...cleaned,active:true},{...scope,id:'late',active:true,personIds:['outside']}];
 const identity=personId=>({...scope,accountId:'practice-'+personId,userId:'practice-'+personId,personId,active:true,verified:true});
 const people=['a','b','c','outside'].map(identity);
 const build=(id,invitationGroupId,inviteAt)=>({...scope,id,title:id,invitationGroupId,inviteAt,invitationState:'scheduled',
  startsAt:500,capacity:1,feeMinor:550,currency:'EUR',holdMs:50,rows:{},outbox:[],processed:[],queueSequence:0,revision:0});
 const source=[build('mon7','early',10),build('mon830','late',100)];
 const plans=planDueRehearsalInvitations({sessions:source,members:people,groups},scope,20);
 assert.deepEqual(plans.map(p=>[p.sessionId,p.recipients[0]]).sort(),[['mon7','practice-a'],['mon7','practice-b'],['mon7','practice-c']]);
 let ledger={scope,revision:0,items:[]};let simulated=0;
 const centre=createRehearsalCentreWorker({makeRef:()=>crypto.randomUUID(),
  repository:{purpose:'isolated-rehearsal-centre',read:async()=>structuredClone(ledger),
   compareAndSwap:async(_,rev,next)=>{if(ledger.revision!==rev)return false;ledger=structuredClone(next);return true;}},
  simulator:{purpose:'synthetic-notice-provider',attempt:async claim=>{
   simulated++;return {...claim,kind:'acceptance',receiptId:crypto.randomUUID()};},inspect:async()=>null}});
 for(const plan of plans){
  await centre.enqueue(scope,plan.idempotencyKey);
  assert.equal((await centre.run(scope,plan.idempotencyKey)).status,'simulated_accepted');
  assert.equal(await centre.run(scope,plan.idempotencyKey),'reconcile_before_retry');
 }
 assert.equal(simulated,3);
 // Model the completed invitation opening separately from Centre acceptance,
 // like the real linked release would do. There is no email or payment adapter.
 const rows=new Map(source.map(row=>{
  const session=projectSessionAudience(row,groups);
  return [row.id,changeSession(session,{...scope,sessionId:row.id,expectedRevision:0,operationId:'open-'+row.id,
   now:row.inviteAt,actor:{type:'service'},type:'open_invitations'})];
 }));
 let now=20;
 const service=createRehearsalBookingService({clock:()=>now,resolveGrant:async grant=>grant,
  repository:{purpose:'isolated-rehearsal',list:async()=>[...rows.values()],listGroups:async()=>groups,get:async(_,id)=>rows.get(id),
   compareAndSwap:async(_,id,revision,next)=>{if(rows.get(id).revision!==revision)return false;rows.set(id,next);return true;}}});
 const member=p=>({...identity(p),role:'member'});
 const admin={...scope,role:'admin',accountId:'test-admin'};
 const actor={...scope,role:'fixture_service',accountId:'test-checkout'};
 const id='mon7';
 const reply=async(p,type,op,target=id)=>service.respond(member(p),{id:target,type,operationId:op,revision:rows.get(target).revision});
 const notices=()=>service.previewOutbox(actor,id,people);
 const card=async p=>(await service.snapshot(member(p))).sessions.find(s=>s.id===id);
 assert.deepEqual((await service.snapshot(member('a'))).sessions.map(c=>c.id),['mon7']);
 assert.deepEqual((await service.snapshot(member('outside'))).sessions.map(c=>c.id),['mon830']);
 await assert.rejects(reply('outside','accept','forwarded'),{status:404});
 await reply('a','accept','a-accept');
 assert.equal((await card('a')).status,'payment_due');
 assert.equal((await notices()).filter(n=>n.event==='confirmed').length,0);
 const proof={id,personId:'a',reference:'fixture-pay-a',paymentOperationId:rows.get(id).rows.a.acceptOperationId,amountMinor:550,currency:'EUR'};
 await assert.rejects(service.simulatePaidCheckout(member('a'),proof),{status:403});
 await assert.rejects(service.simulatePaidCheckout(actor,{...proof,amountMinor:500}),/reconciliation/);
 await service.simulatePaidCheckout(actor,proof);
 assert.equal((await card('a')).status,'confirmed');
 const confirmations=(await notices()).filter(n=>n.event==='confirmed');
 assert.deepEqual(confirmations.map(n=>n.recipients),[['practice-a']]);
 await centre.enqueue(scope,confirmations[0].idempotencyKey);
 assert.equal((await centre.run(scope,confirmations[0].idempotencyKey)).status,'simulated_accepted');
 assert.equal(await centre.run(scope,confirmations[0].idempotencyKey),'reconcile_before_retry');
 await reply('b','accept','b-join');await reply('c','accept','c-join');
 assert.equal((await card('b')).status,'waiting');
 assert.equal((await service.snapshot(admin)).sessions[0].booked,1);
 now=30;
 await reply('a','cancel','a-cancel');
 assert.equal((await card('b')).status,'offered');assert.equal((await card('c')).status,'waiting');
 const offer=(await notices()).filter(n=>n.event==='promoted');assert.equal(offer.length,1);
 assert.deepEqual(offer[0].recipients,['practice-b']);
 assert.equal(offer[0].deliveryState,'not_sent');
 await centre.enqueue(scope,offer[0].idempotencyKey);
 assert.equal((await centre.run(scope,offer[0].idempotencyKey)).status,'simulated_accepted');
 assert.equal(await centre.run(scope,offer[0].idempotencyKey),'reconcile_before_retry');
 assert.equal(simulated,5);
 assert.equal((await service.snapshot(admin)).sessions[0].held,1);
});
