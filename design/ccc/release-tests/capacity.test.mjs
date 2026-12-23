import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSessionPrivateRoom} from '../../../base44/shared/memberSessionPrivateRoom.mjs';
import {changeSession} from '../../../src/lib/ccc/memberSessionJourney.mjs';
import {createMemberSessionCentreHandoff} from '../../../base44/shared/memberSessionCentreHandoff.mjs';

const scope={tenantId:'tenant',clubId:'club',rehearsalId:'private',season:'2027',mode:'yellow'};
const scoped={tenant_id:'tenant',club_id:'club'};
const personIds=['a','b','c','d'];
const seed=(status='registration_open')=>({accounts:{host:{role:'host',active:true,canManageBookings:true},admin:{role:'admin',active:true},
 outsider:{role:'host',active:true,canManageBookings:true},...Object.fromEntries(personIds.map(id=>[id,{role:'member',active:true}]))},
 groups:[{...scope,id:'group',active:true,personIds}],
 sessions:[{...scope,id:'s1',active:true,status,title:'Example session',hostUserId:'host',invitationGroupId:'group',startsAt:400,capacity:1,feeMinor:550,currency:'EUR',holdMs:80,updatedAt:10,revision:1,queueSequence:3,outbox:[],processed:[],
  rows:{a:{personId:'a',status:'confirmed',paymentReference:'paid',paymentReceipt:{provider:'sumup',recordedAt:15,amountMinor:550,currency:'EUR'}},b:{personId:'b',status:'waiting',queueOrder:1},c:{personId:'c',status:'waiting',queueOrder:2},d:{personId:'d',status:'waiting',queueOrder:3}}}],
 members:Object.fromEntries(personIds.map(id=>[id,{
 access:{...scoped,id:'access-'+id,user_id:id,person_id:id,status:'active',permission_bundle:'member',relationship_type:'member'},
 person:{id,tenant_id:'tenant',linked_user_id:id,full_name:'Rehearsal '+id},
 membership:{...scoped,id:'membership-'+id,person_id:id,membership_season:'2027',membership_status:'paid_active',relationship_type:'member'},
 }]))});
