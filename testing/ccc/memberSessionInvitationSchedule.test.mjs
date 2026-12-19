import test from 'node:test';
import assert from 'node:assert/strict';
import {planMemberInvitationSchedule} from '../../base44/shared/memberSessionInvitationSchedule.mjs';
import {changeSession} from '../../src/lib/ccc/memberSessionJourney.mjs';
const scope={tenantId:'tenant',clubId:'club',rehearsalId:'private',mode:'yellow'};
const session={...scope,id:'s1',active:true,status:'scheduled',activityRevision:2,startsAt:400,updatedAt:10,
 revision:0,capacity:4,feeMinor:0,currency:'EUR',holdMs:90,rows:{},outbox:[],queueSequence:0,processed:[],invitationGroupId:'group'};
const policy={...scope,sessionId:'s1',activityRevision:2,approved:true,opensAt:50,reminderEnabled:true,remindAt:200};
const groups=[{...scope,id:'group',active:true,personIds:['member-a','member-b','member-c','member-d']}];
const run=(now,s=session,overrides={})=>planMemberInvitationSchedule({session:s,scope,policy,groups,now,...overrides});
test('opens approved native invitations once and reminds only eligible unanswered members',()=>{
 assert.equal(run(49),null);
 const invited=run(55);assert.equal(invited.outbox.length,4);
 assert.equal(run(56,invited),null);
 const response=(s,type,personId)=>changeSession(s,{...scope,sessionId:s.id,operationId:type,expectedRevision:s.revision,now:58,
  type,personId,actor:{type:'member',personId}});
 const responded=response(response(invited,'accept','member-a'),'decline','member-b');
 const changedGroups=[{...groups[0],personIds:['member-a','member-b','member-c']}];
 const reminded=run(201,responded,{groups:changedGroups});
 assert.deepEqual(reminded.outbox.filter(n=>n.kind==='unanswered_reminder').map(n=>n.personId),['member-c']);
 assert.equal(run(250,reminded),null);
});
test('late, cancelled, wrong scope, disabled or changed policies fail closed',()=>{
 const invited=run(55);
 assert.equal(run(400),null);
 assert.equal(run(55,{...session,status:'cancelled'}),null);
 assert.equal(run(55,session,{policy:{...policy,approved:false}}),null);
 assert.equal(run(55,session,{policy:{...policy,activityRevision:99}}),null);
 assert.equal(run(201,invited,{policy:{...policy,reminderEnabled:false}}),null);
 assert.equal(run(55,session,{groups:[{...groups[0],clubId:'other'}]}),null);
});
