import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

const path=fileURLToPath(new URL('../../design/ccc/hosted/YellowSessionRoom.entry.mjs',import.meta.url));
const out=await build({entryPoints:[path],bundle:true,format:'esm',platform:'neutral',write:false,plugins:[{
 name:'simulated-base44-actor-contract',setup(b){
  b.onResolve({filter:/^base44:runtime\/actors$/},()=>({path:'test-actor',namespace:'isolated-test'}));
  b.onLoad({filter:/.*/,namespace:'isolated-test'},()=>({contents:
   'export class Actor{constructor(storage){this.storage=storage}} export class ActorError extends Error{constructor(status,m){super(m);this.status=status}}'}));
 },
}]});
const {default:Room}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
const account=userId=>({identity:{type:'authenticated',userId}});
const svc={identity:{type:'service'}};
const scope={mode:'yellow',tenantId:'journey4-synthetic',clubId:'journey4-synthetic',rehearsalId:'hosted-member-sessions-v1',season:'2027'};
const f={tenant_id:scope.tenantId,club_id:scope.clubId};
const sessionId='synthetic-1900';
function seed(){
 const startsAt=Date.now()+3600000;
 return {
  accounts:{host:{role:'host',active:true},a:{role:'member',active:true},b:{role:'member',active:true}},
  groups:[{...scope,id:'group',active:true,personIds:['a','b']}],
  members:Object.fromEntries(['a','b'].map(id=>[id,{
   person:{id,tenant_id:scope.tenantId,linked_user_id:id,full_name:'Synthetic '+id},
   access:{...f,user_id:id,person_id:id,status:'active',relationship_type:'member',permission_bundle:'member',id:'access-'+id},
   membership:{...f,id:'member-'+id,person_id:id,membership_season:scope.season,membership_status:'paid_active',relationship_type:'member'},
  }])),
  sessions:[{...scope,id:sessionId,active:true,status:'registration_open',title:'Private acceptance fixture',hostUserId:'host',
   invitationGroupId:'group',startsAt,updatedAt:startsAt-7200000,capacity:1,feeMinor:0,currency:'EUR',holdMs:180000,
   revision:0,queueSequence:0,outbox:[],processed:[],rows:{a:{personId:'a',status:'invited'},b:{personId:'b',status:'invited'}}}],
 };
}
function memory(){
 let saved;
 return {async get(){return structuredClone(saved);},async put(_key,value){saved=structuredClone(value);}};
}
test('bundled hosted entry permits only service initialization of free synthetic sessions',async()=>{
 const room=new Room(memory());
 assert.deepEqual(Room.callable,['initialize','booking','bookingFromTrustedServer']);
 await assert.rejects(room.initialize(seed(),account('host')),{status:403});
 const candidate=seed();
 candidate.sessions[0].feeMinor=700;
 await assert.rejects(room.initialize(candidate,svc),{status:400});
 await assert.rejects(room.initialize({...seed(),merchant:{token:'not-used'}},svc),{status:400});
 assert.equal((await room.initialize(seed(),svc)).body.created,true);
 assert.equal((await room.initialize(seed(),svc)).body.created,false);
 await assert.rejects(room.booking({action:'my_sessions'},{identity:{type:'anonymous'}}),{status:403});
 await assert.rejects(room.booking({action:'checkout'},account('a')),{status:400});
 const unknown=await room.booking({action:'my_sessions'},account('unknown'));
 assert.equal(unknown.status,403);
 assert.equal(unknown.body.sessions,undefined);
 await assert.rejects(room.bookingFromTrustedServer({verifiedUserId:'host',input:{action:'host_roster',activityId:sessionId}},account('a')),{status:403});
 const scoped=await room.bookingFromTrustedServer({verifiedUserId:'a',input:{action:'my_sessions'}},svc);
 assert.equal(scoped.body.sessions.length,1);
});
test('actor callable uses platform identity and preserves the single winner on restart',async()=>{
 const storage=memory(), room=new Room(storage);
 await room.initialize(seed(),svc);
 const accept=(operationId,personId)=>({action:'respond',id:sessionId,operationId,personId,type:'accept',revision:0});
 assert.equal((await room.booking({action:'host_roster',activityId:sessionId,role:'admin',userId:'host'},account('a'))).status,404);
 const [first,second]=await Promise.all([room.booking(accept('a-accept','b'),account('a')),room.booking(accept('b-accept','a'),account('b'))]);
 assert.deepEqual([first.status,second.status],[200,409]);
 const after=new Room(storage);
 const roster=(await after.booking({action:'host_roster',activityId:sessionId},account('host'))).body.roster;
 assert.equal(roster.booked,1);
 assert.equal(roster.rows.find(x=>x.status==='confirmed').personId,'a');
});
