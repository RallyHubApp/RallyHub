import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmedSpondInviteList as fromDetail} from '../../base44/shared/sessionGroupSpondSource.mjs';
const date='2027-01-06T19:00:00Z';
const binding={occurrenceId:'wed7',spondEventId:'event',spondGroupId:'group',startsAt:date};
const event={id:'event',startTimestamp:date,invitedMemberIds:['accepted','declined','unanswered','declined'],
 recipients:{group:{id:'group',members:[{memberId:'entire-group'}]},members:[
  {memberId:'accepted',profile:{email:'a@example.test'}},{memberId:'entire-group',email:'group@example.test'}]},
 responses:{acceptedIds:['accepted']}};
test('explicit invite list includes declined and unanswered and does not widen to the group',()=>{
 const snapshot=fromDetail(event,binding);
 assert.deepEqual(snapshot.recipients,[{memberId:'accepted',email:'a@example.test',mobile:''},{memberId:'declined'},{memberId:'unanswered'}]);
 assert.equal(snapshot.occurrenceId,'wed7');
});
test('wrong era of series, different group and cancelled occurrences cannot be sources',()=>{
 for(const bad of [{startTimestamp:'2027-01-13T19:00:00Z'},{recipients:{group:{id:'other'}}},{cancelled:true},{id:'other'}])
  assert.equal(fromDetail({...event,...bad},binding),null);
});
test('responses only or partial recipient lists are not taken as authoritative',()=>{
 for(const bad of [{invitedMemberIds:undefined},{invitedMemberCount:99},{nextCursor:'more'}, {distributionComplete:false}])
  assert.equal(fromDetail({...event,...bad},binding),null);
});
test('duplicate contact conflicts do not silently select the last record',()=>{
 assert.equal(fromDetail({...event,recipients:{...event.recipients,members:[{memberId:'accepted',email:'a@example.test'},{memberId:'accepted',email:'other@example.test'}]}},binding),null);
});
