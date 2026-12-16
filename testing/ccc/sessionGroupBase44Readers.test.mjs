import test from 'node:test';
import assert from 'node:assert/strict';
import {createSessionGroupPreviewReaders as readers} from '../../base44/shared/sessionGroupBase44Readers.mjs';
import {previewSessionGroupMatches} from '../../base44/shared/sessionGroupRosterPreview.mjs';
test('reader, exact Spond detail and matching preview compose with scoped Base44 reads', async()=>{
 const actor={authenticated:true,superAdmin:true,mode:'yellow',tenantId:'tenant',clubId:'clare',season:'2027'};
 const scope={tenant_id:'tenant',club_id:'clare'};
 const groupId='draft', occurrenceId='wed-7', startsAt='2027-01-06T19:00:00Z';
 const opts={limit:100,sort:'-created_date'};
 const hits=[];
 const entity=(name,rows)=>({filter:async(...args)=>{hits.push([name,...args]);return name==='group'?rows:{items:rows,has_more:false}}});
 const ports=readers({
  entities:{SessionInvitationGroup:entity('group',[{...scope,id:groupId,active:false}]),
   ClubMembership:entity('membership',[{...scope,id:'m1',person_id:'p1',membership_season:'2027',relationship_type:'member',membership_status:'paid_active'}]),
   Person:entity('person',[{...scope,id:'p1',primary_email:'player@example.test',mobile:'087 123 4567'}]),
   SpondIdentity:entity('link',[])},
  getBindings:async(_,group)=>[{...scope,group_id:group,occurrenceId,startsAt,spondEventId:'event',spondGroupId:'spond'}],
  fetchDetail:async(_,id)=>({id,startTimestamp:startsAt,invitedMemberIds:['invite'],recipients:{group:{id:'spond'},members:[{memberId:'invite',email:'player@example.test',mobile:'0871234567'}]}}),
 });
 const result=await previewSessionGroupMatches({actor,selectors:{groupId,occurrenceIds:[occurrenceId]},readers:ports});
 assert.equal(result.matchedPeople,1);
 assert.deepEqual(hits,[
  ['group',{id:groupId,...scope,active:false},'-created_date',2],
  ['membership',{...scope,membership_season:'2027'},opts],
  ['person',{tenant_id:'tenant'},opts],
  ['link',{...scope,match_status:'matched'},opts],
 ]);
});