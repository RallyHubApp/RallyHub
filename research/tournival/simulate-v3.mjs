import {validatedDraws} from '../../src/lib/tournivalValidatedDraws.js';
import {readFileSync} from 'node:fs';
import {optimize} from './optimizer-v3.mjs';
import assert from 'node:assert/strict';
const data=JSON.parse(readFileSync(new URL('./monday-24.json',import.meta.url)));
const configs=[[.25,.55,.2],[.5,.35,.15],[.75,.15,.1]];
for(const n of [24,20])for(const maxGap of [.12,.22,.32])for(const [seedWeight,performanceWeight,difficultyWeight] of configs){
 let seed=8122026;const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 let finals=0,heavy=0,top=0,violations=0;const runs=150;
 for(let t=0;t<runs;t++){
 const p=Array.from({length:n},(_,i)=>({seed:i+1,ability:1-i/(n-1),performance:0,difficulty:0,g:0}));
 const game=(a,b)=>{let prob=1/(1+Math.exp(-4*(a-b))),x=0,y=0;while(x<11&&y<11){if(rnd()<prob)x++;else y++;}return [x,y];};
 const strength=x=>.65*x.reduce((s,i)=>s+p[i-1].ability,0)/2+.35*Math.min(...x.map(i=>p[i-1].ability));
 const fixtures=n===24?data.matches:validatedDraws[20].flatMap(r=>Array.from({length:5},(_,i)=>({a:r.slice(i*4,i*4+2).map(x=>x+1),b:r.slice(i*4+2,i*4+4).map(x=>x+1)})));
 for(const m of fixtures){let a=strength(m.a),b=strength(m.b),[x,y]=game(a,b);for(const [ids,w,f,o] of [[m.a,x>y,x,y],[m.b,y>x,y,x]])for(const id of ids){let z=p[id-1];z.performance+=Number(w);z.difficulty+=.5+(f/(f+o)-.5-(ids===m.a?a-b:b-a)*.5);z.g++;}}
 for(const z of p){z.performance/=z.g;z.difficulty/=z.g;}
 const q=[...p].sort((a,b)=>b.performance-a.performance||b.difficulty-a.difficulty||a.seed-b.seed).slice(0,16);
 const result=optimize(q,{seedWeight,performanceWeight,difficultyWeight,maxGap});assert(result);violations+=result.violation>1e-9;let pairs=result.pairs;assert.equal(new Set(pairs.flatMap(x=>[x.a.seed,x.b.seed])).size,16);
 const win=(a,b,qf=false)=>{let [x,y]=game(a.strength,b.strength);if(qf)heavy+=Math.abs(x-y)>=8;return x>y?a:b;};
 let f=[win(win(pairs[0],pairs[7],true),win(pairs[3],pairs[4],true)),win(win(pairs[2],pairs[5],true),win(pairs[1],pairs[6],true))];let ids=f.flatMap(x=>[x.a.seed,x.b.seed]);finals+=ids.reduce((s,x)=>s+x,0)/4;top+=ids.filter(x=>x<=4).length;
 }console.log(JSON.stringify({n,maxGap,seedWeight,performanceWeight,difficultyWeight,runs,averageFinalSeed:finals/runs,topFourFinal:top/runs,heavyQF:heavy/(runs*4),constraintFallback:violations/runs}));
}
