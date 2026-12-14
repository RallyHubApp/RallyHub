import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkFairness} from '../src/lib/tournivalEngine.js';
import {qualificationSlotIssues} from '../src/lib/tournivalQualificationSlotIssues.js';
const court=(teamA,teamB)=>({teamA,teamB});
const round=(roundNumber,...courts)=>({roundNumber,courts});
test('a repeated opponent only highlights the two involved slots each time they face each other',()=>{
 const rounds=[round(1,court(['a','b'],['c','d'])),round(2,court(['a','e'],['c','f'])),round(3,court(['a','g'],['h','i']))];
 const marks=qualificationSlotIssues(rounds,checkFairness(rounds));
 for(const n of [1,2]){
  assert.deepEqual([...marks.get(n).keys()],['0:A:0','0:B:0']);
  for(const issue of marks.get(n).values())assert.deepEqual(issue,{severity:'advisory',labels:['Repeated opponent']});
 }
 assert.equal(marks.has(3),false);
});
test('repeated partners and duplicate players take priority over opponent advisories',()=>{
 const rounds=[round(1,court(['a','b'],['c','d']),court(['a','x'],['y','z'])),round(2,court(['a','b'],['c','e']))];
 const marks=qualificationSlotIssues(rounds,checkFairness(rounds));
 assert.equal(marks.get(1).get('0:A:0').severity,'error');
 assert(marks.get(1).get('0:A:0').labels.includes('Player appears twice in this round'));
 assert(marks.get(1).get('1:A:0').labels.includes('Player appears twice in this round'));
 assert(marks.get(2).get('0:A:1').labels.includes('Repeated partner'));
 assert.equal(marks.get(2).get('0:B:0').severity,'advisory');
 assert.equal(marks.get(2).has('0:B:1'),false);
});
