import test from 'node:test';
import assert from 'node:assert/strict';
import {planSessionGroupRoster} from '../../base44/shared/sessionGroupRosterPlan.mjs';
const scope={tenantId:'tenant',clubId:'clare',season:'2027'};
const m=(person_id,changes={})=>({id:'m-'+person_id,person_id,tenant_id:'tenant',club_id:'clare',membership_season:'2027',relationship_type:'member',membership_status:'paid_active',...changes});
const person=(id,changes={})=>({id,tenant_id:'tenant',full_name:'Same Name',...changes});
const p1=person('1',{primary_email:'one@example.test',mobile:'087 123 4567'});
const source=(recipients,changes={})=>({groupId:'spond',occurrenceId:'wed7',distributionConfirmed:true,recipients,...changes});
const row={memberId:'member-a',email:'ONE@example.test',mobile:'+353 87 123 4567'};
const link=(changes={})=>({member_id:'m-1',tenant_id:'tenant',club_id:'clare',spond_group_id:'spond',spond_member_id:'member-a',match_status:'matched',match_method:'manual',last_verified_at:'2026-12-15T00:00:00Z',...changes});
const plan=(overrides={})=>planSessionGroupRoster({scope,occurrences:[source([row])],memberships:[m('1')],people:[p1],links:[],...overrides});
test('Ennistymon 7 and 8 share a draft union, deduped by source identity',()=>{
  const p2=person('2',{primary_email:'two@example.test',mobile:'085 765 4321'});
  const result=plan({occurrences:[source([row]),source([row,{memberId:'member-b',email:p2.primary_email,mobile:p2.mobile}],{occurrenceId:'wed8'})],memberships:[m('1'),m('2')],people:[p1,p2]});
  assert.deepEqual(result,{personIds:['1','2'],review:[],duplicates:1});
});
test('a shared contact is not sufficient even when other details appear to fit',()=>{
  const result=plan({people:[p1,person('2',{primary_email:p1.primary_email})]});
  assert.equal(result.review[0].reason,'ambiguous');assert.deepEqual(result.personIds,[]);
});
test('no name-only, single contact or legacy link match',()=>{
  const result=plan({occurrences:[source([{memberId:row.memberId,email:row.email,name:'Same Name'}])],links:[link({match_method:'spond_id'})]});
  assert.equal(result.review[0].reason,'unconfirmed_identity');
});
test('a verified link stays scoped to its exact Spond group',()=>{
  const invite={memberId:row.memberId}; const options={links:[link()]};
  assert.deepEqual(plan({...options,occurrences:[source([invite])]}).personIds,['1']);
  assert.deepEqual(plan({...options,occurrences:[source([invite],{groupId:'different'})]}).personIds,[]);
});
test('conflicting links or recipient snapshots are not imported',()=>{
  assert.equal(plan({links:[link(), link({member_id:'m-2',match_method:'name'})],memberships:[m('1'),m('2')]}).review[0].reason,'ambiguous');
  assert.equal(plan({occurrences:[source([row]),source([{...row,email:'other@example.test'}],{occurrenceId:'wed8'})]}).review[0].reason,'ambiguous');
});
test('expired-season, inactive, cross-club and duplicated memberships are not selected',()=>{
  for(const memberships of [[m('1',{membership_season:'2026'})],[m('1',{membership_status:'inactive'})],[m('1',{club_id:'other'})],[m('1'),m('1',{id:'duplicate'})]]) {
    assert.equal(plan({memberships}).review[0].reason,'no_unique_active_membership');
  }
});
test('missing source identity or unconfirmed invite list does not produce an allocation',()=>{
  assert.equal(plan({occurrences:[source([{...row,memberId:''}])]}).review[0].reason,'missing_source_id');
  assert.throws(()=>plan({occurrences:[source([row],{distributionConfirmed:false})]}),/confirmed occurrence/);
});
test('review does not contain contacts, and planning leaves input intact',()=>{
  const invite={...row,mobile:''};
  const result=plan({occurrences:[source([invite])]});
  assert.ok(!JSON.stringify(result).includes(invite.email));
  assert.deepEqual(invite,{...row,mobile:''});
});
