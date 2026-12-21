import test from 'node:test';
import assert from 'node:assert/strict';
import {changeSession} from '../../src/lib/ccc/memberSessionJourney.mjs';
import {planMemberInvitationSchedule,planMemberSessionExpiry} from '../../base44/shared/memberSessionInvitationSchedule.mjs';
import {nativeSessionAttendanceCsv} from '../../src/lib/ccc/registrationExports.mjs';
import {planSessionCompetitionRoster} from '../../base44/shared/memberSessionCompetitionRoster.mjs';
const scope={tenantId:'t',clubId:'c',rehearsalId:'r',season:'2026-27',mode:'yellow'};
const group=ids=>[{...scope,id:'g',active:true,personIds:ids}];
const fixture=()=>({...scope,id:'s',active:true,status:'scheduled',invitationGroupId:'g',eligiblePersonIds:['a','b','c'],verifiedMasterPersonIds:['a','b','c'],activityRevision:1,capacity:1,feeMinor:550,currency:'EUR',holdMs:1000,startsAt:172800000,updatedAt:0,revision:0,rows:{},outbox:[],processed:[],queueSequence:0});
test('late subgroup additions are invited exactly once',()=>{
 const policy={...scope,approved:true,sessionId:'s',activityRevision:1,opensAt:100,reminderEnabled:false};
 const scan=(session,ids,now)=>planMemberInvitationSchedule({session,groups:group(ids),policy,scope,now});
 const a=scan(fixture(),['a'],100),b=scan(a,['a','b'],200);
 assert.equal(b.rows.b.status,'invited');assert.equal(b.outbox.length,2);
 assert.equal(scan(b,['a','b','unverified'],300),null);
});
test('expired offer advances eligible waiting list without reselling unresolved checkout',()=>{
 const s=fixture();s.rows={a:{personId:'a',status:'offered',expiresAt:1000,queueOrder:1},b:{personId:'b',status:'waiting',queueOrder:2},c:{personId:'c',status:'waiting',queueOrder:3}};
 const next=planMemberSessionExpiry({session:s,groups:group(['a','c']),scope,now:1000});
 assert.equal(next.rows.a.status,'expired');assert.equal(next.rows.c.status,'offered');assert.equal(next.rows.b.status,'waiting');
 s.rows.a.status='payment_due';const held=planMemberSessionExpiry({session:s,groups:group(['a','b','c']),scope,now:1000});
 assert.equal(held.rows.a.status,'payment_review');assert.equal(held.rows.b.status,'waiting');
});
test('verified payment after cancellation releases seat, alerts host, no booking receipt',()=>{
 const s=fixture();s.rows={a:{personId:'a',status:'payment_due',expiresAt:1000,acceptOperationId:'accept'},b:{personId:'b',status:'waiting',queueOrder:1}};
 const c=changeSession(s,{...scope,sessionId:'s',personId:'a',now:100,expectedRevision:0,operationId:'cancel',type:'cancel',actor:{type:'member',personId:'a'}});
 const p=changeSession(c,{...scope,sessionId:'s',personId:'a',now:200,expectedRevision:1,operationId:'settle',type:'verified_payment',actor:{type:'service'},reference:'verified',amountMinor:550,currency:'EUR',paymentOperationId:'accept'});
 assert.equal(p.rows.a.status,'cancelled');assert.equal(p.rows.a.refundDisposition,'host_review');assert.equal(p.rows.b.status,'offered');
 assert.ok(p.outbox.some(n=>n.kind==='host_paid_cancellation'));assert.ok(!p.outbox.some(n=>n.kind==='booking_confirmation'));
});
test('attendance export privacy and incomplete identity guard',()=>{
 const row={personId:'a',displayName:'Áine',status:'confirmed',attendanceStatus:'present',email:'private@example.com'};
 const csv=nativeSessionAttendanceCsv({booked:1,rows:[row,{personId:'b',displayName:'Waiting',status:'waiting'}]});
 assert.match(csv,/Áine.*Present/);assert.doesNotMatch(csv,/private|Waiting/);
 assert.throws(()=>nativeSessionAttendanceCsv({booked:1,rows:[{...row,displayName:'Name unavailable'}]}));
});
test('direct competition plan is idempotent and refuses active draw',()=>{
 for(const format of ['kotc','interclub','tournival']){
  const h={...scope,format,targetId:'draft',occurrenceId:'s',revision:1,playerIds:['a','b'],selection:'confirmed',...(format==='interclub'?{side:'pool'}:{})};
  const d={...scope,id:'draft',format,revision:1,status:'Draft',drawStarted:false,playStarted:false,fixtures:[],roster:[]};
  const result=planSessionCompetitionRoster({scope,handoff:h,draft:d,sourceRevision:1,targetRevision:1,apply:true});
  assert.equal(result.status,'applied');assert.equal(result.next.roster.length,2);
  assert.equal(planSessionCompetitionRoster({scope,handoff:h,draft:result.next,sourceRevision:1,targetRevision:2,apply:true}).status,'unchanged');
  assert.equal(planSessionCompetitionRoster({scope,handoff:h,draft:{...d,drawStarted:true},sourceRevision:1,targetRevision:1}).status,'locked');
 }
});
