import test from 'node:test';
import assert from 'node:assert/strict';
import {createWeeklyInviteRehearsal,planDueRehearsalInvitations} from '../../src/lib/ccc/memberWeeklyInvitationRehearsal.mjs';
const scope={mode:'yellow',tenantId:'tenant',clubId:'clare',rehearsalId:'fixture'};
const session=(id,changes={})=>({...scope,id,title:id,inviteAt:15,startsAt:90,invitationState:'scheduled',invitationGroupId:'wed',...changes});
const member=(personId,changes={})=>({...scope,personId,accountId:'test-'+personId,active:true,verified:true,...changes});
const group={...scope,id:'wed',active:true,personIds:['a','a','b','unverified','foreign','inactive','missing']};
test('one scan reads one batch; duplicate scans and simultaneous refreshes simulate each invite exactly once',async()=>{
 let reads=0;
 const batch={sessions:[session('wed7'),session('wed8'),session('later',{inviteAt:80}),session('done',{startsAt:40}),
  session('cancelled',{cancelled:true}),session('draft',{invitationState:'draft'}),session('wrong',{clubId:'other'})],
   groups:[group],members:[member('a'),member('b'),member('unverified',{verified:false}),member('inactive',{active:false}),member('foreign',{clubId:'other'})]};
 const rehearsal=createWeeklyInviteRehearsal({readBatch:async()=>{reads++;return batch;}});
 assert.deepEqual(await rehearsal.scan({...scope,mode:'red'},50),{planned:0,simulated:0,duplicates:0});
 assert.equal(reads,0);
 const attempts=await Promise.all([rehearsal.scan(scope,50),rehearsal.scan(scope,50)]);
 assert.equal(reads,2);assert.equal(attempts[0].simulated+attempts[1].simulated,4);
 assert.deepEqual(await rehearsal.scan(scope,51),{planned:4,simulated:0,duplicates:4});
 assert.equal(reads,3);
 assert.deepEqual(await rehearsal.scan(scope,81),{planned:6,simulated:2,duplicates:4});
 assert.equal(reads,4);
});
test('current group only receives new invitations; a verified late addition gets theirs without resending to others',async()=>{
 let batch={sessions:[session('wed7')],groups:[{...group,personIds:['a']}],members:[member('a'),member('b')]};
 const rehearsal=createWeeklyInviteRehearsal({readBatch:async()=>batch});
 assert.equal((await rehearsal.scan(scope,30)).simulated,1);
 batch={...batch,groups:[{...group,personIds:['a','b']}]};
 assert.deepEqual(await rehearsal.scan(scope,31),{planned:2,simulated:1,duplicates:1});
 batch={...batch,groups:[{...group,personIds:['b']}]};
 assert.deepEqual(await rehearsal.scan(scope,32),{planned:1,simulated:0,duplicates:1});
});
test('ambiguous accounts, duplicate occurrences and expired/inactive groups fail closed',()=>{
 const batch={sessions:[session('wed7'),session('wed8'),session('wed8')],groups:[group],
  members:[member('a'),member('other',{accountId:'test-a'}),member('b')]};
 const plans=planDueRehearsalInvitations(batch,scope,30);
 assert.equal(plans.length,1);assert.equal(plans[0].sessionId,'wed7');assert.deepEqual(plans[0].recipients,['test-b']);
 assert.equal(plans[0].deliveryState,'not_sent');
 for(const groups of [[],[{...group,active:false}],[group,group]])
  assert.deepEqual(planDueRehearsalInvitations({...batch,groups},scope,30),[]);
 assert.deepEqual(planDueRehearsalInvitations(batch,scope,90),[]);
});
