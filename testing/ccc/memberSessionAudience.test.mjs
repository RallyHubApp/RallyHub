import test from 'node:test';
import assert from 'node:assert/strict';
import {eligibleSessionPersonIds} from '../../src/lib/ccc/memberSessionAudience.mjs';
import {createRehearsalBookingService} from '../../src/lib/ccc/memberSessionRehearsalService.mjs';

const scope={tenantId:'tenant',clubId:'clare',rehearsalId:'yellow-1'};
const group=(id,personIds,extra={})=>({...scope,id,personIds,active:true,...extra});
const session=(id,invitationGroupId,startsAt)=>({...scope,id,invitationGroupId,title:id,startsAt,capacity:18,
 feeMinor:0,currency:'EUR',holdMs:50,eligiblePersonIds:['a','b'],
 rows:{a:{personId:'a',status:'invited'},b:{personId:'b',status:'invited'}},outbox:[],processed:[],queueSequence:0,revision:0});
test('inactive, missing, ambiguous or different club / tenant / rehearsal subgroup never opens access',()=>{
 const s=session('mon7','early',100);
 for(const groups of [[],[group('wrong',['a'])],[group('early',['a'],{active:false})],
  [group('early',['a']),group('early',['b'])],[group('early',['a'],{clubId:'other'})],
  [group('early',['a'],{tenantId:'other'})],[group('early',['a'],{rehearsalId:'yellow-2'})]])
  assert.deepEqual(eligibleSessionPersonIds(s,groups),[]);
 assert.deepEqual(eligibleSessionPersonIds(s,[group('early',['a','a','',null])]),['a']);
});
test('calendar and booking use same current subgroup; split Monday audiences, shared Wednesday and no forwarded link booking',async()=>{
 const rows=new Map([session('mon7','early',100),session('mon830','late',120),
  session('wed7','en',140),session('wed8','en',160)].map(row=>[row.id,row]));
 let groups=[group('early',['a']),group('late',['b']),group('en',['a','b'])],writes=0;
 const repo={purpose:'isolated-rehearsal',list:async()=>[...rows.values()],listGroups:async()=>groups,
  get:async(_,id)=>rows.get(id),compareAndSwap:async(_,id,revision,next)=>{
   assert.equal(rows.get(id).revision,revision);rows.set(id,next);writes++;return true;
  }};
 const service=createRehearsalBookingService({repository:repo,clock:()=>2,resolveGrant:async id=>(
  {...scope,mode:'yellow',role:'member',accountId:'user-'+id,personId:id})});
 const visible=async person=>(await service.snapshot(person)).sessions.map(s=>s.id);
 const accept=(person,id)=>service.respond(person,{id,type:'accept',revision:0,operationId:id+'-test'});
 assert.deepEqual(await visible('a'),['mon7','wed7','wed8']);
 assert.deepEqual(await visible('b'),['mon830','wed7','wed8']);
 assert.deepEqual(await visible('outsider'),[]);
 await assert.rejects(accept('a','mon830'),{status:404});
 await assert.rejects(accept('outsider','wed7'),{status:404});
 assert.equal(writes,0);
 await accept('a','wed7');
 assert.equal(rows.get('wed7').rows.a.status,'confirmed');
 assert.equal(rows.get('wed8').rows.a.status,'invited');
 groups=[group('early',['b']),group('late',['b']),group('en',['b'])];
 assert.deepEqual(await visible('a'),['wed7']);
 assert.equal((await service.snapshot('a')).sessions[0].existingBookingOnly,true);
 await assert.rejects(accept('a','wed8'),{status:404});
 assert.equal(rows.get('wed7').rows.a.status,'confirmed','no paid/confirmed booking is removed by a list edit');
 assert.equal(writes,1);
 await assert.rejects(accept('a','wed7'),{status:404});
 await service.respond('a',{id:'wed7',type:'cancel',revision:1,operationId:'retain-right-to-cancel'});
 assert.equal(rows.get('wed7').rows.a.status,'cancelled');
 assert.deepEqual(await visible('a'),[]);
 assert.equal(writes,2);
 await assert.rejects(accept('a','wed7'),{status:404});
});

test('after removing someone, a cancellation request does not resell their pending payment place',async()=>{
 let row=session('mon7','early',100);
 row={...row,feeMinor:550,rows:{...row.rows,a:{personId:'a',status:'payment_due',expiresAt:50,acceptOperationId:'checkout'}}};
 const groups=[group('early',['b'])];
 const repo={purpose:'isolated-rehearsal',list:async()=>[row],listGroups:async()=>groups,get:async()=>row,
   compareAndSwap:async(_,id,revision,next)=>{assert.equal(row.revision,revision);row=next;return true;}};
 const service=createRehearsalBookingService({repository:repo,clock:()=>2,resolveGrant:async id=>(
  {...scope,mode:'yellow',role:'member',accountId:'user-'+id,personId:id})});
 let card=(await service.snapshot('a')).sessions[0];
 assert.equal(card.existingBookingOnly,true);
 assert.equal(card.held,1);
 card=(await service.respond('a',{id:'mon7',type:'cancel',revision:0,operationId:'cancel-checkout'})).sessions[0];
 assert.equal(card.status,'payment_review');
 assert.equal(card.cancelRequested,true);
 assert.equal(card.held,1);
 assert.equal(card.booked,0);
 assert.equal(row.outbox.length,0);
});
