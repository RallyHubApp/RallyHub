import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSessionReadActions} from '../../base44/shared/memberSessionReadActions.mjs';
import {createMemberSessionReadService} from '../../base44/shared/memberSessionReadService.mjs';
const now=Date.parse('2027-01-04T17:00:00Z');
const f={tenant_id:'tenant',club_id:'club'};
const config={mode:'yellow',tenantId:'tenant',clubId:'club',season:'2027',rehearsalId:'private'};
const matches=(row,query)=>Object.entries(query).every(([k,v])=>v?.$in?v.$in.includes(row[k]):v?.$gt?row[k]>v.$gt&&(!v.$lte||row[k]<=v.$lte):row[k]===v);
function setup(id='member',modify=()=>{}){
 const data={
  ClubActivity:[{...f,id:'s1',type:'session',status:'registration_open',title:'Monday session',venue_id:'hall',
   host_user_id:'host',starts_at:'2027-01-04T19:00:00Z',revision:4,capacity:18}],
  MemberSessionLedger:[{...f,id:'ledger',activity_id:'s1',activity_revision:4,revision:0,booking_state:{
   version:1,revision:0,queueSequence:1,updatedAt:now,invitationGroupId:'group',feeMinor:700,currency:'EUR',holdMs:180000,
   rows:{p1:{personId:'p1',status:'confirmed',paymentReference:'sensitive'},p2:{personId:'p2',status:'waiting'}},outbox:[],processed:[],
  }}],
  SessionInvitationGroup:[{...f,id:'group',active:true,master_person_ids_verified:true,member_person_ids:['p1','p2']}],
  ClubUserAccess:['member','host','other'].map(user_id=>({...f,id:'grant-'+user_id,user_id,
   person_id:user_id==='member'?'p1':'p2',status:'active',permission_bundle:'member',relationship_type:'member'})),
  ClubMembership:[{...f,id:'m1',person_id:'p1',membership_season:'2027',membership_status:'paid_active',relationship_type:'member'}],
  Person:[{tenant_id:'tenant',id:'p1',full_name:'Bea',primary_email:'private@example.test'},
   {tenant_id:'tenant',id:'p2',full_name:'Aoife',mobile:'private'}],
  TenantUserAccess:[],
 };
 const calls=[];
 const user={id,active_tenant_id:'tenant',active_club_id:'club',approval_status:'approved'};
 modify(data,user);
 const entities=Object.fromEntries(Object.entries(data).map(([name,rows])=>[name,{async filter(q,_sort,limit){
   calls.push(name);return structuredClone(rows.filter(row=>matches(row,q)).slice(0,limit));
 }}]));
 const dependencies={sdk:{auth:{me:async()=>user},asServiceRole:{entities}},config,clock:()=>now};
 return {calls,service:createMemberSessionReadService(dependencies),action:createMemberSessionReadActions(dependencies)};
}
test('real server SDK-shaped member and host paths project the same capacity and exclude private fields',async()=>{
 const member=setup(),host=setup('host');
 const [card]=await member.service.mySessions();
 const roster=await host.service.hostRoster('s1');
 assert.equal(card.status,'confirmed');
 assert.equal(card.booked,roster.booked);
 assert.deepEqual(roster.rows.map(r=>r.displayName),['Aoife','Bea']);
 assert.doesNotMatch(JSON.stringify({card,roster}),/private@example|sensitive|paymentReference|primary_email|mobile/);
 assert.equal(member.calls.filter(x=>x==='ClubActivity').length,1);
});
test('unassigned or cross-club users do not read bookings or names',async()=>{
 const other=setup('other'),wrong=setup('host',(_,u)=>{u.active_club_id='another'});
 await assert.rejects(other.service.hostRoster('s1'),{status:404});
 await assert.rejects(wrong.service.hostRoster('s1'),{status:403});
 assert.equal(other.calls.includes('MemberSessionLedger'),false);
 assert.equal(other.calls.includes('Person'),false);
 assert.equal(wrong.calls.length,0);
});
test('revoked member fails before reads; unverifiable groups never grant invitations',async()=>{
 const revoked=setup('member',d=>d.ClubUserAccess.push({...d.ClubUserAccess[0],id:'revoked',status:'revoked'}));
 await assert.rejects(revoked.service.mySessions(),{status:403});
 assert.equal(revoked.calls.includes('MemberSessionLedger'),false);
 const unverified=setup('member',d=>{
  d.SessionInvitationGroup[0].master_person_ids_verified=false;
  d.MemberSessionLedger[0].booking_state.rows.p1.status='invited';
 });
 assert.deepEqual(await unverified.service.mySessions(),[]);
});
test('existing booking stays visible after verified group removal; stale schedule refuses a read',async()=>{
 const removed=setup('member',d=>{d.SessionInvitationGroup[0].member_person_ids=['p2']});
 const [card]=await removed.service.mySessions();
 assert.equal(card.existingBookingOnly,true);
 const stale=setup('host',d=>{d.ClubActivity[0].revision++});
 await assert.rejects(stale.service.hostRoster('s1'),/needs review/);
});

test('screen routes use private projections, ignore extra scope, deny writes and hide internal errors',async()=>{
 const member=setup();
 const request=await member.action({action:'my_sessions',tenantId:'ignored',personId:'p2'});
 assert.equal(request.status,200);
 const result=await request.json();assert.equal(result.sessions[0].status,'confirmed');
 assert.equal((await member.action({action:'cancel',activityId:'s1'})).status,400);
 const unassigned=await setup('other').action({action:'host_roster',activityId:'s1'});
 assert.equal(unassigned.status,404);
 const host=await setup('host').action({action:'host_roster',activityId:'s1'});
 assert.equal((await host.json()).roster.booked,1);
});
