import test from 'node:test';
import assert from 'node:assert/strict';
import {activityMemberSession,createMemberSessionActivityStore,memberSessionHostRoster} from '../../base44/shared/memberSessionActivityStore.mjs';
import {changeSession} from '../../src/lib/ccc/memberSessionJourney.mjs';
import {memberSessionCards} from '../../src/lib/ccc/memberSessionReadModel.mjs';

const scope={tenantId:'tenant',clubId:'club'};
const now=Date.parse('2027-01-04T17:00:00Z');
const fixture=()=>({id:'s1',tenant_id:'tenant',club_id:'club',type:'session',status:'registration_open',title:'Monday session',
 venue_id:'hall',host_user_id:'host',starts_at:'2027-01-04T19:00:00Z',revision:4,capacity:1,
 configuration:{otherSetting:true}});
const privateFixture=()=>({id:'ledger1',activity_id:'s1',tenant_id:'tenant',club_id:'club',activity_revision:4,revision:0,
 booking_state:{version:1,revision:0,queueSequence:0,updatedAt:now,
 rows:{a:{personId:'a',status:'invited'},b:{personId:'b',status:'invited'}},outbox:[],processed:[],
 invitationGroupId:'group',feeMinor:0,currency:'EUR',holdMs:180000}});
function repository(){
 const activity=fixture();let stored=privateFixture();
 const read=()=>structuredClone(stored);
 const matches=(query,row)=>Object.entries(query).every(([k,v])=>row[k]===v);
 const client=createMemberSessionActivityStore({
  activities:{async filter(query){return matches(query,activity)?[structuredClone(activity)]:[]}},
  bookings:{async filter(query){return matches(query,stored)?[read()]:[]},
   async updateMany(query,change){if(!matches(query,stored))return {updated:0};
    stored={...stored,...structuredClone(change.$set)};return {updated:1}}}
 });
 return {client,read,activity};
}
const respond=(session,personId,type='accept')=>changeSession({...session,eligiblePersonIds:['a','b']},
 {...scope,sessionId:session.id,expectedRevision:session.revision,operationId:type+personId,now,type,personId,actor:{type:'member',personId}});

test('one saved booking feeds both signed-in member and assigned host projections',async()=>{
 const {client,activity:publicActivity}=repository();
 const snapshot=await client.read(scope,'s1');const {activity,privateRow,session}=snapshot;
 assert.equal(await client.commit(scope,snapshot,respond(session,'a')),true);
 const saved=await client.read(scope,'s1');const result=saved.session;
 const [card]=memberSessionCards([{...result,eligiblePersonIds:['a','b']}],{...scope,personId:'a'},now);
 const roster=memberSessionHostRoster(saved,{...scope,userId:'host',member:true},new Map([['a','Bea'],['b','Aoife']]),now);
 assert.equal(card.status,'confirmed');assert.equal(card.booked,roster.booked);
 assert.deepEqual(roster.rows.map(r=>[r.displayName,r.status]),[['Aoife','invited'],['Bea','confirmed']]);
 assert.equal(roster.revision,card.revision);
 assert.deepEqual(publicActivity.configuration,{otherSetting:true});
 assert.equal(result.outbox[0].kind,'booking_confirmation');
 assert.equal(Object.hasOwn(card,'rows'),false);
});
test('two changes to the last seat cannot both persist from one revision',async()=>{
 const {client}=repository();
 const snapshot=await client.read(scope,'s1');const {activity,privateRow,session}=snapshot;
 assert.deepEqual(await Promise.all([client.commit(scope,snapshot,respond(session,'a')),client.commit(scope,snapshot,respond(session,'b'))]),[true,false]);
 const latest=await client.read(scope,'s1');
 assert.equal(await client.commit(scope,latest,respond(latest.session,'b')),true);
 const fresh=await client.read(scope,'s1');
 assert.equal(fresh.session.rows.b.status,'waiting');
 assert.equal(await client.commit(scope,fresh,respond(fresh.session,'a','cancel')),true);
 const final=await client.read(scope,'s1');
 assert.equal(final.session.rows.b.status,'offered');
 assert.deepEqual(final.session.outbox.map(n=>n.kind),['booking_confirmation','waitlist_place_available']);
});
test('scope, unassigned host, generic sessions, and mismatched revisions fail closed',async()=>{
 const {client}=repository();
 await assert.rejects(client.read({...scope,clubId:'other'},'s1'),/needs review/);
 const snapshot=await client.read(scope,'s1');const {activity,privateRow,session}=snapshot;
 assert.throws(()=>memberSessionHostRoster(snapshot,{...scope,userId:'ordinary',member:true},new Map(),now),/needs review/);
 assert.throws(()=>activityMemberSession(activity,scope,null),/needs review/);
 assert.throws(()=>activityMemberSession({...activity,status:'cancelled'},scope,privateRow),/needs review/);
 await assert.rejects(client.commit(scope,snapshot,{...respond(session,'a'),invitationGroupId:'other'}),/needs review/);
});
