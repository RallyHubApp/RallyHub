import {test} from 'node:test';
import assert from 'node:assert/strict';
import {changeYellowGroup,yellowGroupEditorModel} from '../../src/lib/ccc/yellowSessionGroupEditor.mjs';
const scope={tenantId:'demo-tenant',clubId:'demo-club',rehearsalId:'room'};
const fixture={...scope,now:100,labels:{p1:'Dummy player 1',p2:'Dummy player 2'}};
const seed=()=>({room:'room',groups:[{...scope,id:'ennistymon',active:true,personIds:['p1','p2']},{...scope,id:'mon7',active:true,personIds:['p2']}],
 sessions:['wed7','wed8','mon7','other'].map((id,i)=>({...scope,id,
  tenantId:id==='other'?'different':scope.tenantId,invitationGroupId:i===2?'mon7':'ennistymon',revision:7,
  eligiblePersonIds:['p1','p2'],rows:i===0?{p1:{status:'confirmed'}}:{},outbox:[]}))});
const edit=(state,command,grant=fixture)=>changeYellowGroup(state,{type:'remove',groupId:'ennistymon',personId:'p1',revision:0,...command},grant);
test('changes both Ennistymon sessions together but never changes stored bookings, notices or unrelated sessions',()=>{
 const original=seed(),next=edit(original);
 for(const i of [0,1]){assert.deepEqual(next.sessions[i].eligiblePersonIds,['p2']);assert.equal(next.sessions[i].revision,8);assert.strictEqual(next.sessions[i].rows,original.sessions[i].rows);assert.strictEqual(next.sessions[i].outbox,original.sessions[i].outbox);}
 assert.strictEqual(next.sessions[2],original.sessions[2]);assert.strictEqual(next.sessions[3],original.sessions[3]);
 assert.deepEqual(original.groups[0].personIds,['p1','p2']);
 assert.equal(yellowGroupEditorModel(next,fixture.labels).groups[0].history[0].label,'Dummy player 1');
});
test('undo is durable, scoped, one-step and cannot replay a stale confirmation',()=>{
 const changed=edit(seed());assert.throws(()=>edit(changed),/changed in another tab/);
 const restored=edit(JSON.parse(JSON.stringify(changed)),{type:'undo',revision:1});
 assert.deepEqual(restored.sessions.slice(0,2).map(s=>s.eligiblePersonIds),[['p2','p1'],['p2','p1']]);
 assert.equal(restored.groupHistory.at(-1).type,'undo');assert.equal(restored.sessions[0].revision,9);
 assert.throws(()=>edit(restored,{type:'undo',revision:2}),/no subgroup change/i);
});
test('rejects unknown people, duplicate and foreign group bindings and does not record no-ops',()=>{
 const original=seed();
 assert.strictEqual(edit(original,{type:'add'}),original);
 assert.throws(()=>edit(original,{personId:'unknown'}),/existing practice member/);
 assert.throws(()=>edit(original,{}, {...fixture,clubId:'other'}),/unavailable/);
 assert.throws(()=>edit({...original,groups:[...original.groups,original.groups[0]]}),/unavailable/);
});

test('late addition opens the in-app invitation for every future bound session without sending',()=>{
 const original=seed();original.sessions[2]={...original.sessions[2],startsAt:400};
 const next=edit(original,{groupId:'mon7',type:'add'});
 assert.deepEqual(next.sessions[2].rows.p1,{personId:'p1',status:'invited'});
 assert.strictEqual(next.sessions[2].outbox,original.sessions[2].outbox);
 assert.equal(next.sessions[0].rows.p1.status,'confirmed');
 const past=seed();past.sessions[2].startsAt=99;
 assert.equal(edit(past,{groupId:'mon7',type:'add'}).sessions[2].rows.p1,undefined);
});
