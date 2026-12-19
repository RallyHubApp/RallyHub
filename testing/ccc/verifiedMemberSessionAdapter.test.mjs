import test from 'node:test';
import assert from 'node:assert/strict';
import {createVerifiedMemberSessionAdapter} from '../../base44/shared/verifiedMemberSessionAdapter.mjs';
import {createMemberSessionBookingActions} from '../../base44/shared/memberSessionBookingActions.mjs';
import {availableSessionResponses} from '../../src/lib/ccc/nativeSessionActions.mjs';
import {changeSession} from '../../src/lib/ccc/memberSessionJourney.mjs';
const scope={tenantId:'tenant',clubId:'clare',rehearsalId:'private',season:'2026-27'};
const now=Date.parse('2026-12-17T09:00:00Z');
const actor={...scope,mode:'yellow',role:'member',authenticated:true,accountId:'user-a',mark:'auth-1'};
const db={tenant_id:'tenant',club_id:'clare'};
const row=(id,group)=>changeSession({...scope,id,title:id,active:true,invitationGroupId:group,rows:{},outbox:[],
 revision:0,capacity:1,startsAt:now+60000,feeMinor:0,currency:'EUR',holdMs:30,eligiblePersonIds:['a','b'],
 processed:[],queueSequence:0},{...scope,type:'open_invitations',sessionId:id,expectedRevision:0,operationId:id+'-setup',
 actor:{type:'service'},now});
