import test from 'node:test';
import assert from 'node:assert/strict';
import {capacityView,changeSession,changeDraftAudience} from '../../src/lib/ccc/memberSessionJourney.mjs';
const seed=(fee=0)=>({id:'monday7',tenantId:'tenant',clubId:'clare',capacity:18,feeMinor:fee,currency:'EUR',holdMs:10,startsAt:100,
  eligiblePersonIds:Array.from({length:22},(_,i)=>'p'+i),rows:{},outbox:[],processed:[],queueSequence:0,revision:0});
function command(s,type,personId,now,extra={}){
  const service=['open_invitations','expire','verified_payment','reconcile_unpaid'].includes(type);
  return {sessionId:s.id,tenantId:s.tenantId,clubId:s.clubId,expectedRevision:s.revision,
    type,personId,now,operationId:[type,personId,s.revision].join('-'),
    actor:service?{type:'service'}:{type:'member',personId},...extra};
}
function go(s,type,personId,now,extra){return changeSession(s,command(s,type,personId,now,extra));}
function full(){let s=go(seed(),'open_invitations',null,1);for(let i=0;i<20;i++)s=go(s,'accept','p'+i,2);return s;}
test('18 bookings then FIFO waiting; last-minute cancellation reserves one place and queues one notice immediately',()=>{
 let s=full();assert.deepEqual(capacityView(s,3),{booked:18,held:0,capacity:18,available:0,waiting:2});
 const op=command(s,'cancel','p2',95);s=changeSession(s,op);
 assert.equal(s.rows.p18.status,'offered');assert.equal(s.rows.p18.expiresAt,100);
 assert.equal(s.rows.p19.status,'waiting');assert.equal(capacityView(s,95).available,0);
 assert.equal(s.outbox.filter(n=>n.kind==='waitlist_place_available').length,1);
 assert.equal(changeSession(s,op),s);
 s=go(s,'accept','p18',96);assert.equal(capacityView(s,96).booked,18);
});
test('expired offer passes to next eligible member before newcomer can take it',()=>{
 let s=go(full(),'cancel','p0',3);
 s=go(s,'accept','p20',14);
 assert.equal(s.rows.p18.status,'expired');assert.equal(s.rows.p19.status,'offered');assert.equal(s.rows.p20.status,'waiting');
});
test('waitlist decline and repeat invitations',()=>{
 let s=full();s=go(s,'decline','p18',3);s=go(s,'open_invitations',null,4);s=go(s,'cancel','p2',5);
 assert.equal(s.outbox.filter(n=>n.kind==='weekly_invitation').length,22);
 assert.equal(s.rows.p19.status,'offered');
});
test('late cancellation after start never sends a vacancy offer',()=>{
 const s=go(full(),'cancel','p3',101);
 assert.equal(s.rows.p18.status,'waiting');
 assert.equal(s.outbox.filter(n=>n.kind==='waitlist_place_available').length,0);
});
test('no confirmation until verified payment; amount, currency, scope and replay checked',()=>{
 let s=go(seed(700),'open_invitations',null,1);
 s=go(s,'accept','p0',2);
 assert.equal(capacityView(s,2).held,1);assert.equal(capacityView(s,2).booked,0);
 const proof={reference:'txn1',paymentOperationId:s.rows.p0.acceptOperationId,amountMinor:700,currency:'EUR'};
 assert.throws(()=>go(s,'verified_payment','p0',3,{...proof,amountMinor:699}),/reconciliation/);
 assert.throws(()=>go(s,'verified_payment','p0',3,{...proof,actor:{type:'member',personId:'p0'}}),/not available/);
 const op=command(s,'verified_payment','p0',3,proof);s=changeSession(s,op);
 assert.equal(changeSession(s,op),s);
 assert.equal(s.outbox.filter(n=>n.kind==='booking_confirmation').length,1);
 assert.equal(capacityView(s,3).booked,1);
});
test('unverified expired checkout holds seat until reconciliation; late success does not confirm',()=>{
 const base={...seed(700),capacity:1};
 let s=go(base,'open_invitations',null,1);s=go(s,'accept','p0',2);s=go(s,'accept','p1',3);
 const original=s;
 s=go(s,'expire',null,12);assert.equal(s.rows.p0.status,'payment_review');
 assert.equal(s.rows.p1.status,'waiting');assert.equal(capacityView(s,12).held,1);
 let late=go(s,'verified_payment','p0',13,{reference:'txn2',paymentOperationId:s.rows.p0.acceptOperationId,amountMinor:700,currency:'EUR'});
 assert.equal(late.rows.p0.status,'payment_review');assert.equal(capacityView(late,13).booked,0);
 const resolved=go(s,'reconcile_unpaid','p0',13,{paymentOperationId:original.rows.p0.acceptOperationId});
 assert.equal(resolved.rows.p1.status,'offered');
});
test('wrong cohort, forwarded identity, wrong tenant and stale revision cause no writes',()=>{
 let s=go(seed(),'open_invitations',null,1), initial=structuredClone(s);
 assert.throws(()=>go(s,'accept','outsider',2),/not available/);
 assert.throws(()=>go(s,'accept','p0',2,{actor:{type:'member',personId:'p1'}}),/not available/);
 assert.throws(()=>go(s,'accept','p0',2,{tenantId:'other'}),/not available/);
 assert.throws(()=>go(s,'accept','p0',2,{expectedRevision:0}),/read and retry/);
 assert.deepEqual(s,initial);
});
test('same-day Ennistymon sessions can use the same cleaned group with independent capacity',()=>{
 const group={id:'ennis',tenantId:'tenant',clubId:'clare',active:false,revision:0,personIds:['p0','p1']};
 const cmd={tenantId:'tenant',clubId:'clare',groupId:'ennis',expectedRevision:0,remove:['p1'],add:['p2','p2']};
 const result=changeDraftAudience(group,cmd,['p0','p2']);
 assert.deepEqual(result.personIds,['p0','p2']);
 assert.throws(()=>changeDraftAudience(group,{...cmd,add:['unknown']},['p0','p2']),/review/i);
 assert.throws(()=>changeDraftAudience({...group,active:true},cmd,['p0','p2']),/not available/);
 const two=id=>go({...seed(),id,eligiblePersonIds:result.personIds},'open_invitations',null,1);
 let early=two('wed7'), late=two('wed8');
 early=go(early,'accept','p0',2);
 assert.equal(capacityView(early,2).booked,1);assert.equal(capacityView(late,2).booked,0);
 assert.equal(late.rows.p2.status,'invited');assert.equal(late.rows.p1,undefined);
});


