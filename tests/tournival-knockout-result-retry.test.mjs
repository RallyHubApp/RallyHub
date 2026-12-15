import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canRetryTournivalKnockoutResult as retry} from '../src/lib/tournivalKnockoutResultRetry.js';
const started={id:'a',court:1,actualMatchStartedAt:123,pair1:{id:'one'},pair2:{id:'two'}};
const state=(revision,bracket,stage='SF',rest={})=>({revision,knockoutState:{currentStage:stage,bracket},...rest});
const before=state(6,[started,{id:'b',court:2}]);
test('manual knockout score can retry only after a different court advanced the revision',()=>{
 const other={id:'b',court:2,result:{scoreA:9,scoreB:6}};
 assert.equal(retry(before,state(7,[structuredClone(started),other]),'a',409),true);
 assert.equal(retry(before,state(6,[started,other]),'a',409),false);
 assert.equal(retry(before,state(7,[started,other]),'a',429),false);
});
test('manual knockout score never retries on a changed, scored, missing, or moved-stage match',()=>{
 for (const match of [{...started,result:{scoreA:5,scoreB:8}},{...started,court:3},{...started,pair1:{id:'different'}}])
  assert.equal(retry(before,state(7,[match]),'a',409),false);
 assert.equal(retry(before,state(7,[]),'a',409),false);
 assert.equal(retry(before,state(7,[started],'Final'),'a',409),false);
 assert.equal(retry(before,state(7,[started],'SF',{paused:true}),'a',409),false);
});
