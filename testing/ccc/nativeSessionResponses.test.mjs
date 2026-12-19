import test from 'node:test';
import assert from 'node:assert/strict';
import {findSessionResponses,groupSessionResponses} from '../../src/lib/ccc/nativeSessionResponses.mjs';
test('every response is counted once; labelled key groups separate payment and acceptance',()=>{
 const rows=['confirmed','waiting','offered','invited','declined','payment_due','payment_review','cancelled','expired']
  .map((status,i)=>({displayName:i===3?'Áine':'Person '+i,status}));
 const groups=groupSessionResponses(rows);
 assert.deepEqual(groups.map(g=>[g.key,g.tone,g.rows.length]),[['confirmed','green',1],['waiting','blue',2],['unanswered','amber',1],
  ['declined','red',1],['payment','amber',2],['other','neutral',2]]);
 assert.equal(findSessionResponses(groups,'all','aine')[0].displayName,'Áine');
 assert.equal(findSessionResponses(groups,'confirmed','aine').length,0);
});
