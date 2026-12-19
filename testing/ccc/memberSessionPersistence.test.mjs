import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openMemberSessionSqliteBackend} from './memberSessionSqliteBackend.mjs';
import {createMemberSessionTransactionalStore} from '../../base44/shared/memberSessionTransactionalStore.mjs';
import {createMemberSessionIsolatedGateway} from '../../base44/shared/memberSessionIsolatedGateway.mjs';
import {createMemberSessionCheckout} from '../../base44/shared/memberSessionCheckout.mjs';
import {createMemberSessionPaymentSettlement} from '../../base44/shared/memberSessionPaymentSettlement.mjs';
import {createMemberSessionCentreHandoff} from '../../base44/shared/memberSessionCentreHandoff.mjs';

const scope={tenantId:'tenant',clubId:'club',rehearsalId:'private',season:'2027',mode:'yellow'};
const scoped={tenant_id:'tenant',club_id:'club'};
const s1={...scope,id:'s1',active:true,status:'registration_open',title:'Monday session',hostUserId:'host',invitationGroupId:'group',startsAt:400,
 capacity:1,feeMinor:550,currency:'EUR',holdMs:80,updatedAt:10,revision:1,queueSequence:0,outbox:[],processed:[],
 rows:Object.fromEntries(['a','b'].map(personId=>[personId,{personId,status:'invited'}]))};
const accounts={a:{active:true,role:'member'},b:{active:true,role:'member'},host:{active:true,role:'host'},outsider:{active:true,role:'host'}};
const seed={accounts,groups:[{...scope,id:'group',active:true,personIds:['a','b']}],sessions:[s1],
 merchant:{...scope,provider:'sumup',merchantAccountId:'merchant',credentialSecretName:'TEST_ONLY'},
 members:Object.fromEntries(['a','b'].map(id=>[id,{
  access:{...scoped,id:'access-'+id,user_id:id,person_id:id,status:'active',permission_bundle:'member',relationship_type:'member'},
  person:{id,tenant_id:'tenant',linked_user_id:id,full_name:'Practice '+id,primary_email:'private@example.test'},
  membership:{...scoped,id:'membership-'+id,person_id:id,membership_season:'2027',membership_status:'paid_active',relationship_type:'member'},
 }]))};
const post=(accountId,body)=>new Request('https://yellow.example.test/bookings',{
 method:'POST',headers:{'x-test-account':accountId},body:JSON.stringify(body),
});
const update=(type,revision,operationId)=>({action:'respond',id:'s1',type,revision,operationId});

