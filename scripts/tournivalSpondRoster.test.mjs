import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedTournivalSpond,exactOccurrence,attendeeRows,rosterPlan,canImportBeforeDraw,applyTournivalImport} from '../base44/functions/spondIntegrationWorking/tournivalSpondRoster.mjs';
import {addSpondRehearsalRows} from '../src/lib/tournivalSpondRehearsal.mjs';
const date='2026-12-14T20:30:00Z';
const t={id:'tour',tenant_id:'tenant',host_club_id:'club',format:'Tournival',status:'Draft',max_players:16,event_fee_amount:0,player_ids:[]};
const p=Array.from({length:16},(_,i)=>({id:'player'+i,full_name:'Rehearsal '+i,status:'Active',email:'player'+i+'@example.invalid'}));
const rows=p.map((x,i)=>({spondId:'attendee'+i,playerId:x.id,playerName:x.full_name,name:x.full_name}));
const op=()=>crypto.randomUUID();
const fixtures=[
  {id:'same-series',startTimestamp:'2026-12-14T19:00:00Z'},
  {id:'same-series',startTimestamp:date},
  {id:'other',startTimestamp:date}
];
test('exact recurring occurrence requires both authorised list ID and time',()=>{
  assert.equal(exactOccurrence(fixtures,'same-series',date),fixtures[1]);
  assert.equal(exactOccurrence(fixtures,'other','2026-12-14T19:00:00Z'),undefined);
  assert.equal(exactOccurrence(fixtures,'same-series','unparseable'),undefined);
});
test('organiser grants are scoped to active tenant/club and verified before service lookups',async()=>{
  const e={TournamentUserAccess:{async filter(query){assert.equal(query.tenant_id,'tenant');return [{status:'active',role:'event_host'}];}},ClubUserAccess:{async filter(){return [];}}};
  const u={id:'host',approval_status:'approved',active_tenant_id:'tenant',active_club_id:'club'};
  assert.equal(await allowedTournivalSpond(e,u,t),true);
  assert.equal(await allowedTournivalSpond({},u,{...t,tenant_id:'other'}),false);
  assert.equal(await allowedTournivalSpond({},u,{...t,format:'King of the Court'}),false);
  assert.equal(await allowedTournivalSpond({}, {...u,approval_status:'pending'},t),false);
});
test('duplicate or inactive identities require review without exposing contact details',()=>{
  const input=[{spondId:1,fullName:'Charlie',email:'secret'},{spondId:2,fullName:'Adam'},{spondId:3,fullName:'Bob'},{spondId:4,fullName:'Dave'}];
  const people=[...p,{id:'inactive',full_name:'Dave',status:'Inactive'}];
  const out=attendeeRows(input,people,(a,valid)=>({matched:valid.find(x=>x.id===({1:'player0',2:'player0',3:'player2',4:'inactive'}[a.spondId]))}));
  assert.deepEqual(out.map(r=>[r.name,r.playerId]),[['Adam',null],['Bob','player2'],['Charlie',null],['Dave',null]]);
  assert.ok(out.every(r=>!('email' in r)&&!('phone' in r)));
});
test('selection rejects unrecognised players, duplicate identity, pending registration and excess capacity',()=>{
  const plan=extra=>rosterPlan({rows,selected:['attendee0'],players:p,registrations:[],capacity:16,...extra});
  assert.equal(plan({}).add.length,1);
  assert.throws(()=>plan({selected:['not-going']}),/changed/);
  assert.throws(()=>plan({selected:['attendee0','attendee0']}),/Select/);
  assert.throws(()=>plan({registrations:[{player_id:p[0].id,registration_status:'pending_payment'}]}),/pending/);
  assert.throws(()=>plan({selected:rows.map(r=>r.spondId),capacity:15}),/capacity/);
  assert.throws(()=>plan({registrations:[{player_id:'other',email:p[0].email.toUpperCase(),registration_status:'confirmed'}]}),/another registration/);
  assert.throws(()=>plan({registrations:[{player_id:'other',registration_status:'waitlisted'}]}),/waitlist/);
  assert.equal(plan({registrations:[{player_id:p[0].id,registration_status:'confirmed'}]}).add.length,0);
});
test('only no-fee drafts before seeding and draw can write live registrations',()=>{
  assert.equal(canImportBeforeDraw(t),true);
  for(const candidate of [{...t,event_fee_amount:21},{...t,status:'Registration Open'},{...t,tournival_state:'{"seedOrderConfirmed":true}'},{...t,tournival_state:{rounds:[{}]}}])
    assert.equal(canImportBeforeDraw(candidate),false);
});
test('yellow copies selected names as simulated without mutating input or adding contact info',()=>{
  const roster=[{id:'reg',playerId:'player0',name:'Existing',status:'confirmed',paymentStatus:'paid',checkedIn:false}];
  const next=addSpondRehearsalRows(roster,rows,16);
  assert.equal(next.length,16);
  assert.equal(next.filter(x=>x.checkedIn).length,16);
  assert.equal(roster.length,1);
  assert.equal(roster[0].checkedIn,false);
  assert.equal(next[1].paymentStatus,'simulated');
  assert.equal(next[0].paymentStatus,'paid');
  assert.ok(next.every(r=>!('email' in r)));
  assert.throws(()=>addSpondRehearsalRows(roster,rows,15),/Too many/);
});
function mocks({rejectCommit=false}={}){
  const log=[], regs=[], event={...t}, calls=[];
  const e={
    Tournament:{
      async updateMany(q,{$set}){calls.push(['tournament',q,$set]);if($set.player_ids&&rejectCommit)return {updated:0};Object.assign(event,$set);return {updated:1};},
      async filter(){return [event];}
    },
    TournivalSession:{async filter(){return [];}},
    TournivalRegistration:{
      async filter(q){return q.registration_operation_id?regs.filter(r=>r.registration_operation_id===q.registration_operation_id):[...regs];},
      async bulkCreate(input){log.push('batch');const made=input.map((x,i)=>({...x,id:'registration'+i}));regs.push(...made);return made;},
      async delete(id){log.push('rollback');regs.splice(regs.findIndex(r=>r.id===id),1);}
    }
  };return {e,event,log,regs,calls};
}
test('first live import commits a coherent count and subsequent refresh adds no duplicates',async()=>{
  const m=mocks();const run=()=>applyTournivalImport({e:m.e,tournament:t,rows,selected:rows.map(r=>r.spondId),players:p,operationId:op()});
  assert.equal((await run()).added,16);assert.equal((await run()).added,0);
  assert.equal(m.event.player_ids.length,16);assert.equal(m.event.tournival_reserved_count,16);
  assert.equal(m.regs.length,16);assert.equal(m.regs[0].payment_status,'not_required');
  assert.deepEqual(m.log,['batch']);assert.equal(m.event.tournival_registration_lock,null);
});
test('a concurrent draw change rolls back the batch and leaves event roster untouched',async()=>{
  const m=mocks({rejectCommit:true});
  await assert.rejects(applyTournivalImport({e:m.e,tournament:t,rows,selected:['attendee0'],players:p,operationId:op()}),/event changed/);
  assert.deepEqual(m.log,['batch','rollback']);assert.equal(m.regs.length,0);assert.deepEqual(m.event.player_ids,[]);
  assert.equal(m.event.tournival_registration_lock,null);
});

test('reuse a single recent King of the Court group recorded for the exact club, not guessed from account groups',async()=>{
  const {previouslyUsedKotcGroup}=await import('../base44/functions/spondIntegrationWorking/tournivalSpondRoster.mjs');
  const base={tenant_id:'tenant',host_club_id:'club',format:'King of the Court',kotc_spond_group_id:'verified',kotc_last_imported_at:date};
  const now=Date.parse(date)+86400000;
  const one={...base,id:'a'},two={...base,id:'b'};
  assert.equal(previouslyUsedKotcGroup([one,two],t,now),'verified');
  assert.equal(previouslyUsedKotcGroup([one],t,now),null);
  assert.equal(previouslyUsedKotcGroup([one,{...two,kotc_spond_group_id:'another'}],t,now),null);
  assert.equal(previouslyUsedKotcGroup([one,{...two,host_club_id:'other'}],t,now),null);
  assert.equal(previouslyUsedKotcGroup([one,two],t,now+91*86400000),null);
});
