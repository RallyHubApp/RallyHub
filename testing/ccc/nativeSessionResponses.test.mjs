import test from 'node:test';
import assert from 'node:assert/strict';
import {findSessionResponses,groupSessionResponses} from '../../src/lib/ccc/nativeSessionResponses.mjs';
test('every response is counted once; checkout is not a visible RSVP and only confirmed is booked',()=>{
 const rows=['confirmed','waiting','offered','invited','declined','payment_due','payment_review','cancelled','expired']
  .map((status,i)=>({displayName:i===3?'Áine':'Person '+i,status}));
 const groups=groupSessionResponses(rows);
 assert.deepEqual(groups.map(g=>[g.key,g.tone,g.rows.length]),[['confirmed','green',1],['waiting','blue',2],['unanswered','amber',3],
  ['declined','red',1],['other','neutral',2]]);
 assert.equal(findSessionResponses(groups,'all','aine')[0].displayName,'Áine');
 assert.equal(findSessionResponses(groups,'confirmed','aine').length,0);
});
