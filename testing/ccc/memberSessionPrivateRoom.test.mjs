import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSessionPrivateRoom} from '../../base44/shared/memberSessionPrivateRoom.mjs';

const scope={tenantId:'tenant',clubId:'club',rehearsalId:'private',season:'2027',mode:'yellow'};
const scoped={tenant_id:'tenant',club_id:'club'};
const service={type:'service'};
const auth=userId=>({type:'authenticated',userId});
const id='s1';
const seed={accounts:{a:{active:true,role:'member'},b:{active:true,role:'member'},host:{active:true,role:'host'}},
 groups:[{...scope,id:'group',active:true,personIds:['a','b']}],
 sessions:[{...scope,id,active:true,status:'registration_open',title:'Private Monday',hostUserId:'host',invitationGroupId:'group',
  startsAt:6000,capacity:1,feeMinor:0,currency:'EUR',holdMs:80,updatedAt:10,revision:0,queueSequence:0,outbox:[],processed:[],
  rows:{a:{personId:'a',status:'invited'},b:{personId:'b',status:'invited'}}}],
 members:Object.fromEntries(['a','b'].map(personId=>[personId,{
  access:{...scoped,id:'access-'+personId,user_id:personId,person_id:personId,status:'active',permission_bundle:'member',relationship_type:'member'},
  person:{id:personId,tenant_id:'tenant',linked_user_id:personId,full_name:'Practice '+personId},
  membership:{...scoped,id:'membership-'+personId,person_id:personId,membership_season:'2027',membership_status:'paid_active',relationship_type:'member'},
 }]))};
const respond=personId=>({action:'respond',id,type:'accept',revision:0,operationId:'op-'+personId});
function setup(){
 let record,delay,reject=false;
 const storage={async get(){return structuredClone(record)},async put(_key,next){
  if(delay)await delay;
  if(reject){reject=false;throw Error('write failed');}
  record=structuredClone(next);
 }};
 return {room:()=>createMemberSessionPrivateRoom({storage,scope,clock:()=>20}),pauseWith:p=>delay=p,failNext:()=>reject=true};
}
test('isolated room serializes two real requests over a delayed durable write, then reloads the one saved place',async()=>{
 const f=setup(),r=f.room();
 assert.equal((await r.initialize(seed,auth('host'))).status,403);
 assert.equal((await r.initialize(seed,service)).body.created,true);
 assert.equal((await r.initialize(seed,service)).body.created,false);
 assert.equal((await r.run(respond('a'),{type:'anonymous',userId:'a'})).status,403);
 assert.equal((await r.run({action:'host_roster',activityId:id,role:'admin'},auth('a'))).status,404);
 let release;f.pauseWith(new Promise(resolve=>release=resolve));
 const one=r.run(respond('a'),auth('a')),two=r.run(respond('b'),auth('b'));
 release();
 assert.deepEqual((await Promise.all([one,two])).map(x=>x.status),[200,409]);
 const after=f.room();
 assert.equal((await after.run({action:'host_roster',activityId:id},auth('host'))).body.roster.booked,1);
 assert.equal((await after.run({action:'checkout',id,revision:1},auth('a'))).status,503);
});
test('failed durable write never returns a booking success and retry still works',async()=>{
 const f=setup(),r=f.room();await r.initialize(seed,service);
 f.failNext();
 assert.equal((await r.run(respond('a'),auth('a'))).status,503);
 assert.equal((await f.room().run({action:'host_roster',activityId:id},auth('host'))).body.roster.booked,0);
 assert.equal((await r.run(respond('a'),auth('a'))).status,200);
});