function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'rh-member-booking-')), file=join(dir,'private.sqlite');
 const open=[]; t.after(()=>{for(const entry of open)entry.close();rmSync(dir,{recursive:true,force:true})});
 const runtime={now:20,providerCalls:0};
 const clock=()=>runtime.now;
 function connection(){
  const raw=openMemberSessionSqliteBackend(file);open.push(raw);
  const store=createMemberSessionTransactionalStore(raw,{clock,uuid:()=> 'pay-record'});
  const startCheckout=createMemberSessionCheckout({repository:store.checkoutRepository,resolveAccount:store.resolveAccount,
   trustedReturnOrigin:'https://yellow.example.test',redirectUrl:'https://yellow.example.test/app/play',clock,
   makeReference:()=> 'stable-reference',lookupByReference:async()=>[],
   createCheckout:async request=>{runtime.providerCalls++;
    return {provider:'sumup',reference:request.reference,merchantAccountId:'merchant',providerStatus:'PENDING',
     checkoutUrl:'https://checkout.sumup.com/pay/private-token',checkoutId:'checkout-id'};
   }});
  const route=createMemberSessionIsolatedGateway({scope,store,clock,startCheckout,
   authenticate:async r=>({authenticated:true,accountId:r.headers.get('x-test-account'),tenantId:'tenant',clubId:'club'})});
  return {store,call:(id,b)=>route(post(id,b)),shutdown:()=>{open.splice(open.indexOf(raw),1);raw.close();}};
 }
 return {connection,runtime,clock};
}
test('real shared database survives restart and joins ordinary member checkout, assigned host, paid cancellation, FIFO and Centre queue',async t=>{
 const {connection,runtime,clock}=setup(t);
 let a=connection(),b=connection();
 assert.equal(a.store.initialize(scope,seed),true);
 assert.equal(b.store.initialize(scope,seed),false);
 const first=await Promise.all([a.call('a',update('accept',1,'a-one')),b.call('b',update('accept',1,'b-one'))]);
 assert.deepEqual(first.map(r=>r.status).sort(),[200,409]);
 const one=first[0].status===200?'a':'b', other=one==='a'?'b':'a';
 assert.equal((await b.call(other,update('accept',2,'queue'))).status,200);
 const c1=await a.call(one,{action:'checkout',id:'s1',revision:3,personId:other,amount:1});
 assert.equal((await c1.json()).status,'checkout_ready');
 a.shutdown();b.shutdown();
 a=connection();b=connection();
 const c2=await b.call(one,{action:'checkout',id:'s1',revision:3});
 assert.equal((await c2.json()).status,'checkout_ready');
 assert.equal(runtime.providerCalls,1);
 const pending=await b.store.loadCheckout(scope,'pay-record');
 assert.equal(pending.payment.personId,one);
 const settle=createMemberSessionPaymentSettlement({loadCheckout:a.store.loadCheckout,resolveAccount:a.store.resolveAccount,
  commit:a.store.commitSettlement,clock,retrievePayment:async()=>({provider:'sumup',normalizedStatus:'paid',merchantAccountId:'merchant',
   transactionId:'verified-ref',raw:{id:'checkout-id',checkout_reference:'stable-reference',merchant_code:'merchant',amount:5.5,currency:'EUR'}})});
 assert.equal((await settle(scope,'pay-record')).status,'booking_confirmed');
 assert.equal((await settle(scope,'pay-record')).status,'already_recorded');
 const host=await a.call('host',{action:'host_roster',activityId:'s1'});
 const roster=(await host.json()).roster;
 assert.equal(roster.booked,1);assert.equal(roster.waiting,1);
 assert.equal((await a.call('outsider',{action:'host_roster',activityId:'s1'})).status,404);
 assert.doesNotMatch(JSON.stringify(roster),/private@example|verified-ref/);
 runtime.now=25;
 assert.equal((await a.call(one,update('cancel',4,'cancel-paid'))).status,200);
 const player=await b.call(other,{action:'my_sessions'});
 assert.equal((await player.json()).sessions[0].status,'offered');
 const saved=(await b.store.loadCheckout(scope,'pay-record')).session;
 const centre=createMemberSessionCentreHandoff({clock,claimQueue:b.store.claimCentreIntent,
  resolveMember:async(_,person)=>({...scoped,active:true,verified:true,user_id:person,person_id:person}),
  resolveHost:async()=>({...scoped,active:true,verified:true,user_id:'host',session_id:'s1'}),
  findApprovedTemplates:async(_,purpose)=>[{...scoped,id:'template',brand_kit_id:'kit',module:'MemberSessions',purpose,
   status:'approved',owner_scope:'tenant',approved_at:'now',approved_by_user_id:'admin'}],
  confirmApprovedBrand:async()=>true});
 for(const type of ['waitlist_place_available','host_paid_cancellation']){
  const n=saved.outbox.find(n=>n.kind===type);
  assert.equal((await centre(scope,saved,n)).status,'queued');
  assert.equal((await centre(scope,saved,n)).status,'already_queued');
 }
});
test('revocation survives restart and prevents a stale valid member request',async t=>{
 const {connection}=setup(t);
 const a=connection();a.store.initialize(scope,seed);
 const ports=a.store.memberPorts(scope,'a'), identity=await ports.resolveActor();
 const access=await ports.readClubAccess(scope,'a'), master=await ports.readMasterMember(scope,'a'), snapshot=await ports.readSessionBundle(scope,{});
 let other=connection();assert.equal(other.store.revokeFixtureAccount(scope,'a'),true);other.shutdown();other=connection();
 const after=await other.call('a',update('accept',1,'late'));
 assert.equal(after.status,403);
 assert.equal(await ports.compareAndSwap(scope,{accountId:'a',personId:'a',sessionId:'s1',sessionRevision:1,
  actorMark:identity.mark,accessMark:access.mark,masterMark:master.mark,bundleMark:snapshot.mark},{...s1,revision:2}),false);
});
test('a restarted scheduler prepares invitations and unanswered reminders exactly once in durable storage',async t=>{
 const {connection,runtime}=setup(t);
 let a=connection();
 const policy={...scope,approved:true,activityRevision:3,sessionId:'s1',opensAt:30,reminderEnabled:true,remindAt:80};
 assert.equal(a.store.initialize(scope,{...seed,policies:{s1:policy},sessions:[{...s1,activityRevision:3,rows:{}}]}),true);
 assert.deepEqual(a.store.runDueInvitations(scope),{updated:0,invitations:0,reminders:0});
 runtime.now=40;
 assert.deepEqual(a.store.runDueInvitations(scope),{updated:1,invitations:2,reminders:0});
 a.shutdown();a=connection();
 assert.deepEqual(a.store.runDueInvitations(scope),{updated:0,invitations:0,reminders:0});
 assert.equal((await a.call('b',update('decline',2,'not-going'))).status,200);
 runtime.now=80;
 assert.deepEqual(a.store.runDueInvitations(scope),{updated:1,invitations:0,reminders:1});
 a.shutdown();a=connection();
 assert.deepEqual(a.store.runDueInvitations(scope),{updated:0,invitations:0,reminders:0});
});
test('host manual refund request survives restart and has no provider refund side effect',async t=>{
 const {connection,clock}=setup(t);let a=connection();
 a.store.initialize(scope,{...seed,accounts:{...accounts,host:{...accounts.host,canRefundSession:true}},
  sessions:[{...s1,startsAt:2*86400000}]});
 await a.call('a',update('accept',1,'accept'));
 assert.equal((await (await a.call('a',{action:'checkout',id:'s1',revision:2})).json()).status,'checkout_ready');
 const settle=createMemberSessionPaymentSettlement({loadCheckout:a.store.loadCheckout,resolveAccount:a.store.resolveAccount,
  commit:a.store.commitSettlement,clock,retrievePayment:async()=>({provider:'sumup',normalizedStatus:'paid',merchantAccountId:'merchant',
   transactionId:'verified-ref',raw:{id:'checkout-id',checkout_reference:'stable-reference',merchant_code:'merchant',amount:5.5,currency:'EUR'}})});
 assert.equal((await settle(scope,'pay-record')).status,'booking_confirmed');
 await a.call('a',update('cancel',3,'cancel'));
 const request={action:'request_refund_review',sessionId:'s1',personId:'a',revision:4,amountMinor:4000,role:'admin'};
 assert.equal((await a.call('b',request)).status,404);
 assert.equal((await a.call('outsider',request)).status,404);
 assert.equal((await (await a.call('host',request)).json()).status,'queued');
 a.shutdown();a=connection();
 assert.equal((await (await a.call('host',request)).json()).status,'already_queued');
 assert.equal((await a.store.loadCheckout(scope,'pay-record')).payment.status,'paid');
});
test('host one-off invitation stays on that occurrence; check-in and no-show never modify RSVP or capacity',async t=>{
 const {connection,runtime}=setup(t);
 let a=connection();
 const s2={...s1,id:'s2',title:'Other session',rows:{}};
 const primary={...s1,feeMinor:0,rows:{a:{personId:'a',status:'invited'}}};
 a.store.initialize(scope,{...seed,groups:[{...seed.groups[0],personIds:['a']}],sessions:[primary,s2]});
 const hostInvite={action:'host_invite_member',sessionId:'s1',personId:'b',revision:1,operationId:'invite-b'};
 assert.deepEqual((await (await a.call('b',{action:'my_sessions'})).json()).sessions,[]);
 assert.equal((await a.call('outsider',hostInvite)).status,404);
 assert.equal((await a.call('host',{...hostInvite,personId:'another-club'})).status,404);
 assert.equal((await (await a.call('host',hostInvite)).json()).status,'saved');
 assert.equal((await (await a.call('host',hostInvite)).json()).status,'already_saved');
 a.shutdown();a=connection();
 assert.deepEqual((await (await a.call('b',{action:'my_sessions'})).json()).sessions.map(r=>r.id),['s1']);
 assert.equal((await a.call('b',update('accept',2,'b-accept'))).status,200);
 const attend=(status,revision,op)=>({action:'host_attendance',sessionId:'s1',personId:'b',revision,operationId:op,attendanceStatus:status});
 assert.equal((await a.call('host',attend('no_show',3,'too-early'))).status,404);
 assert.equal((await a.call('b',attend('present',3,'impersonation'))).status,404);
 assert.equal((await (await a.call('host',attend('present',3,'check-in'))).json()).status,'saved');
 runtime.now=401;
 assert.equal((await (await a.call('host',attend('no_show',4,'host-correct'))).json()).status,'saved');
 const roster=(await (await a.call('host',{action:'host_roster',activityId:'s1'})).json()).roster;
 assert.equal(roster.booked,1);
 assert.equal(roster.rows.find(row=>row.personId==='b').status,'confirmed');
 assert.equal(roster.rows.find(row=>row.personId==='b').attendanceStatus,'no_show');
 assert.doesNotMatch(JSON.stringify(roster),/private@example|host-correct|invite-b/);
});
test('targeted official notices and member discussion are separate, scoped and persistent',async t=>{
 const {connection,clock}=setup(t);let a=connection();
 a.store.initialize(scope,seed);
 const official={action:'host_queue_message',sessionId:'s1',revision:1,operationId:'announcement',
  audience:'selected',selected:['a','outsider'],kind:'announcement',messageText:'Bring your paddle.'};
 const post=(id,text)=>({action:'session_post_comment',sessionId:'s1',operationId:id,text});
 assert.equal((await a.call('b',official)).status,404);
 assert.equal((await a.call('outsider',post('no','not allowed'))).status,404);
 const res=await a.call('host',official);assert.equal((await res.json()).count,1);
 assert.equal((await (await a.call('host',official)).json()).status,'already_queued');
 assert.equal((await (await a.call('b',post('comment','I can bring two.'))).json()).status,'saved');
 assert.equal((await (await a.call('b',post('comment','I can bring two.'))).json()).status,'already_saved');
 a.shutdown();a=connection();
 const read=await a.call('a',{action:'session_comments',sessionId:'s1'});
 assert.deepEqual((await read.json()).comments,[{id:1,displayName:'Practice b',text:'I can bring two.',at:20}]);
 const snapshot=await a.store.memberPorts(scope,'a').readSessionBundle(scope,{sessionId:'s1'});
 const session={...snapshot.sessions[0],eligiblePersonIds:['a','b']};
 const [notice]=session.outbox;
 assert.equal(notice.personId,'a');assert.equal(notice.kind,'host_targeted_announcement');
 const centre=createMemberSessionCentreHandoff({clock,claimQueue:a.store.claimCentreIntent,
  resolveMember:async(_,person)=>({...scoped,active:true,verified:true,user_id:person,person_id:person}),
  resolveHost:async()=>null,findApprovedTemplates:async(_,purpose)=>[{...scoped,id:'template',brand_kit_id:'kit',
   module:'MemberSessions',purpose,status:'approved',owner_scope:'tenant',approved_at:'now',approved_by_user_id:'admin'}],
  confirmApprovedBrand:async()=>true});
 assert.equal((await centre(scope,session,notice)).status,'queued');
 a.store.revokeFixtureAccount(scope,'a');
 assert.equal((await centre(scope,session,notice)).status,'review_required');
 assert.equal((await a.call('a',{action:'session_comments',sessionId:'s1'})).status,404);
});
test('one volunteer place is not overbooked; browser-facing member data omits other volunteers',async t=>{
 const {connection}=setup(t);let a=connection();const b=connection();a.store.initialize(scope,seed);
 const task=(type,revision,operationId,taskId='nets')=>({action:'session_change_task',sessionId:'s1',type,revision,operationId,taskId,title:'Set up nets',capacity:1});
 assert.equal((await a.call('outsider',task('create',1,'nets'))).status,404);
 assert.equal((await (await a.call('host',task('create',1,'nets'))).json()).status,'saved');
 const first=await Promise.all([a.call('a',task('join',2,'a-volunteer')),b.call('b',task('join',2,'b-volunteer'))]);
 assert.deepEqual(first.map(r=>r.status).sort(),[200,409]);
 const one=first[0].status===200?'a':'b',other=one==='a'?'b':'a';
 assert.equal((await (await b.call(other,task('join',3,'retry'))).json()).status,'task_full');
 a.shutdown();a=connection();
 const read={action:'session_tasks',sessionId:'s1'};
 const member=(await (await a.call(other,read)).json()).tasks[0];
 const host=(await (await a.call('host',read)).json()).tasks[0];
 assert.equal(member.filled,1);assert.equal(member.joined,false);
 assert.equal(Object.hasOwn(member,'volunteers'),false);
 assert.deepEqual(host.volunteers,[{personId:one,name:'Practice '+one}]);
 assert.equal((await (await a.call(one,task('release',3,'release'))).json()).status,'saved');
 assert.equal((await (await a.call(other,task('join',4,'other-join'))).json()).status,'saved');
 assert.equal((await (await a.call('host',task('close',5,'host-closes'))).json()).status,'saved');
 assert.equal((await (await a.call('host',read)).json()).tasks[0].closed,true);
});
test('sporting preview stages current checked-in names and canonical Player IDs internally; no draft writes',async t=>{
 const {connection}=setup(t);let a=connection();
 const ids=['a','b','c','d','e'], rows={}, attendance={}, members={}, accountMap={...accounts};
 for(const id of ids){
  const access={...scoped,id:'access-'+id,user_id:id,person_id:id,status:'active',relationship_type:'member',permission_bundle:'member'};
  members[id]={access,person:{id,tenant_id:'tenant',full_name:'Practice '+id},membership:{
   ...scoped,id:'m-'+id,membership_season:'2027',person_id:id,membership_status:'paid_active',relationship_type:'member'}};
  accountMap[id]={active:true,role:'member'};
  rows[id]={personId:id,status:'confirmed',paymentReference:'ref-'+id};
  attendance[id]={status:id==='e'?'no_show':'present',by:'host',at:10};
 }
 const sportsPlayers=ids.map(id=>({...scoped,id:'player-'+id,person_id:id,status:'Active',relationship_type:'member',relationship_status:'active'}));
 a.store.initialize(scope,{...seed,accounts:accountMap,members,sessions:[{...s1,capacity:8,rows,attendance}],
  groups:[{...seed.groups[0],personIds:ids}],sportLinks:{s1:{...scoped,activity_id:'s1',approved:true,format:'kotc',
   target_id:'private-draft',target_status:'Draft',title:'KOTC practice'}},sportsPlayers});
 const get={action:'sport_roster',sessionId:'s1'},stage={action:'sport_stage_roster',sessionId:'s1',revision:1};
 assert.equal((await a.call('b',get)).status,404);
 assert.equal((await a.call('outsider',stage)).status,404);
 const response=await(await a.call('host',get)).json();
 assert.equal(response.status,'ready');assert.equal(response.preview.count,4);
 assert.doesNotMatch(JSON.stringify(response),/private-draft|player-a|ref-a|Practice e/);
 assert.equal((await (await a.call('host',stage)).json()).status,'staged');
 a.shutdown();a=connection();
 assert.equal((await (await a.call('host',stage)).json()).status,'already_staged');
 await a.call('host',{action:'host_attendance',sessionId:'s1',personId:'a',revision:1,operationId:'undo-attend',attendanceStatus:'unmarked'});
 assert.equal((await (await a.call('host',get)).json()).status,'not_enough_players');
});
test('shared club and session polls persist and remain isolated by tenant and club with identical IDs',async t=>{
 const {connection,runtime}=setup(t);let a=connection();
 a.store.initialize(scope,{...seed,accounts:{...seed.accounts,admin:{role:'admin',active:true}}});
 const poll=(type,props={})=>({action:'rallyhub_poll',source:'MemberSessions',sourceId:'s1',type,...props});
 const create={operationId:'poll1',title:'Which time suits?',options:['Early','Late'],multiple:false,resultsVisibility:'after_vote',closesAt:60};
 assert.equal((await a.call('b',poll('create',create))).status,404);
 assert.equal((await a.call('outsider',poll('create',create))).status,404);
 const res=await a.call('host',poll('create',create));assert.equal((await res.json()).status,'saved');
 assert.deepEqual((await (await a.call('b',poll('list'))).json()).polls,[]);
 assert.equal((await (await a.call('host',poll('open',{pollId:'poll1',revision:0,operationId:'open'}))).json()).poll.status,'open');
 const prior=(await (await a.call('a',poll('list'))).json()).polls[0];
 assert.equal(Object.hasOwn(prior,'results'),false);
 const votes=await Promise.all([
  a.call('a',poll('vote',{pollId:'poll1',operationId:'a-first',ballotRevision:0,selected:['o1']})),
  a.call('b',poll('vote',{pollId:'poll1',operationId:'b-first',ballotRevision:0,selected:['o1']})),
 ]);
 assert.deepEqual(votes.map(r=>r.status),[200,200]);
 const update=poll('vote',{pollId:'poll1',operationId:'a-change',ballotRevision:1,selected:['o2']});
 const changed=(await (await a.call('a',update)).json()).poll;
 assert.deepEqual(changed.results,{voters:2,counts:[{id:'o1',votes:1},{id:'o2',votes:1}]});
 assert.equal((await (await a.call('a',update)).json()).status,'already_saved');
 assert.equal((await a.call('a',poll('vote',{pollId:'poll1',operationId:'stale',ballotRevision:1,selected:['o2']}))).status,409);
 a.shutdown();a=connection();
 const saved=(await (await a.call('a',poll('list'))).json()).polls[0];assert.deepEqual(saved.selected,['o2']);
 assert.doesNotMatch(JSON.stringify(saved),/recipient_person_ids|personId|ballots|created_by|submitted_at/);
 const club={source:'Club',sourceId:'ignore-client-club'};
 assert.equal((await (await a.call('admin',poll('create',{...create,...club,operationId:'club-poll',multiple:true,resultsVisibility:'closed_only'}))).json()).status,'saved');
 assert.equal((await (await a.call('admin',poll('open',{...club,pollId:'club-poll',operationId:'club-open',revision:0}))).json()).status,'saved');
 const both=await a.call('a',poll('vote',{...club,pollId:'club-poll',operationId:'club-vote',ballotRevision:0,selected:['o1','o2']}));
 assert.deepEqual((await both.json()).poll.selected,['o1','o2']);
 // Same poll/person/club IDs in a different sport tenant do not return data.
 const other={...scope,tenantId:'tennis-tenant'}, scoped2={...scoped,tenant_id:other.tenantId};
 const otherSeed={...seed,sessions:[],groups:[],members:{a:{
  person:{id:'a',tenant_id:other.tenantId},access:{...seed.members.a.access,...scoped2},
  membership:{...seed.members.a.membership,...scoped2}}}};
 a.store.initialize(other,otherSeed);
 assert.deepEqual(a.store.pollAction(other,'a',{type:'Club',id:other.clubId},{type:'list'}).polls,[]);
 assert.equal(a.store.pollAction(other,'a',{type:'Club',id:other.clubId},{type:'vote',pollId:'club-poll',
  operationId:'wrong-tenant',ballotRevision:0,selected:['o1']}).status,'not_available');
 const sister={...scope,clubId:'sister-club'}, sisterFields={...scoped,club_id:sister.clubId};
 a.store.initialize(sister,{...seed,groups:[],sessions:[],members:{a:{
  person:seed.members.a.person,access:{...seed.members.a.access,...sisterFields},membership:{...seed.members.a.membership,...sisterFields},
 }}});
 assert.deepEqual(a.store.pollAction(sister,'a',{type:'Club',id:sister.clubId},{type:'list'}).polls,[]);
 runtime.now=60;assert.equal((await (await a.call('a',poll('list'))).json()).polls[0].status,'closed');
 assert.equal((await a.call('a',poll('vote',{pollId:'poll1',operationId:'late',ballotRevision:2,selected:[]}))).status,404);
 assert.equal(a.store.revokeFixtureAccount(scope,'a'),true);
 assert.equal((await a.call('a',poll('list'))).status,404);
});
test('host override records a confirmed member request and releases the next eligible FIFO place',async t=>{
 const {connection}=setup(t);const a=connection();
 a.store.initialize(scope,{...seed,accounts:{...accounts,host:{...accounts.host,canManageBookings:true}},sessions:[{
  ...s1,feeMinor:0,queueSequence:1,rows:{a:{personId:'a',status:'confirmed'},b:{personId:'b',status:'waiting',queueOrder:1}},
 }]});
 const cancel={action:'host_cancel_booking',sessionId:'s1',personId:'a',revision:1,operationId:'host-release',
  confirmAtMemberRequest:true,reason:'Member asked by phone.'};
 assert.equal((await a.call('outsider',cancel)).status,404);
 assert.equal((await a.call('host',{...cancel,confirmAtMemberRequest:false})).status,404);
 assert.equal((await (await a.call('host',cancel)).json()).status,'cancelled');
 assert.equal((await (await a.call('host',cancel)).json()).status,'already_saved');
 const b=(await (await a.call('b',{action:'my_sessions'})).json()).sessions[0];assert.equal(b.status,'offered');
 const {sessions:[row]}=await a.store.memberPorts(scope,'a').readSessionBundle(scope,{sessionId:'s1'});
 assert.equal(row.hostOverrides[0].reason,'Member asked by phone.');
 assert.equal(row.outbox.filter(n=>n.kind==='waitlist_place_available').length,1);
 assert.equal(row.outbox.filter(n=>n.kind==='booking_cancelled_by_host').length,1);
 assert.doesNotMatch(JSON.stringify(b),/Member asked|host-release/);
});
test('guest handoff requires exact shared-capacity link and stages review only with no private fields or reservation',async t=>{
 const {connection}=setup(t);const a=connection();
 const policy={...scoped,activity_id:'s1',approved:true,guests_enabled:true,require_approval:true,require_waiver:true,require_code:true,
  require_privacy:true,require_cancellation_consent:true,allowed_experience_levels:['experienced']};
 const link={...scoped,id:'guest-link',activity_id:'s1',active:true,starts_at:400,venue_id:'hall',
  capacity:1,fee_minor:550,currency:'EUR',payment_method:'sumup',token:'not-public',capacity_owner:'shared_session_ledger',shared_capacity_verified:true};
 const guest={...scoped,id:'guest-request',status:'pending_approval',experience_level:'experienced',requested_activity_id:'s1',
  full_name:'Practice guest',request_token:'private-token',email:'private@example.test',medical_note:'private health'};
 a.store.initialize(scope,{...seed,accounts:{...accounts,host:{...accounts.host,canManageGuests:true}},
  sessions:[{...s1,venueId:'hall'}],guestConfig:{s1:{policy,link,requests:[guest]}}});
 const ask={action:'host_guest_requests',sessionId:'s1'},stage={action:'host_stage_guest',sessionId:'s1',guestRequestId:'guest-request',revision:1};
 assert.equal((await a.call('a',ask)).status,404);
 assert.equal((await a.call('outsider',stage)).status,404);
 const shown=await (await a.call('host',ask)).json();
 assert.deepEqual(shown.rows,[{id:'guest-request',name:'Practice guest',status:'ready_for_guest_review'}]);
 assert.doesNotMatch(JSON.stringify(shown),/token|private@example|medical/);
 assert.equal((await (await a.call('host',stage)).json()).status,'staged');
 assert.equal((await (await a.call('host',stage)).json()).status,'already_staged');
 const roster=(await (await a.call('host',{action:'host_roster',activityId:'s1'})).json()).roster;
 assert.equal(roster.booked,0);assert.equal(roster.held,0);
 const sister={...scope,clubId:'other'}, f={...scoped,club_id:'other'};
 a.store.initialize(sister,{...seed,accounts:{...accounts,host:{...accounts.host,canManageGuests:true}},
  sessions:[{...s1,clubId:'other',venueId:'hall'}],groups:[],guestConfig:{s1:{policy:{...policy,...f},link:{...link,...f,shared_capacity_verified:false},requests:[{...guest,...f}]}}});
 const blocked=a.store.guestHandoff(sister,'host',{type:'stage',sessionId:'s1',guestRequestId:'guest-request',revision:1});
 assert.equal(blocked.status,'requires_shared_capacity');
});
