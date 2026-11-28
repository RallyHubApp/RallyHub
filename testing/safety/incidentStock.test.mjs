import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reconcileIncidentStock} from '../../base44/functions/clubSafety/incidentStock.mjs';
test('incident stock retry does not deduct twice',async()=>{
 let row={id:'i',quantity:10,revision:1,applied_movements:[]};
 const e={filter:async()=>[structuredClone(row)],updateMany:async(q,p)=>{if(q.revision!==row.revision)return {success:true,updated:0};row={...row,...p.$set};return {success:true,updated:1}}};
 const report={id:'r',status:'submitted'},items=[{itemId:'i',quantity:2}];
 await reconcileIncidentStock(e,{},report,items);
 const result=await reconcileIncidentStock(e,{},report,items);
 assert.equal(row.quantity,8);assert.equal(result[0].duplicate,true);
 await assert.rejects(()=>reconcileIncidentStock(e,{},report,[...items,...items]));
});