import {memberSessionCards,planMemberNotices} from '../../src/lib/ccc/memberSessionReadModel.mjs';
test('member calendar only returns own eligible session cards and never exposes the roster',()=>{
 const own=full(), other=go({...seed(),id:'thursday7',eligiblePersonIds:['p1']},'open_invitations',null,1);
 const cards=memberSessionCards([own,other,{...own,clubId:'other'}],{tenantId:'tenant',clubId:'clare',personId:'p0'},3);
 assert.equal(cards.length,1);assert.equal(cards[0].booked,18);assert.equal(cards[0].status,'confirmed');
 assert.equal(cards[0].rows,undefined);assert.equal(cards[0].eligiblePersonIds,undefined);
});
test('existing session notification planner targets only one verified account, with stable unsent intents',()=>{
 const s=go(full(),'cancel','p2',3);
 const match={tenantId:'tenant',clubId:'clare',personId:'p18',userId:'user18',active:true,verified:true};
 assert.equal(planMemberNotices(s,[{...match,clubId:'other'},{...match,verified:false}]).length,0);
 assert.equal(planMemberNotices(s,[match,{...match,userId:'ambiguous'}]).length,0);
 const plans=planMemberNotices(s,[match]);assert.equal(plans.length,2);
 const offer=plans.find(p=>p.event==='promoted');assert.deepEqual(offer.recipients,['user18']);
 assert.equal(offer.deliveryState,'not_sent');
 assert.equal(offer.idempotencyKey,planMemberNotices(s,[match]).find(p=>p.event==='promoted').idempotencyKey);
});
test('availability does not advertise an expired but unreconciled paid hold',()=>{
 const s=go({...seed(700),capacity:1},'open_invitations',null,1);
 const pending=go(s,'accept','p0',2);
 assert.equal(capacityView(pending,40).available,0);
 assert.equal(capacityView(pending,40).held,1);
});

