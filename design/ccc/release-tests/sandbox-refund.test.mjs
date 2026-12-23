import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSessionPrivateRoom,PAID_REHEARSAL_SCOPE as scope,PAID_REHEARSAL_ACCOUNT as account} from '../../../base44/shared/memberSessionPrivateRoom.mjs';
import {createSandboxRefundTransport} from '../../../base44/shared/memberSessionRefundTransport.mjs';
const service={type:'service'},auth=userId=>({type:'authenticated',userId});
const id='s1',personId='a',request={sessionId:id,personId,revision:3,reason:'Player cancelled well in advance',confirmed:true};
const scoped={tenant_id:scope.tenantId,club_id:scope.clubId};
async function setup({startsAt=3*86400000,queue=true}={}){
 let state, clock=20, posts=0, refunded=false, drop=false, receiptAvailable=true,badAmount=false;
 const room=createMemberSessionPrivateRoom({scope,clock:()=>clock,paidRehearsal:true,storage:{get:async()=>structuredClone(state),put:async(k,v)=>state=structuredClone(v)}});
 const fixture={accounts:{a:{active:true,role:'member'},b:{active:true,role:'member'},host:{active:true,role:'host',canRefundSession:true,canManageBookings:true},other:{active:true,role:'host',canRefundSession:true}},groups:[{...scope,id:'group',active:true,personIds:['a','b']}],
 sessions:[{...scope,id,active:true,status:'registration_open',title:'Private Monday',hostUserId:'host',invitationGroupId:'group',startsAt,capacity:1,feeMinor:550,currency:'EUR',holdMs:80,updatedAt:10,revision:0,queueSequence:0,outbox:[],processed:[],rows:{a:{personId:'a',status:'invited'},b:{personId:'b',status:'invited'}}}],
 members:Object.fromEntries(['a','b'].map(p=>[p,{access:{...scoped,id:'access-'+p,user_id:p,person_id:p,status:'active',permission_bundle:'member',relationship_type:'member'},person:{id:p,tenant_id:scope.tenantId,linked_user_id:p,full_name:'Practice '+p},membership:{...scoped,id:'membership-'+p,person_id:p,membership_season:scope.season,membership_status:'paid_active',relationship_type:'member'}}])),merchant:account};
 assert.equal((await room.initialize(fixture,service)).status,200);
 assert.equal((await room.run({action:'respond',id,type:'accept',revision:0,operationId:'op-a'},auth('a'))).status,200);
 const c=await room.checkoutContext({verifiedUserId:'a',id,revision:1},service);
 const {identity:i,session:s,snapshotMark}=c;
 const guard={accountId:'a',actorMark:i.actorMark,accessMark:i.accessMark,masterMark:i.masterMark,snapshotMark,sessionRevision:s.revision};
 const intent={...scope,provider:'sumup',merchantAccountId:account.merchantAccountId,amountMinor:550,currency:'EUR',sessionId:id,personId:'a',paymentOperationId:s.rows.a.acceptOperationId,holdUntil:s.rows.a.expiresAt,checkoutReference:'test-claim'};
 const claimed=await room.claimCheckout({verifiedUserId:'a',guard,intent},service);
 await room.recordCheckout({verifiedUserId:'a',guard,saved:claimed.payment,checkout:{providerCheckoutId:'test-provider',checkoutUrl:'https://checkout.sumup.com/pay/test',providerStatus:'PENDING'}},service);
 const proof={provider:'sumup',merchantAccountId:account.merchantAccountId,normalizedStatus:'paid',transactionId:'synthetic-verified',raw:{id:'test-provider',merchant_code:account.merchantAccountId,checkout_reference:'test-claim',amount:5.5,currency:'EUR'}};
 assert.equal((await room.settleProviderProof({verifiedUserId:'a',sessionId:id,paymentRecordId:claimed.payment.id,proof},service)).status,'booking_confirmed');
 assert.equal((await room.run({action:'respond',id,type:'cancel',revision:2,operationId:'cancel-a'},auth('a'))).status,200);
 if(queue)await room.run({action:'request_refund_review',sessionId:id,personId:'a',revision:3},auth('host'));
 const event={id:12345,type:'REFUND',status:'REFUNDED',amount:5.5,transaction_id:'synthetic-verified'};
 const raw={id:'synthetic-verified',transaction_code:'tx-code',merchant_code:account.merchantAccountId,amount:5.5,currency:'EUR',status:'SUCCESSFUL'};
 const fetchImpl=async(url,o={})=>{
  assert.equal(o.headers.Authorization,'Bearer sandbox-fake');
  if(url.includes('/checkouts/'))return Response.json({id:'test-provider',merchant_code:account.merchantAccountId,checkout_reference:'test-claim',amount:5.5,currency:'EUR',status:'PAID',transactions:[raw]});
  if(url.includes('/refunds')){
   assert.equal(o.method,'POST');assert.equal(Object.values(state.refundReviews)[0].status,'sending');
   posts++;refunded=true;if(drop)throw Error('response lost');return new Response(null,{status:204});
  }
  if(url.includes('/receipts/')){
   if(!receiptAvailable)return new Response(null,{status:503});
   assert.ok(url.includes('tx_event_id=12345'));return Response.json({transaction_data:{transaction_id:raw.id,transaction_code:raw.transaction_code,merchant_code:raw.merchant_code,currency:'EUR',amount:'5.50',events:[{...event,amount:badAmount?1:5.5}]}});
  }
  return Response.json({...raw,events:refunded?[event]:[],refunded_amount:refunded?5.5:0});
 };
 const provider=who=>createSandboxRefundTransport({account,actor:{sandboxRefundContext:a=>room.sandboxRefundContext(a,service),claimSandboxRefund:a=>room.claimSandboxRefund(a,service),commitSandboxRefund:a=>room.commitSandboxRefund(a,service)},verifiedUserId:who,readSecret:async()=> 'sandbox-fake',fetchImpl});
 return {room,provider,get posts(){return posts},get state(){return structuredClone(state)},drop:()=>drop=true,noReceipt:()=>receiptAvailable=false,allowReceipt:()=>receiptAvailable=true,badAmount:()=>badAmount=true};
}
test('real durable paid cancellation, explicit authorized claim, verified full sandbox refund and member receipt',async()=>{
 const x=await setup();
 const result=await x.provider('host').issue(request);
 assert.equal(result.status,'refunded');assert.equal(x.posts,1);assert.equal(result.receipt.amountMinor,550);
 const a=(await x.room.run({action:'my_sessions'},auth('a'))).body.sessions[0];
 assert.equal(a.status,'cancelled');assert.equal(a.refundReceipt.amountMinor,550);assert.equal(a.paymentReceipt.amountMinor,550);
 assert.equal((await x.room.run({action:'my_sessions'},auth('b'))).body.sessions[0].refundReceipt,null);
 assert.equal((await x.provider('host').issue(request)).status,'already_refunded');assert.equal(x.posts,1);assert.equal(x.state.sessions[0].outbox.filter(n=>n.kind==='refund_confirmed').length,1);
});
test('member, wrong host, missing review and cutoff deny; no network POST',async()=>{
 const x=await setup();for(const who of ['a','b','other'])assert.equal((await x.provider(who).issue(request)).status,'review_required');
 assert.equal((await x.provider('host').issue({...request,confirmed:false})).status,'review_required');assert.equal(x.posts,0);
 const y=await setup({queue:false});assert.equal((await y.provider('host').issue(request)).status,'review_required');assert.equal(y.posts,0);
 const z=await setup({startsAt:3600000});assert.equal((await z.provider('host').issue(request)).status,'review_required');assert.equal(z.posts,0);
});
test('lost refund response, receipt unavailable then verified on recheck without another POST',async()=>{
 const x=await setup();x.drop();x.noReceipt();
 assert.equal((await x.provider('host').issue(request)).status,'review_required');assert.equal(x.posts,1);
 assert.equal((await x.provider('host').issue(request)).status,'review_required');assert.equal(x.posts,1);
 x.allowReceipt();assert.equal((await x.provider('host').reconcile(request)).status,'refunded');assert.equal(x.posts,1);
});
test('wrong receipt amount remains review and no repeated money request',async()=>{
 const x=await setup();x.badAmount();assert.equal((await x.provider('host').issue(request)).status,'review_required');
 assert.equal((await x.provider('host').reconcile(request)).status,'review_required');assert.equal(x.posts,1);
});
test('two host clicks claim exactly once',async()=>{
 const x=await setup();await Promise.all([x.provider('host').issue(request),x.provider('host').issue(request)]);assert.equal(x.posts,1);
});
import {createMemberSessionCentreHandoff} from '../../../base44/shared/memberSessionCentreHandoff.mjs';
test('verified refund creates a single scoped approved-template notification intent, not a send',async()=>{
 const x=await setup();await x.provider('host').issue(request);
 const session=x.state.sessions[0],notice=session.outbox.find(n=>n.kind==='refund_confirmed');let queued;
 const handoff=createMemberSessionCentreHandoff({resolveMember:async()=>({...scoped,person_id:'a',user_id:'a',active:true,verified:true}),resolveHost:async()=>null,findApprovedTemplates:async()=>[{...scoped,id:'template',brand_kit_id:'brand',status:'approved',owner_scope:'tenant',module:'MemberSessions',purpose:'member_session_refund_confirmation',approved_at:'2026-12-22',approved_by_user_id:'host'}],confirmApprovedBrand:async()=>true,claimQueue:async(_scope,row)=>{queued=row;return {status:'queued'};},clock:()=>20});
 const result=await handoff(scope,session,notice);
 assert.equal(result.status,'queued');assert.equal(queued.recipientUserId,'a');assert.equal(queued.purpose,'member_session_refund_confirmation');
 assert.doesNotMatch(JSON.stringify(queued),/synthetic-verified|tx-code/);
});
test('private actor scheduler uses durable next deadline, releases only unclaimed checkout and promotes FIFO',async()=>{
 let state,now=20;
 const room=createMemberSessionPrivateRoom({scope,clock:()=>now,paidRehearsal:true,storage:{get:async()=>structuredClone(state),put:async(k,v)=>state=structuredClone(v)}});
 const fixture={accounts:{a:{active:true,role:'member'},b:{active:true,role:'member'},host:{active:true,role:'host'}},groups:[{...scope,id:'group',active:true,personIds:['a','b']}],
 sessions:[{...scope,id,active:true,status:'registration_open',title:'Private Monday',hostUserId:'host',invitationGroupId:'group',startsAt:3*86400000,capacity:1,feeMinor:550,currency:'EUR',holdMs:5000,updatedAt:10,revision:0,queueSequence:0,outbox:[],processed:[],rows:{a:{personId:'a',status:'invited'},b:{personId:'b',status:'invited'}}}],
 members:Object.fromEntries(['a','b'].map(p=>[p,{access:{...scoped,id:'access-'+p,user_id:p,person_id:p,status:'active',permission_bundle:'member',relationship_type:'member'},person:{id:p,tenant_id:scope.tenantId,linked_user_id:p,full_name:'Practice '+p},membership:{...scoped,id:'membership-'+p,person_id:p,membership_season:scope.season,membership_status:'paid_active',relationship_type:'member'}}])),merchant:account};
 await room.initialize(fixture,service);
 await room.run({action:'respond',id,type:'accept',revision:0,operationId:'op-a'},auth('a'));
 await room.run({action:'respond',id,type:'accept',revision:1,operationId:'op-b'},auth('b'));
 assert.equal(await room.dueScheduler(auth('host')),null);
 assert.equal((await room.dueScheduler(service)).nextDueAt,5020);
 now=5030;
 const sweep=await room.dueScheduler(service);
 assert.equal(sweep.counts.updated,1);
 assert.equal((await room.run({action:'my_sessions'},auth('a'))).body.sessions[0].status,'expired');
 assert.equal((await room.run({action:'my_sessions'},auth('b'))).body.sessions[0].status,'offered');
 assert.ok(sweep.nextDueAt>now);
});
