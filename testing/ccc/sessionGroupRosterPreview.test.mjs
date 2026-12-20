import test from 'node:test';
import assert from 'node:assert/strict';
import {previewSessionGroupMatches as preview} from '../../base44/shared/sessionGroupRosterPreview.mjs';
function fixture(){
 const common={tenant_id:'tenant',club_id:'clare'};
 const actor={authenticated:true,superAdmin:true,mode:'yellow',tenantId:'tenant',clubId:'clare',season:'2027'};
 const selectors={groupId:'draft',occurrenceIds:['wed7','wed8']};
 const bindings=selectors.occurrenceIds.map(o=>({...common,group_id:'draft',occurrenceId:o,spondGroupId:'main',spondEventId:'event-'+o}));
 const member={...common,id:'mem-1',person_id:'p1',membership_season:'2027',relationship_type:'member',membership_status:'paid_active'};
 const person={...common,id:'p1',primary_email:'person@example.test',mobile:'087 123 4567'};
 const snapshots=selectors.occurrenceIds.map((o,i)=>({occurrenceId:o,eventId:'event-'+o,groupId:'main',distributionConfirmed:true,recipients:[{memberId:'s1',email:person.primary_email,mobile:person.mobile},...(i?[{memberId:'s2'}]:[])]}));
 const calls=[];
 const make=(key,get)=>async(...args)=>{calls.push([key,...args]);return get(...args)};
 const readers={draftGroup:make('draft',()=>({...common,id:'draft',active:false})),
  sourceBindings:make('bindings',()=>bindings),confirmedInviteList:make('source',(_,b)=>snapshots.find(s=>s.occurrenceId===b.occurrenceId)),
  memberships:make('member',()=>({items:[member],has_more:false})),
  people:make('person',()=>({items:[person],has_more:false})),identityLinks:make('link',()=>({items:[],has_more:false}))};
 return {actor,selectors,readers,calls,snapshots,bindings,member,person,common};
}
test('counts only from both confirmed event distributions; no recipient data returned',async()=>{
 const f=fixture(), result=await preview(f);
 assert.deepEqual(result,{draftGroupId:'draft',sourceCount:2,invitations:3,matchedPeople:1,needsReview:1,duplicateInvitations:1,reviewReasons:{unconfirmed_identity:1}});
 assert.deepEqual(f.calls.map(([key])=>key),['draft','bindings','source','source','member','person','link']);
});
test('member, anonymous, or live actor is rejected before any source or master reads',async()=>{
 for(const patch of [{superAdmin:false},{mode:'live'},{authenticated:false}]){
  const f=fixture();f.selectors.superAdmin=true;Object.assign(f.actor,patch);
  await assert.rejects(preview(f),{code:'FORBIDDEN'});assert.deepEqual(f.calls,[]);
 }
});
test('draft group must be explicitly inactive and in club scope',async()=>{
 for(const patch of [{active:true},{club_id:'other'}]){
  const f=fixture();f.readers.draftGroup=async()=>({...f.common,id:'draft',active:false,...patch});
  await assert.rejects(preview(f),{code:'NOT_FOUND'});assert.deepEqual(f.calls,[]);
 }
});
test('another venue cannot be substituted in the request or in a provider response',async()=>{
 const f=fixture();f.selectors.occurrenceIds[1]='unbound';
 await assert.rejects(preview(f),{code:'SOURCE'});assert.deepEqual(f.calls.map(([key])=>key),['draft','bindings']);
 const f2=fixture();f2.snapshots[1].eventId='other';
 await assert.rejects(preview(f2),{code:'SOURCE'});assert.ok(!f2.calls.some(([k])=>k==='member'));
});
test('partial invite distribution is not an authoritative empty list',async()=>{
 const f=fixture();f.snapshots[1].distributionConfirmed=false;
 await assert.rejects(preview(f),{code:'SOURCE'});
});
test('shared Ennistymon draft rejects either half alone before reading invitees',async()=>{
 for(const slot of ['wed7','wed8']){
  const f=fixture();f.selectors.occurrenceIds=[slot];
  await assert.rejects(preview(f),{code:'SOURCE'});
  assert.deepEqual(f.calls.map(([key])=>key),['draft','bindings']);
 }
});
test('both slots can be submitted in reverse order but cannot reuse one Spond event',async()=>{
 const reversed=fixture();reversed.selectors.occurrenceIds=['wed8','wed7'];
 assert.equal((await preview(reversed)).sourceCount,2);
 const duplicate=fixture();duplicate.bindings[1].spondEventId=duplicate.bindings[0].spondEventId;
 await assert.rejects(preview(duplicate),{code:'SOURCE'});
 assert.deepEqual(duplicate.calls.map(([key])=>key),['draft','bindings']);
});
test('one distinct source suffices for a one-session draft',async()=>{
 const f=fixture();f.bindings.pop();f.selectors.occurrenceIds=['wed7'];
 const result=await preview(f);
 assert.equal(result.sourceCount,1);
 assert.equal(result.matchedPeople,1);
});
test('pages reach a member after row 100 without per-recipient reads',async()=>{
 const f=fixture(), cursors=[];
 f.readers.memberships=async(scope,opts)=>{
  assert.deepEqual(scope,{tenantId:'tenant',clubId:'clare',season:'2027'});assert.equal(opts.sort,'-created_date');cursors.push(opts.cursor);
  return opts.cursor?{items:[f.member],has_more:false}:{items:Array.from({length:100},(_,i)=>({...f.member,id:'seed-'+i,person_id:'unused-'+i})),has_more:true,next_cursor:'after-first'};
 };
 assert.equal((await preview(f)).matchedPeople,1);
 assert.deepEqual(cursors,[undefined,'after-first']);
});
test('repeated or wrong-scope rows stop, rather than silently accepting a partial read',async()=>{
 for(const wrong of [false,true]){
  const f=fixture(), rows=Array.from({length:100},(_,i)=>({...f.member,id:'seed-'+i}));
  f.readers.memberships=async()=>wrong?{items:[{...f.member,club_id:'other'}],has_more:false}:{items:rows,has_more:true,next_cursor:'repeated'};
  await assert.rejects(preview(f),{code:'INCOMPLETE'});
 }
});
