import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyStockUsage} from '../../base44/functions/clubSafety/stockPolicy.mjs';
test('replenishment increments once and rejects movement direction conflict',async()=>{
 let row={id:'item',quantity:2,revision:1,applied_movements:[]};
 const e={filter:async()=>[structuredClone(row)],updateMany:async(q,p)=>{if(q.revision!==row.revision)return {success:true,updated:0};row={...row,...p.$set};return {success:true,updated:1}}};
 await Promise.all([applyStockUsage(e,{},'item','move',5,'replenish'),applyStockUsage(e,{},'item','move',5,'replenish')]);
 assert.equal(row.quantity,7);assert.equal(row.applied_movements.length,1);
 await assert.rejects(()=>applyStockUsage(e,{},'item','move',5,'use'));
});
