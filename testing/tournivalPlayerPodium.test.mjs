import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withConfirmedPlayerPodium} from '../src/lib/tournivalPlayerPodium.js';
const medal=(stage,scoreA,scoreB)=>({stage,result:{winner:'A',scoreA,scoreB}});
const sample={stage:'knockout',finalised:false,bracket:[medal('Final',11,8),medal('3rd',11,7)]};
test('two available official results open full Results even with an older publication flag',()=>{
 const next=withConfirmedPlayerPodium(sample);
 assert.equal(next.stage,'results');assert.equal(next.finalised,true);
 assert.equal(next.bracket,sample.bracket);assert.equal(sample.stage,'knockout');
});
test('latest queued score, one medal, or registration-only data does not advance',()=>{
 for(const data of [
  {...sample,bracket:[sample.bracket[0]]},
  {...sample,bracket:[sample.bracket[0],{stage:'3rd',liveScore:{scoreA:11,scoreB:7}}]},
  {...sample,stage:'registration'},
  {...sample,stage:'fixtures'},
  {...sample,event:{status:'Cancelled'}},
 ])assert.equal(withConfirmedPlayerPodium(data),data);
});
