import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeMemberSessionOccurrence,planMemberSessionOccurrence} from '../../base44/shared/memberSessionOccurrenceSetup.mjs';
const scoped={tenant_id:'tenant',club_id:'club'};
const input=()=>({scope:{tenantId:'tenant',clubId:'club'},now:Date.parse('2027-03-19T13:00:00Z'),
 activity:{...scoped,id:'session1',type:'session',revision:4,status:'registration_open',capacity:18,
  starts_at:'2027-03-29T18:00:00Z',ends_at:'2027-03-29T19:30:00Z'},
 group:{...scoped,id:'group1',revision:8,active:true,master_person_ids_verified:true,member_person_ids:['p1','p2']},
 policy:{...scoped,activity_id:'session1',activity_revision:4,revision:2,approved:true,invitation_group_id:'group1',
  fee_minor:550,currency:'EUR',hold_ms:3600000,timezone:'Europe/Dublin'}});
test('provisions an empty ledger from the approved fee and existing schedule, without opening invitations',()=>{
 const i=input(),p=planMemberSessionOccurrence(i);
 assert.equal(p.kind,'create');assert.equal(p.record.booking_state.feeMinor,550);
 assert.equal(p.record.booking_state.invitationGroupId,'group1');
 assert.deepEqual(p.record.booking_state.outbox,[]);
 const before=input();before.activity.starts_at='2027-03-25T19:00:00Z';before.activity.ends_at='2027-03-25T20:30:00Z';
 assert.equal(planMemberSessionOccurrence(before).kind,'create');
 assert.equal(new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',hour:'numeric',minute:'numeric'}).format(Date.parse(i.activity.starts_at)),
  new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',hour:'numeric',minute:'numeric'}).format(Date.parse(before.activity.starts_at)));
});
test('changed fee and cancellation do not reset existing bookings; stale, wrong club or legacy group fail closed',()=>{
 const i=input(),record=planMemberSessionOccurrence(i).record;
 assert.deepEqual(planMemberSessionOccurrence({...i,existing:record}),{kind:'unchanged'});
 i.policy.fee_minor=650;
 assert.equal(planMemberSessionOccurrence({...i,existing:record}).reason,'existing_ledger_requires_reconciliation');
 i.activity.status='cancelled';
 assert.equal(planMemberSessionOccurrence({...i,existing:record}).reason,'cancelled_with_existing_ledger');
 assert.equal(planMemberSessionOccurrence(i).kind,'skip');
 const other=input();other.group.club_id='other';
 assert.equal(planMemberSessionOccurrence(other).reason,'unverified_subgroup');
 const legacy=input();delete legacy.group.member_person_ids;
 assert.equal(planMemberSessionOccurrence(legacy).reason,'unverified_subgroup');
});
test('idempotent creation uses only the atomic scoped port and passes authoritative revisions',async()=>{
 const i=input();
 assert.equal((await initializeMemberSessionOccurrence(i,{})).reason,'atomic_initialization_unavailable');
 let saved;
 const repo={supportsAtomicScopedInitialization:true,async initializeOnce(guard,record){
  assert.deepEqual(guard,{...i.scope,activityId:'session1',activityRevision:4,groupId:'group1',groupRevision:8,policyRevision:2});
  if(saved)return JSON.stringify(saved)===JSON.stringify(record)?'identical':'conflict';
  saved=record;return 'created';
 }};
 assert.deepEqual(await Promise.all([initializeMemberSessionOccurrence(i,repo),initializeMemberSessionOccurrence(i,repo)]),[{kind:'created'},{kind:'unchanged'}]);
});
