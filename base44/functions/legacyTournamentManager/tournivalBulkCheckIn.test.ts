import assert from 'node:assert/strict';
import {bulkRegistrationIds,rehearseBulkCheckIn,saveBulkCheckIn} from './tournivalBulkCheckIn.ts';
Deno.test('IDs are bounded and deduplicated; data cannot become a query operator',()=>{
 assert.deepEqual(bulkRegistrationIds(['r1','r2','r1']),['r1','r2']);
 for(const bad of [null,[],[{$ne:''}],['invalid id'],Array(101).fill('id')])assert.equal(bulkRegistrationIds(bad),null);
});
Deno.test('rehearsal respects eligibility and only changes attendance',()=>{
 const state={seedOrder:['p1','p2'],rounds:[1,2],withdrawnPlayerIds:['p3']};
 const payload={state,rows:[
  {id:'r1',playerId:'p1',status:'confirmed',paymentStatus:'simulated',checkedIn:false},
  {id:'r2',playerId:'p2',status:'confirmed',paymentStatus:'not_required',checkedIn:true},
  {id:'r3',playerId:'p3',status:'confirmed',paymentStatus:'paid',checkedIn:false},
  {id:'r4',playerId:'p4',status:'waitlisted',paymentStatus:'paid',checkedIn:false},
  {id:'r5',playerId:'p5',status:'confirmed',paymentStatus:'pending',checkedIn:false}
 ]};
 const result=rehearseBulkCheckIn(payload,['r1','r2','r3','r4','r5','foreign']);
 assert.deepEqual(result.confirmedIds,['r1','r2']);assert.equal(result.updated,1);
 assert.equal(result.payload.state,state);assert.equal(payload.rows[0].checkedIn,false);
 assert.equal(rehearseBulkCheckIn(result.payload,['r1','r2']).updated,0);
});
const scope={tournament_id:'tournament',tenant_id:'tenant'};
const row=(id:string,fields={})=>({...scope,id,registration_status:'confirmed',payment_status:'paid',checked_in_at:null,...fields});
const at='2026-12-10T18:45:00.000Z';
const tournament={id:scope.tournament_id,tenant_id:scope.tenant_id};
Deno.test('live writes are guarded by exact event, tenant and current eligibility',async()=>{
 const rows=[row('new'),row('existing',{checked_in_at:'old'}),row('withdraws'),row('unpaid',{payment_status:'pending'}),row('wait',{registration_status:'waitlisted'}),row('foreign',{tenant_id:'other'}),row('otherEvent',{tournament_id:'other'})];
 let reads=0;
 const writes:string[]=[];
 const store={
  filter:(q:any)=>{assert.equal(q.tenant_id,scope.tenant_id);assert.equal(q.tournament_id,scope.tournament_id);reads++;return rows.filter(r=>q.id.$in.includes(r.id)).map(r=>r.id==='withdraws'&&reads>1?{...r,registration_status:'withdrawn'}:r)},
  updateMany:(q:any,p:any)=>{assert.deepEqual(q,{...scope,id:q.id,registration_status:'confirmed',payment_status:'paid',checked_in_at:null});assert.deepEqual(p,{$set:{checked_in_at:at}});writes.push(q.id);return {updated:q.id==='new'?1:0}}
 };
 const result=await saveBulkCheckIn(store,tournament,rows.map(r=>r.id),at);
 assert.deepEqual(result,{confirmedIds:['new','existing'],updated:1});assert.deepEqual(writes,['new','withdraws']);assert.equal(reads,2);
});
Deno.test('storage throttling stops scheduling work and reconciles ambiguous acknowledgments',async()=>{
 const rows=Array.from({length:20},(_,i)=>row('r'+i));
 let reads=0,writes=0;
 const result=await saveBulkCheckIn({
  filter:(q:any)=>{reads++;return rows.filter(r=>q.id.$in.includes(r.id)).map(r=>r.id==='r0'&&reads>1?{...r,checked_in_at:at}:r)},
  updateMany:async(q:any)=>{writes++;if(q.id==='r0')throw new Error('timeout'); return {updated:1}}
 },tournament,rows.map(r=>r.id),at);
 assert.ok(writes<=3);assert.equal(reads,2);assert.ok(result.confirmedIds.includes('r0'));assert.ok(result.confirmedIds.length<20);
});
