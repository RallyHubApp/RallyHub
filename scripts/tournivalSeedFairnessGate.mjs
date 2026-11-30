import assert from 'node:assert/strict';
import {generateGroupFixtures} from '../src/lib/tournivalEngine.js';
const ids=Array.from({length:24},(_,i)=>String(i+1));
const partners=new Map(ids.map(i=>[i,new Set()])), opponents=new Map(ids.map(i=>[i,new Set()]));
let gaps=[];
for(const r of generateGroupFixtures(ids,4,6)){
 const active=r.courts.flatMap(c=>[...c.teamA,...c.teamB]);assert.equal(new Set(active).size,16);
 for(const m of r.courts){
 for(const t of [m.teamA,m.teamB]){assert.equal(t.filter(i=>+i<=12).length,1);assert(!partners.get(t[0]).has(t[1]));partners.get(t[0]).add(t[1]);partners.get(t[1]).add(t[0]);}
 for(const a of m.teamA)for(const b of m.teamB){opponents.get(a).add(b);opponents.get(b).add(a)}
 gaps.push(Math.abs(m.teamA.reduce((s,i)=>s+ +i,0)-m.teamB.reduce((s,i)=>s+ +i,0)));
 }}
assert.equal(gaps.length,24);assert([...partners.values()].every(s=>s.size===4));assert(Math.max(...gaps)<=4);assert(gaps.reduce((a,b)=>a+b,0)<=18);assert([...opponents.values()].every(s=>s.size>=6));
console.log({matches:gaps.length,exact:gaps.filter(x=>x===0).length,mean:gaps.reduce((a,b)=>a+b,0)/24,max:Math.max(...gaps),opponents:[...opponents.values()].map(s=>s.size)});
