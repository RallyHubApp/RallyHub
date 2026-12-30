import {strict as assert} from 'node:assert';
import {playerRatingSnapshot} from './ratingEnvelope.ts';
const now=Date.parse('2026-12-30T12:00:00Z'),time=Date.parse('2026-12-30T11:00:00Z');
Deno.test('valid ratings and not-rated values retain provider time',()=>{
 const r=playerRatingSnapshot({timestamp:time/1000,rating:{singles:3.2,doubles:null}},undefined,now);
 assert.deepEqual(r,{singles:3.2,doubles:null,observedAt:'2026-12-30T11:00:00.000Z'});
});
Deno.test('stale, malformed, future and invalid values do not overwrite ratings',()=>{
 const msg={timestamp:time,rating:{singles:3.2,doubles:4}};
 assert.equal(playerRatingSnapshot(msg,'2026-12-30T11:00:00Z',now),null);
 assert.equal(playerRatingSnapshot({...msg,timestamp:now+600000},undefined,now),null);
 assert.equal(playerRatingSnapshot({...msg,rating:{singles:999}},undefined,now),null);
 assert.equal(playerRatingSnapshot({...msg,timestamp:undefined},undefined,now),null);
 assert.equal(playerRatingSnapshot({...msg,rating:{}},undefined,now),null);
});
