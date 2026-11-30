import assert from 'node:assert/strict';
import {optimiseQualification} from '../src/lib/tournivalOptimiser.js';
for(const n of [8,12,16,18,20,22,24,28,32,48]){
 const ids=Array.from({length:n},(_,i)=>i);
 const r=optimiseQualification(ids,4,4);
 const p=ids.map(()=>new Set()), o=ids.map(()=>new Set());let count=0;
 for(const wave of r.rounds){assert(wave.courts.length<=4);const active=wave.courts.flatMap(m=>[...m.teamA,...m.teamB]);assert.equal(new Set(active).size,active.length);
 for(const m of wave.courts){count++;for(const [a,b] of [m.teamA,m.teamB]){assert(!p[a].has(b));p[a].add(b);p[b].add(a)}for(const a of m.teamA)for(const b of m.teamB){o[a].add(b);o[b].add(a)}}}
 assert.equal(count,n);assert(p.every(s=>s.size===4));
 console.log(n,'players',count,'matches',r.rounds.length,'waves',Math.min(...o.map(s=>s.size))+'–'+Math.max(...o.map(s=>s.size)),'unique opponents');
}