const authenticated=userId=>({type:'authenticated',userId});
async function setup({now=20,status='registration_open',transform}={}){
 let state=null, writes=0, fail=false;
 const room=createMemberSessionPrivateRoom({scope,clock:()=>now,storage:{get:async()=>structuredClone(state),put:async(k,s)=>{if(fail)throw Error('write failed');state=structuredClone(s);writes++}}});
 const s=seed(status);if(transform)transform(s);
 assert.equal((await room.initialize(s,{type:'service'})).status,200);
 const run=(id,body)=>room.run(body,authenticated(id));
 const resize=(id,capacity,revision=1,operationId='resize')=>run(id,{action:'host_change_capacity',sessionId:'s1',capacity,revision,operationId,reason:'Adjust session limit'});
 return {resize,run,state:()=>state,writes:()=>writes,fail:()=>{fail=true}};
}
test('assigned host grows capacity, exact FIFO offers and host alert, paid booking unchanged',async()=>{
 const x=await setup();
 const r=await x.resize('host',3);assert.equal(r.body.status,'saved');assert.equal(r.body.revision,2);
 const s=x.state().sessions[0];assert.equal(s.capacity,3);assert.equal(s.rows.a.status,'confirmed');assert.equal(s.rows.a.paymentReference,'paid');
 assert.equal(s.rows.b.status,'offered');assert.equal(s.rows.c.status,'offered');assert.equal(s.rows.d.status,'waiting');
 assert.equal(s.outbox.filter(n=>n.kind==='waitlist_place_available').length,2);
 assert.deepEqual(s.outbox.filter(n=>n.kind==='host_capacity_waitlist_offer').map(n=>[n.personId,n.placesOffered,n.previousCapacity,n.capacity]),[['host',2,1,3]]);
 assert.equal(s.hostOverrides[0].by,'host');
 const again=await x.resize('host',3);assert.equal(again.body.status,'already_saved');assert.equal(x.writes(),2);
 const roster=await x.run('host',{action:'host_roster',activityId:'s1'});assert.equal(roster.body.roster.canChangeCapacity,true);assert.equal(roster.body.roster.booked,1);assert.equal(roster.body.roster.held,2);
});
test('refuses decreases below paid or offered/held commitments',async()=>{
 const x=await setup();await x.resize('host',3);
 const r=await x.resize('host',2,2,'reduce');assert.equal(r.body.status,'below_commitments');assert.equal(x.state().sessions[0].capacity,3);assert.equal(x.writes(),2);
});
test('super admin can change capacity; unrelated host and member cannot',async()=>{
 const x=await setup();assert.equal((await x.resize('a',3)).status,404);assert.equal((await x.resize('outsider',3)).status,404);
 assert.equal((await x.resize('admin',2)).body.status,'saved');assert.equal(x.writes(),2);
});
test('assigned host needs explicit booking-management grant',async()=>{
 const x=await setup({transform:s=>{s.accounts.host.canManageBookings=false}});
 assert.equal((await x.resize('host',3)).status,404);assert.equal(x.writes(),1);
});
test('two simultaneous conflicting edits: one takes effect, other stale',async()=>{
 const x=await setup();const r=await Promise.all([x.resize('host',2,1,'r1'),x.resize('admin',3,1,'r2')]);
 assert.deepEqual(r.map(e=>e.status).sort(),[200,409]);assert.equal(x.state().sessions[0].capacity,2);assert.equal(x.writes(),2);
});
test('same limit unchanged; zero, fractional, negative and beyond limit rejected',async()=>{
 const x=await setup();assert.equal((await x.resize('host',1)).body.status,'unchanged');
 for(const bad of [0,1.5,-1,501,'2'])assert.equal((await x.resize('host',bad)).status,404);assert.equal(x.writes(),1);
});
test('expired checkout remains protected pending authoritative reconciliation',async()=>{
 const x=await setup({transform:s=>{s.sessions[0].capacity=2;s.sessions[0].rows.b={personId:'b',status:'payment_due',expiresAt:19,acceptOperationId:'checkout'}}});
 assert.equal((await x.resize('host',1)).body.status,'below_commitments');assert.equal(x.state().sessions[0].rows.b.status,'payment_due');assert.equal(x.writes(),1);
});
test('active session permits change after start but does not offer expired places',async()=>{
 const x=await setup({now:401,status:'in_progress'});assert.equal((await x.resize('host',3)).body.status,'saved');
 assert.equal(x.state().sessions[0].rows.b.status,'waiting');assert.equal(x.state().sessions[0].outbox.length,0);
});
test('cancelled or completed event cannot be altered',async()=>{
 for(const status of ['completed','cancelled','archived','draft']){const x=await setup({status});assert.equal((await x.resize('host',2)).status,404)}
});
test('store failure returns unavailable and leaves no state or notifications changed',async()=>{
 const x=await setup();x.fail();assert.equal((await x.resize('host',3)).status,503);assert.equal(x.state().sessions[0].capacity,1);assert.equal(x.state().sessions[0].outbox.length,0);
});
test('pure reducer rejects a member attempting capacity action',()=>{
 const s={...seed().sessions[0],eligiblePersonIds:personIds};
 assert.throws(()=>changeSession(s,{...scope,sessionId:'s1',type:'change_capacity',capacity:3,expectedRevision:1,operationId:'bad',now:20,actor:{type:'member',personId:'a'},personId:'a'}),/not available/);
});
test('new capacity alert routes only to assigned host and requires approved tenant template',async()=>{
 const x=await setup();await x.resize('host',3);const raw=x.state().sessions[0];const session={...raw,eligiblePersonIds:personIds};const alert=session.outbox.find(n=>n.kind==='host_capacity_waitlist_offer');
 const queued=[];const handoff=createMemberSessionCentreHandoff({resolveHost:async(sc,id,user)=>({...scoped,active:true,verified:true,user_id:user,session_id:id}),resolveMember:async()=>{throw Error('wrong recipient')},
 findApprovedTemplates:async(sc,purpose)=>[{...scoped,id:'template',brand_kit_id:'brand',status:'approved',owner_scope:'tenant',module:'MemberSessions',purpose,approved_at:'yes',approved_by_user_id:'admin'}],
 confirmApprovedBrand:async()=>true,claimQueue:async(sc,intent)=>{queued.push(intent);return {status:'queued'}},clock:()=>20});
 assert.equal((await handoff(scope,session,alert)).status,'queued');assert.equal(queued[0].recipientUserId,'host');assert.equal(queued[0].fields.places_offered,2);assert.equal(queued[0].fields.capacity,3);assert.equal(queued[0].purpose,'member_session_host_capacity_offer');
});
