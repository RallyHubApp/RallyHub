import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSessionCentreHandoff} from '../../base44/shared/memberSessionCentreHandoff.mjs';

const scope={tenantId:'tenant',clubId:'club',rehearsalId:'private',mode:'yellow'};
const scoped={tenant_id:'tenant',club_id:'club'};
const notice=(kind,id,step,extra={})=>({key:JSON.stringify(['s1',id,kind,step]),kind,personId:id,sessionId:'s1',...extra});
function fixture(){
 const session={...scope,id:'s1',hostUserId:'host',revision:6,startsAt:100,title:'Monday',active:true,status:'scheduled',feeMinor:550,currency:'EUR',eligiblePersonIds:['a','b'],
  rows:{a:{status:'cancelled',paymentReference:'sensitive'},b:{status:'offered',queueOrder:1,expiresAt:55}},outbox:[
   notice('waitlist_place_available','b',1),
   notice('host_paid_cancellation','a','cancel',{sessionRevision:6,placesOffered:1}),
  ]};
 const queue=[];
 const f={session,queue,now:20,approve:true,matches:true,brand:true};
 const send=createMemberSessionCentreHandoff({clock:()=>f.now,
  resolveMember:async(_s,id)=>({...scoped,person_id:id,user_id:'member-'+id,active:true,verified:true}),
  resolveHost:async()=>({...scoped,session_id:'s1',user_id:f.matches?'host':'other',active:true,verified:true}),
  findApprovedTemplates:async(_s,purpose)=>[{...scoped,id:'template',brand_kit_id:'kit',module:'MemberSessions',
   owner_scope:'tenant',status:f.approve?'approved':'draft',purpose,approved_at:'timestamp',approved_by_user_id:'admin'}],
  confirmApprovedBrand:async()=>f.brand,
  claimQueue:async(_s,n)=>{
   if(queue.some(old=>old.sourceNoticeKey===n.sourceNoticeKey))return {status:'already_queued'};
   queue.push(n);return {status:'queued'};
  }});
 f.send=(i)=>send(scope,session,session.outbox[i]);return f;
}
test('paid cancellation and FIFO offer hand off to separate verified recipients with Centre templates',async()=>{
 const f=fixture();
 assert.equal((await f.send(0)).status,'queued');
 assert.equal((await f.send(1)).status,'queued');
 assert.equal((await f.send(1)).status,'already_queued');
 assert.deepEqual(f.queue.map(n=>[n.purpose,n.recipientUserId]),[
  ['member_session_waitlist_offer','member-b'],['member_session_host_cancellation','host']]);
 assert.doesNotMatch(JSON.stringify(f.queue.map(n=>n.fields)),/sensitive|personId|member-b/);
});
test('expired or replaced offer, missing template, stale host assignment and unapproved brand block queuing',async()=>{
 for(const [adjust,index,status] of [
  [f=>{f.now=55},0,'no_longer_due'],[f=>{f.session.rows.b.queueOrder++},0,'no_longer_due'],
  [f=>{f.approve=false},0,'template_required'],[f=>{f.matches=false},1,'review_required'],
  [f=>{f.brand=false},0,'template_required'],
 ]){
  const f=fixture();adjust(f);
  assert.equal((await f.send(index)).status,status);
  assert.equal(f.queue.length,0);
 }
});
test('paid and manually waived bookings queue clearly distinct confirmations exactly once',async()=>{
 const f=fixture();
 f.session.rows.a={status:'confirmed',paymentReference:'sensitive',paymentReceipt:{provider:'sumup',amountMinor:550,currency:'EUR',recordedAt:15}};
 f.session.rows.b={status:'confirmed',paymentWaived:true,acceptOperationId:'waiver'};
 f.session.outbox=[notice('booking_confirmation','a','sensitive'),notice('booking_confirmation','b','waiver')];
 for(const index of [0,1]){
  assert.equal((await f.send(index)).status,'queued');
  assert.equal((await f.send(index)).status,'already_queued');
 }
 assert.deepEqual(f.queue.map(n=>[n.recipientUserId,n.fields.payment_status,n.fields.payment_amount_minor]),[
  ['member-a','paid',550],['member-b','waived',undefined],
 ]);
 assert.doesNotMatch(JSON.stringify(f.queue.map(n=>n.fields)),/sensitive|waiver/);
});