function setup(){
 let data={actor:{...actor},access:{mark:'access-1',rows:[{...db,id:'grant1',user_id:'user-a',status:'active',
  relationship_type:'member',permission_bundle:'member',person_id:'a'}]},
  master:{mark:'master-1',people:[{id:'a',tenant_id:'tenant',linked_user_id:'user-a',primary_email:'not-returned@example.test'}],
   memberships:[{...db,id:'m1',person_id:'a',membership_season:scope.season,membership_status:'paid_active',relationship_type:'member'}]},
  bundle:{complete:true,mark:'bundle-1',sessions:[row('mon7','early'),row('mon830','late')],
   groups:[{...scope,id:'early',active:true,personIds:['a']},{...scope,id:'late',active:true,personIds:['b']}]},
  captures:[],race:null};
 const call=str=>data.captures.push(str);
 const ports={purpose:'isolated-member-session-fixture',resolveActor:async()=>structuredClone(data.actor),
  readClubAccess:async(s,account)=>{call('access');assert.deepEqual(s,scope);assert.equal(account,'user-a');return structuredClone(data.access);},
  readMasterMember:async(s,p)=>{call('master');assert.deepEqual(s,scope);assert.equal(p,'a');return structuredClone(data.master);},
  readSessionBundle:async(s)=>{call('bundle');assert.deepEqual(s,scope);return structuredClone(data.bundle);},
  compareAndSwap:async(s,c,next)=>{
   call('cas');assert.deepEqual(s,scope);
   assert.equal(c.accountId,'user-a');assert.equal(c.personId,'a');
   data.race?.();
   const ix=data.bundle.sessions.findIndex(x=>x.id===c.sessionId);
   if(data.bundle.sessions[ix]?.revision!==c.sessionRevision||data.access.mark!==c.accessMark||
      data.master.mark!==c.masterMark||data.actor.mark!==c.actorMark||data.bundle.mark!==c.bundleMark)return false;
   data.bundle.sessions[ix]=structuredClone(next);
   return true;
  }};
 return {data,ports,app:createVerifiedMemberSessionAdapter({ports,clock:()=>now})};
}
const request=(id='mon7',extra={})=>({id,revision:1,operationId:'book-test',type:'accept',...extra});
test('calendar uses server-resolved account, one scoped pass, and no contact, roster, or other group',async()=>{
 const {data,app}=setup();
 const cards=await app.calendar({role:'admin',personId:'b',tenantId:'other'});
 assert.deepEqual(cards.map(c=>c.id),['mon7']);
 assert.deepEqual(data.captures,['access','master','bundle']);
 const printed=JSON.stringify(cards);
 for(const hidden of ['not-returned','eligiblePersonIds','personIds','user-a','access-1','tenant'])assert.ok(!printed.includes(hidden));
 await assert.rejects(app.respond({},request('mon830',{personId:'b'})),{status:404});
 assert.equal(data.captures.includes('cas'),false);
});
test('ordinary member action commits to scoped booking plus its notice intent, using one conditional write',async()=>{
 const {data,app}=setup();
 const result=await app.respond({},request('mon7',{personId:'b',accountId:'victim',scope:{tenantId:'other'}}));
 assert.deepEqual(result,{sessionId:'mon7',revision:2});
 assert.deepEqual(data.captures,['access','master','bundle','cas']);
 const saved=data.bundle.sessions[0];
 assert.equal(saved.rows.a.status,'confirmed');
 assert.equal(saved.rows.b.status,'invited');
 assert.equal(saved.outbox.filter(n=>n.kind==='booking_confirmation').length,1);
});
test('fail closed for missing, expired, cross-club, duplicate or unverified links, masters and groups',async()=>{
 for(const bad of [
  d=>{d.actor.authenticated=false;},
  d=>{d.actor.role='admin';},
  d=>{d.actor.mode='red';},
  d=>{d.access.rows=[];},
  d=>{d.access.rows[0].ends_at=new Date(now).toISOString();},
  d=>{d.access.rows[0].status='revoked';},
  d=>{d.access.rows[0].club_id='wrong';},
  d=>{d.access.rows[0].person_id=null;},
  d=>{d.access.rows.push({...d.access.rows[0]});},
  d=>{d.master.people[0].linked_user_id='other';},
  d=>{d.master.memberships[0].membership_season='old';},
  d=>{d.master.memberships[0].membership_status='pending_payment';},
  d=>{d.master.memberships.push({...d.master.memberships[0]});}
 ]){
  const {data,app}=setup();bad(data);
  await assert.rejects(app.calendar({}),{status:403});
  assert.equal(data.captures.includes('bundle'),false);
 }
 for(const bad of [
  d=>{d.bundle.groups.shift();},
  d=>{d.bundle.groups[0].active=false;},
  d=>{d.bundle.groups.push({...d.bundle.groups[0]});}
 ]){
  const {data,app}=setup();bad(data);
  assert.deepEqual(await app.calendar({}),[]);
  await assert.rejects(app.respond({},request()),{status:404});
 }
 const {data,app}=setup();
 data.bundle.complete=false;
 await assert.rejects(app.calendar({}),{status:404});
});
test('consumer reads do not authorise a stale write after any identity or allocation change',async()=>{
 for(const key of ['actor','access','master','bundle']){
  const {data,app}=setup();data.race=()=>{data[key].mark='different';};
  await assert.rejects(app.respond({},request()),{status:409});
  assert.equal(data.bundle.sessions[0].rows.a.status,'invited');
  assert.equal(data.bundle.sessions[0].outbox.filter(n=>n.kind==='booking_confirmation').length,0);
 }
});
test('removed member retains own booking only, may cancel but never rebook',async()=>{
 const {data,app}=setup();
 await app.respond({},request());
 data.bundle.groups[0].personIds=[];
 data.bundle.mark='changed';
 const cards=await app.calendar({});
 assert.equal(cards[0].existingBookingOnly,true);
 await assert.rejects(app.respond({},request('mon7',{revision:2,operationId:'go-again'})),{status:404});
 await app.respond({},request('mon7',{revision:2,operationId:'cancel-it',type:'cancel'}));
 assert.deepEqual(await app.calendar({}),[]);
});
test('the native response router books, safely replays a lost reply and then cancels',async()=>{
 const {data,ports}=setup();
 const dependencies={sdk:{asServiceRole:{entities:{}}},config:{...scope,mode:'yellow'}};
 const run=createMemberSessionBookingActions({dependencies,memberPorts:ports,clock:()=>now});
 const respond=extra=>run({action:'respond',...request(),...extra});
 assert.equal((await respond()).status,200);
 assert.equal((await respond()).status,200);
 assert.equal(data.captures.filter(x=>x==='cas').length,1);
 assert.equal((await respond({operationId:'new-request'})).status,409);
 assert.equal((await respond({id:'mon830',personId:'b'})).status,404);
 assert.equal((await respond({type:'cancel',operationId:'cancel',revision:2})).status,200);
 assert.equal(data.bundle.sessions[0].rows.a.status,'cancelled');
 assert.equal((await respond({type:'verified_payment'})).status,404);
 assert.equal((await createMemberSessionBookingActions({dependencies})({action:'respond'})).status,503);
});
test('member controls distinguish responses, waitlist, and paid versus free cancellation',()=>{
 assert.deepEqual(availableSessionResponses({status:'invited'}),['accept','decline']);
 assert.deepEqual(availableSessionResponses({status:'waiting'}),['decline']);
 assert.deepEqual(availableSessionResponses({status:'offered',existingBookingOnly:true}),['cancel']);
 assert.deepEqual(availableSessionResponses({status:'confirmed',existingBookingOnly:true}),['cancel']);
 assert.deepEqual(availableSessionResponses({status:'payment_review',cancelRequested:true}),[]);
 assert.deepEqual(availableSessionResponses({status:'cancelled',canReaccept:true}),['accept']);
 assert.deepEqual(availableSessionResponses({status:'cancelled',canReaccept:false}),[]);
});
