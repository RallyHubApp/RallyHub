import assert from 'node:assert/strict';
import {generateQualificationFixtures,validateTournivalScore} from '../src/lib/tournivalEngine.js';
import {indexTournivalMatches,scheduleTournivalCourts,recordTournivalResult,verifyCourtIntegrity} from '../src/lib/tournivalScheduler.js';
const ids=Array.from({length:24},(_,i)=>i+1),rounds=generateQualificationFixtures(ids,4,4);
assert.equal(rounds.length,4);const partners=ids.map(()=>new Set());let gap=0;
for(const r of rounds){assert.equal(r.courts.length,6);assert.equal(new Set(r.courts.flatMap(m=>[...m.teamA,...m.teamB])).size,24);for(const m of r.courts){for(const [a,b] of [m.teamA,m.teamB]){assert((a<=12)!==(b<=12));assert(!partners[a-1].has(b));partners[a-1].add(b);partners[b-1].add(a)}const g=Math.abs(m.teamA.reduce((a,b)=>a+b)-m.teamB.reduce((a,b)=>a+b));assert(g<=2);gap+=g;}}
assert(partners.every(p=>p.size===4));assert.equal(gap,10);
let seed=77;const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
let lookahead=0,idle=0;
for(let trial=0;trial<1000;trial++){let s=scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:4}).matches;
for(let step=0;step<24;step++){const active=s.filter(m=>m.status==='playing');assert(active.length);const m=active[Math.floor(rnd()*active.length)];const saved=recordTournivalResult(s,{matchId:m.id,expectedRevision:m.revision,idempotencyKey:trial+':'+step,scoreA:11,scoreB:Math.floor(rnd()*11)},validateTournivalScore).matches;
const engaged=new Set(saved.filter(x=>x.status==='playing').flatMap(x=>[...x.teamA,...x.teamB]));const waiting=saved.filter(x=>x.status==='waiting');const last=p=>Math.max(0,...saved.filter(m=>m.status==='completed'&&[...m.teamA,...m.teamB].includes(p)).map(m=>m.finishedAt||0));const priority=m=>[...m.teamA,...m.teamB].reduce((s,p)=>s+last(p),0);const expected=waiting.filter(x=>[...x.teamA,...x.teamB].every(p=>!engaged.has(p))).sort((a,b)=>a.round-b.round||priority(a)-priority(b)||a.order-b.order)[0];const next=scheduleTournivalCourts(saved,{courts:4});if(step<2)assert.equal(next.assignments[0].matchId,'qualification:1:'+(step+5));if(expected){assert.equal(next.assignments[0].matchId,expected.id);if(expected.round>waiting[0].round)lookahead++;}else if(waiting.length)idle++;s=next.matches;verifyCourtIntegrity(s,4);}
assert(s.every(m=>m.status==='completed'));}
console.log({simulations:1000,results:24000,lookahead,unavoidableIdleEvents:idle,meanGap:gap/24});
