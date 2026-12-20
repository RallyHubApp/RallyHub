import test from 'node:test';
import assert from 'node:assert/strict';
import {createSessionGroupPreviewReaders} from '../../base44/shared/sessionGroupBase44Readers.mjs';
import {previewSessionGroupMatches as preview} from '../../base44/shared/sessionGroupRosterPreview.mjs';
import {planSessionGroupExportRoster as plan} from '../../base44/shared/sessionGroupRosterExportPlan.mjs';
const common={tenant_id:'tenant',club_id:'club'};
const actor={authenticated:true,superAdmin:true,mode:'yellow',tenantId:'tenant',clubId:'club',season:'2027'};
const scope={tenantId:actor.tenantId,clubId:actor.clubId,season:actor.season};
const row={name:'Áine Example',email:'aine@example.test',mobile:'085 123 4567',status:'Going'};
const person={...common,id:'person1',full_name:'Aine Example',primary_email:'aine@example.test',mobile:'+353851234567'};
const member={...common,id:'member1',person_id:person.id,membership_season:scope.season,membership_status:'paid_active',relationship_type:'member'};
function fixture(){
 const selectors={groupId:'draft',occurrenceIds:['wed7','wed8']};
 const bindings=selectors.occurrenceIds.map(occurrenceId=>({...common,group_id:'draft',occurrenceId,spondGroupId:'main',spondEventId:'event-'+occurrenceId,sourceFormat:'spond_participant_export',exportResponseCounts:{attending:1,unanswered:0,declined:0,waitlisted:0}}));
 const snapshots=bindings.map(b=>({sourceFormat:b.sourceFormat,distributionConfirmed:true,occurrenceId:b.occurrenceId,eventId:b.spondEventId,groupId:b.spondGroupId,recipients:[{...row}]}));
 const people=[{...person}],memberships=[{...member}],calls=[];
 const entities={
  SessionInvitationGroup:{filter:async(f)=>{assert.deepEqual(f,{id:'draft',...common,active:false});return [{...common,id:'draft',active:false}]}},
  Person:{filter:async(f)=>{calls.push('people');assert.deepEqual(f,{tenant_id:common.tenant_id});return {items:people,has_more:false}}},
  ClubMembership:{filter:async(f)=>{calls.push('memberships');assert.deepEqual(f,{...common,membership_season:'2027'});return {items:memberships,has_more:false}}},
  SpondIdentity:{filter:async()=>{throw Error('Export cannot use stable Spond member IDs')}},
 };
 const options={entities,getBindings:async()=>bindings,fetchDetail:async()=>{throw Error('Export route cannot use the API reader')},fetchExport:async(s,b)=>{assert.deepEqual(s,scope);calls.push('export');return snapshots.find(x=>x.occurrenceId===b.occurrenceId)}};
 return {actor:{...actor},selectors,bindings,snapshots,people,memberships,calls,options,readers:createSessionGroupPreviewReaders(options)};
}
test('official participant exports share the two Wednesday audiences with no contacts returned',async()=>{
 const f=fixture(),result=await preview(f);
 assert.deepEqual(result,{draftGroupId:'draft',sourceCount:2,invitations:2,matchedPeople:1,needsReview:0,duplicateInvitations:1,reviewReasons:{}});
 assert.deepEqual(f.calls,['export','export','memberships','people']);
 assert.doesNotMatch(JSON.stringify(result),/aine@example|Áine Example|085/);
});
test('only an exact server-selected source format may reach the export reader',async()=>{
 const f=fixture();f.bindings[0].sourceFormat='unknown';
 await assert.rejects(preview(f),{code:'SOURCE'});
 assert.deepEqual(f.calls,[]);
 const missing=fixture();delete missing.options.fetchExport;
 missing.readers=createSessionGroupPreviewReaders(missing.options);
 await assert.rejects(preview(missing),{code:'SOURCE'});
});
test('provider event or group mismatch and partial export fail before member reads',async()=>{
 for(const patch of [{eventId:'other'},{groupId:'other'},{distributionConfirmed:false}]){
  const f=fixture();Object.assign(f.snapshots[1],patch);
  await assert.rejects(preview(f),{code:'SOURCE'});
  assert.ok(!f.calls.includes('memberships'));
 }
});
test('every response count must match independently approved occurrence totals',async()=>{
 const f=fixture();f.bindings[1].exportResponseCounts.declined=1;
 await assert.rejects(preview(f),{code:'SOURCE'});
 const unknown=fixture();unknown.snapshots[0].recipients[0].status='unknown';
 await assert.rejects(preview(unknown),{code:'SOURCE'});
 const duplicate=fixture();duplicate.bindings[1].exportResponseCounts.declined=1;
 duplicate.snapshots[1].recipients.push({...row,status:"Can't go"});
 await assert.rejects(preview(duplicate),{code:'SOURCE'});
});
test('all statuses, including declined, unanswered and waiting, count as invitees',async()=>{
 const f=fixture();const b=f.bindings[0];b.exportResponseCounts={attending:0,unanswered:1,declined:1,waitlisted:1};
 f.snapshots[0].recipients=[{...row,status:'Not answered'},{name:'Second Example',status:"Can't go"},{name:'Third Example',status:'Waiting list'}];
 const result=await preview(f);assert.equal(result.invitations,4);assert.equal(result.needsReview,2);assert.equal(result.matchedPeople,1);
});
test('single-contact or inconsistent name is review only; shared aliases block both',async()=>{
 const f=fixture();f.snapshots[0].recipients[0].mobile='';f.snapshots[1].recipients[0].name='Different Name';
 let result=await preview(f);
 assert.deepEqual(result.reviewReasons,{manual_identity_review:1,name_discrepancy:1});
 assert.equal(result.matchedPeople,0);
 const shared=fixture();shared.people.push({...common,id:'person2',alternate_emails:[person.primary_email]});
 result=await preview(shared);assert.equal(result.reviewReasons.shared_contact,2);
});
test('duplicate current membership disallows draft candidate and ordinary member is denied',async()=>{
 const f=fixture();f.memberships.push({...member,id:'member2'});assert.equal((await preview(f)).reviewReasons.no_unique_active_membership,2);
 const denied=fixture();denied.actor.superAdmin=false;await assert.rejects(preview(denied),{code:'FORBIDDEN'});assert.deepEqual(denied.calls,[]);
});
test('one half, or one reused Spond occurrence, cannot make the shared group complete',async()=>{
 const f=fixture();f.selectors.occurrenceIds=['wed7'];await assert.rejects(preview(f),{code:'SOURCE'});assert.deepEqual(f.calls,[]);
 const dup=fixture();dup.bindings[1].spondEventId=dup.bindings[0].spondEventId;await assert.rejects(preview(dup),{code:'SOURCE'});
});
test('review row is privacy-minimised, not a live grant',()=>{
 const f=fixture();f.snapshots[0].recipients[0].mobile='';
 const result=plan({scope,snapshots:[{binding:f.bindings[0],snapshot:f.snapshots[0]}],people:f.people,memberships:f.memberships});
 assert.deepEqual(result,{personIds:[],review:[{occurrenceId:'wed7',groupId:'main',recipientNumber:1,reason:'manual_identity_review'}],duplicates:0});
});
