import test from 'node:test';
import assert from 'node:assert/strict';
import {courtPairKey,lockQualificationPair,moveQualificationCourt,qualificationCourtSlots,swapQualificationBench,swapQualificationSlots} from '../src/lib/tournivalQualificationCourtEditor.js';
import {validateDraw} from '../src/lib/tournivalDrawEditor.js';

const one={roundNumber:1,courts:[{courtNumber:1,teamA:['a','b'],teamB:['c','d']},{courtNumber:2,teamA:['e','f'],teamB:['g','h']}]};
const ids=['a','b','c','d','e','f','g','h'];
test('qualification exposes real court slots; a two-tap swap preserves all eligible players',()=>{
 assert.equal(qualificationCourtSlots(one).length,8);
 const next=swapQualificationSlots(one,'0:A:0','1:B:1');
 assert.deepEqual(next.courts[0].teamA,['h','b']);
 assert.deepEqual(next.courts[1].teamB,['g','a']);
 assert.deepEqual(validateDraw([next],ids,1),[]);
 assert.deepEqual(one.courts[0].teamA,['a','b']);
});
test('lock moves with the two players; dragging preserves court identifiers',()=>{
 const locked=lockQualificationPair(one,['b','a']);
 const swap=swapQualificationSlots(locked,'0:A:0','1:B:1');
 assert.deepEqual(swap.courts[1].teamB,['a','b']);
 assert.deepEqual(swap.courts[0].teamA,['g','h']);
 assert.deepEqual(swap.hostLockedPairs,[courtPairKey(['a','b'])]);
 const moved=moveQualificationCourt(swap,1,0);
 assert.deepEqual(moved.courts.map(c=>c.courtNumber),[1,2]);
 assert.deepEqual(moved.courts[0].teamB,['a','b']);
 assert.deepEqual(lockQualificationPair(moved,['a','b']).hostLockedPairs,[]);
 assert.deepEqual(validateDraw([moved],ids,1),[]);
});
test('bench swaps can only add an eligible sitting player and never break a locked pair',()=>{
 const eligible=[...ids,'bench'];
 assert.equal(swapQualificationBench(one,'0:A:0','g',eligible),one);
 assert.equal(swapQualificationBench(one,'0:A:0','unknown',eligible),one);
 assert.deepEqual(swapQualificationBench(one,'0:A:0','bench',eligible).courts[0].teamA,['bench','b']);
 const locked=lockQualificationPair(one,['a','b']);
 assert.equal(swapQualificationBench(locked,'0:A:0','bench',eligible),locked);
 assert.equal(moveQualificationCourt(one,0,9),one);
});
