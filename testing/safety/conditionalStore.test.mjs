import {test} from 'node:test';
import assert from 'node:assert/strict';
import {submitReserved} from '../../base44/functions/clubSafety/conditionalStore.mjs';
const scope={tenant_id:'t',club_id:'c'};
const payload={...scope,reporter_id:'h',session_id:'s',source:'kotc',operation_id:'op',type:'injury',description:'Fictional',people:[],incident_at:'2026-01-01',actions:'',outcome:'',witnesses:'',supplies:''};
function fixture(){let row={...payload,id:'slot',status:'reserved'};const matches=q=>Object.entries(q).every(([k,v])=>row[k]===v);return {async updateMany(q,ops){if(!matches(q))return {success:true,updated:0,has_more:false};row={...row,...ops.$set};return {success:true,updated:1,has_more:false}},async filter(q){return matches(q)?[row]:[]}}}
test('same reserved record handles simultaneous retry',async()=>{const e=fixture();const r=await Promise.all([submitReserved(e,scope,'slot',payload),submitReserved(e,scope,'slot',payload)]);assert.equal(r.filter(x=>x.duplicate).length,1)});
test('submitted report cannot be overwritten',async()=>{const e=fixture();await submitReserved(e,scope,'slot',payload);await assert.rejects(submitReserved(e,scope,'slot',{...payload,description:'Changed'}),/amendment required/)});
test('wrong club or reporter cannot submit',async()=>{await assert.rejects(submitReserved(fixture(),{...scope,club_id:'other'},'slot',payload),/not confirmed/);await assert.rejects(submitReserved(fixture(),scope,'slot',{...payload,reporter_id:'other'}),/not confirmed/)});