import {createRehearsalBookingService} from '../../src/lib/ccc/memberSessionRehearsalService.mjs';
test('rehearsal adapter ignores claimed roles, club and payer; simulated checkout is service-only',async()=>{
 const live={...seed(),rehearsalId:'private',updatedAt:1}, s=go(live,'open_invitations',null,1);
 let current=s,writes=0;
 const role={mode:'yellow',tenantId:'tenant',clubId:'clare',rehearsalId:'private',role:'member',accountId:'user0',personId:'p0'};
 const repo={purpose:'isolated-rehearsal',get:async()=>structuredClone(current),
  list:async()=>[current,{...current,id:'cross-club',clubId:'another'}],
  compareAndSwap:async(_,id,revision,next)=>{if(current.id!==id||current.revision!==revision)return false;current=next;writes++;return true;}};
 const f=createRehearsalBookingService({repository:repo,clock:()=>2,resolveGrant:async token=>token==='known'?role:null});
 const op={id:s.id,type:'accept',revision:s.revision,operationId:'request-one',personId:'p8',tenantId:'another',role:'admin',now:99};
 await assert.rejects(f.respond('missing',op),{status:403});
 const result=await f.respond('known',op);
 assert.equal(result.sessions.length,1);assert.equal(current.rows.p0.status,'confirmed');assert.equal(current.rows.p8.status,'invited');
 await f.respond('known',op);assert.equal(writes,1);
 await assert.rejects(f.simulatePaidCheckout('known',{id:s.id,personId:'p8',reference:'claimed-receipt'}),{status:403});
 assert.throws(()=>createRehearsalBookingService({repository:{...repo,purpose:'live'}}),/isolated/);
});

import {planSessionHostNotices} from '../../src/lib/ccc/memberSessionReadModel.mjs';
import {REFUND_CUTOFF_MS} from '../../src/lib/ccc/memberSessionCancellationPolicy.mjs';
import {prepareManualSessionRefund} from '../../base44/shared/memberSessionRefundReview.mjs';

function paidAndWaiting(){
 let s=go({...seed(550),startsAt:REFUND_CUTOFF_MS+10*60*1000,capacity:1,hostUserId:'host'},'open_invitations',null,1);
 s=go(s,'accept','p0',2);
 s=go(s,'verified_payment','p0',3,{reference:'original-pay',paymentOperationId:s.rows.p0.acceptOperationId,amountMinor:550,currency:'EUR'});
 return go(go(s,'accept','p1',4),'accept','p2',5);
}
const verifiedHost={tenantId:'tenant',clubId:'clare',sessionId:'monday7',userId:'host',active:true,verified:true};
const grant={...verifiedHost,authenticated:true,canRefundSession:true};
const payment={tenantId:'tenant',clubId:'clare',sessionId:'monday7',personId:'p0',provider:'sumup',verified:true,status:'paid',
 reference:'original-pay',id:'payment-row',amountMinor:550,currency:'EUR'};
test('last-minute paid cancellation commits first eligible offer and assigned host notice together, never refunds',()=>{
 let s=paidAndWaiting();const before=s.outbox.length;
 // Simulate the first person losing eligibility without losing the queue record.
 s={...s,eligiblePersonIds:s.eligiblePersonIds.filter(id=>id!=='p1')};
 const op=command(s,'cancel','p0',s.startsAt-60_000);
 s=changeSession(s,op);
 assert.equal(s.rows.p0.status,'cancelled');
 assert.equal(s.rows.p0.paymentReference,'original-pay');
 assert.equal(s.rows.p0.refundDisposition,'not_refundable_within_24h');
 assert.equal(s.rows.p1.status,'waiting');assert.equal(s.rows.p2.status,'offered');
 assert.deepEqual(s.outbox.slice(before).map(n=>n.kind),['waitlist_place_available','host_paid_cancellation']);
 const host=planSessionHostNotices(s,[verifiedHost]);
 assert.equal(host.length,1);assert.deepEqual(host[0].recipients,['host']);
 assert.equal(host[0].deliveryState,'not_sent');
 assert.equal(planSessionHostNotices(s,[{...verifiedHost,sessionId:'some-other-session'}]).length,0);
 assert.equal(prepareManualSessionRefund({session:s,personId:'p0',grant,verifiedPayment:payment}).eligible,false);
 assert.equal(changeSession(s,op),s);
});
test('24 hours allows manual review only, gated by explicit grant and original verified payment',()=>{
 let s=paidAndWaiting();s=go(s,'cancel','p0',s.startsAt-REFUND_CUTOFF_MS);
 assert.equal(s.rows.p0.refundDisposition,'host_review');
 const input={session:s,personId:'p0',grant,verifiedPayment:payment};
 assert.equal(prepareManualSessionRefund({...input,grant:{...grant,canRefundSession:false}}).eligible,false);
 assert.equal(prepareManualSessionRefund({...input,verifiedPayment:{...payment,amountMinor:551}}).eligible,false);
 assert.equal(prepareManualSessionRefund({...input,verifiedPayment:{...payment,clubId:'wrong'}}).eligible,false);
 const ready=prepareManualSessionRefund(input);
 assert.equal(ready.eligible,true);assert.equal(ready.request.amountMinor,550);assert.equal(ready.request.mode,'manual_review');
 assert.equal(s.outbox.some(n=>n.kind==='refund_submitted'),false);
 assert.equal(s.outbox.filter(n=>n.kind==='host_paid_cancellation').length,1);
});
