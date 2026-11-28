import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyStockUsage} from '../../base44/functions/clubSafety/stockPolicy.mjs';
test('concurrent same movement deducts once in simulated CAS',async()=>{let row={id:'i',quantity:5,revision:1,applied_movements:[]};const e={filter:async()=>[structuredClone(row)],updateMany:async(q,p)=>{if(q.revision!==row.revision)return {success:true,updated:0};row={...row,...p.$set};return {success:true,updated:1}}};await Promise.all([applyStockUsage(e,{},'i','m',2),applyStockUsage(e,{},'i','m',2)]);assert.equal(row.quantity,3);await assert.rejects(applyStockUsage(e,{},'i','m',1),/conflict/);await assert.rejects(applyStockUsage(e,{},'i','n',4),/Insufficient/)});
