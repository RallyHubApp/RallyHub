import assert from 'node:assert/strict';
import {generateQualificationFixtures,computeLeaderboard,createKnockoutPairs,createKnockoutBracket} from '../src/lib/tournivalEngine.js';
import {reviewQualification} from '../src/lib/tournivalQualificationReview.js';
const ids=Array.from({length:24},(_,i)=>'p'+i),rounds=generateQualificationFixtures(ids,4,4);
let seed=31;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
let ties=0;
for(let n=0;n<1000;n++){
 const results={},ref=new Map(ids.map(id=>[id,[0,0,0,0]]));
 for(const r of rounds){results[r.roundNumber]={};for(const c of r.courts){const a=rand()<.5?11:Math.floor(rand()*11),b=a===11?Math.floor(rand()*11):11;results[r.roundNumber][c.courtNumber]={scoreA:a,scoreB:b,winner:a>b?'A':'B'};for(const [team,x,y] of [[c.teamA,a,b],[c.teamB,b,a]])for(const id of team){const v=ref.get(id);v[0]+=x>y?2:0;v[1]+=x;v[2]+=x-y;v[3]++;}}}
 const expected=ids.slice().sort((a,b)=>{const x=ref.get(a),y=ref.get(b);return y[0]-x[0]||y[2]-x[2]||y[1]-x[1];});
 const actual=computeLeaderboard(ids,rounds,results,{});assert.deepEqual(actual.map(p=>p.id),expected);for(const p of actual)assert.deepEqual([p.points,p.pf,p.diff,p.played],ref.get(p.id));
 const state={playerIds:ids,seedOrder:ids,matchFormat:"first_11_by1",rounds,results,qualificationGames:4,knockoutPairs:8};const review=reviewQualification(state);assert.equal(review.errors.length,0);ties+=review.ties.length;
 const pairs=createKnockoutPairs(actual);assert.deepEqual(pairs.map(p=>[p.player1.id,p.player2.id]),expected.slice(0,8).map((id,i)=>[id,expected[15-i]]));assert.deepEqual(createKnockoutBracket(pairs).map(m=>[m.pair1.seed,m.pair2.seed]),[[1,8],[4,5],[3,6],[2,7]]);
 const updated=createKnockoutPairs(actual,ids);assert.equal(new Set(updated.flatMap(p=>[p.player1.id,p.player2.id])).size,16);assert.deepEqual(updated.flatMap(p=>[p.player1.id,p.player2.id]).sort(),expected.slice(0,16).sort());const rating=id=>.75*(23-ids.indexOf(id))/23+.25*(15-expected.indexOf(id))/15;const ordered=expected.slice(0,16).sort((a,b)=>rating(b)-rating(a)||expected.indexOf(a)-expected.indexOf(b));const expectedTeams=[];for(let i=0;i<8;i++)expectedTeams.push([ordered[i],ordered[15-i]].sort().join());assert.deepEqual(updated.map(p=>[p.player1.id,p.player2.id].sort().join()).sort(),expectedTeams.sort());assert(updated.every((p,i)=>!i||updated[i-1].knockoutRating>=p.knockoutRating));const qf=createKnockoutBracket(updated);for(let mask=0;mask<16;mask++){const winners=qf.map((m,i)=>mask&(1<<i)?m.pair2:m.pair1);const sf=createKnockoutBracket(winners,true);assert.deepEqual(sf.map(m=>[m.pair1,m.pair2]),[[winners[0],winners[1]],[winners[2],winners[3]]]);}
 delete results[1][1];assert(reviewQualification(state).errors.length>0);
}
console.log('PASS 1000 independent ranking and bracket comparisons, missing score rejection; exact tie flags:',ties);
